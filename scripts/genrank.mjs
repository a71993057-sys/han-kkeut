// GenRank.com API v2 호출 래퍼 — Node 20 기본 fetch만 쓴다.
// - Authorization: Bearer <환경변수/CI Secret> (저장소·화면에 키 없음)
// - 한글 q 파라미터는 URLSearchParams가 UTF-8 퍼센트 인코딩한다.
// - 429/503은 Retry-After 만큼 기다렸다가 maxRetries번까지 다시 부른다.
// - 응답 헤더(X-Quota-*, X-RateLimit-*, X-GenRank-Stale)를 기록한다.
import { promises as fs } from 'node:fs';

export const DEFAULT_API_BASE = 'https://www.genrank.com/api/v2';

export class GenRankError extends Error {
  constructor(message, { status = null, code = null, body = null } = {}) {
    super(message);
    this.name = 'GenRankError';
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createClient(options = {}) {
  const apiKey = options.apiKey ?? process.env.GENRANK_API_KEY ?? '';
  const base = (options.base ?? DEFAULT_API_BASE).replace(/\/+$/, '');
  const minIntervalMs = options.minIntervalMs ?? 2200;
  const maxRetries = options.maxRetries ?? 1;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const wait = options.sleep ?? sleep;
  const now = options.now ?? (() => Date.now());
  const quotaLogPath = options.quotaLogPath ?? null;
  const maxWaitMs = options.maxWaitMs ?? 120000;
  const userAgent = options.userAgent ?? 'han-kkeut-refresh/0.1 (+https://github.com/a71993057-sys/han-kkeut)';

  let lastAt = 0;
  const lastQuota = {};

  function headersSummary(res) {
    const h = res.headers;
    const pick = (name) => h.get(name);
    return {
      rate_limit: pick('x-ratelimit-limit'),
      rate_remaining: pick('x-ratelimit-remaining'),
      rate_reset: pick('x-ratelimit-reset'),
      quota_day_limit: pick('x-quota-limit'),
      quota_day_remaining: pick('x-quota-remaining'),
      quota_month_limit: pick('x-quota-month-limit'),
      quota_month_remaining: pick('x-quota-month-remaining'),
      retry_after: pick('retry-after'),
      stale: pick('x-genrank-stale')
    };
  }

  async function logQuota(pathname, status, headers) {
    Object.assign(lastQuota, { path: pathname, status, at: new Date().toISOString(), ...headers });
    if (!quotaLogPath) return;
    const stamp = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'medium' }).format(new Date());
    const line = `| ${stamp} | \`${pathname}\` | ${status} | ${headers.quota_day_remaining ?? '-'}/${headers.quota_day_limit ?? '-'} | ${headers.quota_month_remaining ?? '-'}/${headers.quota_month_limit ?? '-'} | ${headers.rate_remaining ?? '-'}/${headers.rate_limit ?? '-'} | ${headers.stale ? `stale ${headers.stale}` : '-'} |\n`;
    try {
      await fs.mkdir(quotaLogPath.replace(/\/[^/]+$/, ''), { recursive: true });
      let head = '';
      try { await fs.access(quotaLogPath); } catch {
        head = '# 쿼터 기록 (GenRank.com API v2)\n\n`npm run refresh`가 요청마다 응답 헤더를 남깁니다. 키는 적지 않습니다.\n\n| 시각(KST) | 경로 | 상태 | 남은 하루 | 남은 달 | 남은 분 | 비고 |\n|---|---|---|---|---|---|---|\n';
      }
      await fs.appendFile(quotaLogPath, head + line, 'utf8');
    } catch {
      // 기록 실패가 수집을 막지 않게 한다.
    }
  }

  async function request(pathname, params = {}, opts = {}) {
    if (!apiKey) throw new GenRankError('GENRANK_API_KEY가 없습니다.');
    const url = new URL(`${base}${pathname}`);
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined || v === null) continue;
      url.searchParams.set(k, String(v));
    }

    let attempt = 0;
    for (;;) {
      const gap = minIntervalMs - (now() - lastAt);
      if (gap > 0) await wait(gap);
      lastAt = now();

      const headers = {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        'User-Agent': userAgent
      };
      if (opts.etag) headers['If-None-Match'] = opts.etag;

      let res;
      try {
        res = await fetchImpl(url, { method: 'GET', headers, redirect: 'follow' });
      } catch (err) {
        if (attempt < maxRetries) {
          attempt += 1;
          await wait(3000);
          continue;
        }
        throw new GenRankError(`네트워크 오류: ${err.message}`);
      }

      const h = headersSummary(res);
      await logQuota(pathname, res.status, h);

      if (res.status === 304) {
        return { notModified: true, status: 304, headers: h, etag: res.headers.get('etag') };
      }

      const text = await res.text();
      let body = null;
      try { body = text ? JSON.parse(text) : null; } catch { body = null; }

      if (res.status === 200) {
        return { notModified: false, status: 200, data: body, headers: h, etag: res.headers.get('etag') };
      }

      if ((res.status === 429 || res.status === 503) && attempt < maxRetries) {
        const retryAfter = Number(res.headers.get('retry-after') ?? body?.retry_after_seconds ?? 0);
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 5000;
        if (waitMs <= maxWaitMs) {
          attempt += 1;
          await wait(waitMs);
          continue;
        }
      }

      const message = body?.error ?? `HTTP ${res.status}`;
      throw new GenRankError(`${pathname}: ${message}`, { status: res.status, code: body?.code ?? null, body });
    }
  }

  return {
    request,
    get lastQuota() { return lastQuota; },
    get hasKey() { return Boolean(apiKey); }
  };
}
