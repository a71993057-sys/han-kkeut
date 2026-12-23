import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { promises as fs } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { refresh } from '../refresh.mjs';
import { createClient, GenRankError } from '../genrank.mjs';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));

async function makeTempRoot() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'hankkeut-refresh-'));
  await fs.mkdir(path.join(root, 'config'), { recursive: true });
  await fs.mkdir(path.join(root, 'data/snapshots'), { recursive: true });
  await fs.mkdir(path.join(root, 'docs'), { recursive: true });
  const scope = {
    language: 'ko',
    categories: ['services-health-dental'],
    questions_per_category_limit: 200,
    bulk_batch_size: 50,
    refresh: { sunday_guard: true, max_retries: 1, min_interval_ms: 0, api_base: 'https://example.invalid/api/v2' }
  };
  await fs.writeFile(path.join(root, 'config/scope.json'), JSON.stringify(scope, null, 2));
  return root;
}

function res(body, { status = 200, headers = {} } = {}) {
  const lower = {};
  for (const [k, v] of Object.entries(headers)) lower[k.toLowerCase()] = String(v);
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name) => lower[name.toLowerCase()] ?? null },
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => body
  };
}

test('일요일(KST) 가드: 키가 있어도 API를 부르지 않는다', async () => {
  const root = await makeTempRoot();
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return res({}); };
  const result = await refresh({
    repoRoot: root,
    argv: ['node', 'refresh.mjs', '--now=2026-12-27T10:00:00+09:00'], // 일요일 KST
    env: { GENRANK_API_KEY: 'test-key-not-real' },
    fetchImpl
  });
  assert.equal(result.state, 'sunday');
  assert.equal(calls, 0);
  const status = JSON.parse(await fs.readFile(path.join(root, 'data/refresh-status.json'), 'utf8'));
  assert.equal(status.state, 'sunday');
  assert.match(status.message, /일요일/);
});

test('UTC로는 토요일이어도 KST로 일요일이면 수집하지 않는다', async () => {
  const root = await makeTempRoot();
  let calls = 0;
  // 2026-12-26T15:30:00Z = 2026-12-27(일) 00:30 KST
  const result = await refresh({
    repoRoot: root,
    argv: ['node', 'refresh.mjs', '--now=2026-12-26T15:30:00Z'],
    env: { GENRANK_API_KEY: 'test-key-not-real' },
    fetchImpl: async () => { calls += 1; return res({}); }
  });
  assert.equal(result.state, 'sunday');
  assert.equal(calls, 0);
});

test('키가 없으면 수집을 건너뛰고 상태만 남긴다', async () => {
  const root = await makeTempRoot();
  let calls = 0;
  const result = await refresh({
    repoRoot: root,
    argv: ['node', 'refresh.mjs', '--now=2026-12-28T09:00:00+09:00'], // 월요일 09:00 KST
    env: {},
    fetchImpl: async () => { calls += 1; return res({}); }
  });
  assert.equal(result.state, 'no_key');
  assert.equal(calls, 0);
  const status = JSON.parse(await fs.readFile(path.join(root, 'data/refresh-status.json'), 'utf8'));
  assert.equal(status.state, 'no_key');
  assert.match(status.message, /GENRANK_API_KEY/);
});

test('월요일 09:00 KST: 완료된 새 주를 받아 스냅샷으로 저장하고, 같은 주는 다시 받지 않는다', async () => {
  const root = await makeTempRoot();
  const calls = [];
  const models = [{ model_id: 'openai/gpt-6-luna', name: 'ChatGPT', provider: 'OpenAI', weight: 0.25, web_search: true, collection: 'api' }];
  const fetchImpl = async (url) => {
    const u = new URL(url.toString());
    calls.push(u.pathname + u.search);
    if (u.pathname.endsWith('/runs')) {
      return res({ runs: [
        { week_start: '2026-12-27', status: 'completed', scope: 'national', language: 'ko' },
        { week_start: '2026-12-20', status: 'completed', scope: 'national', language: 'ko' }
      ] }, { headers: { 'X-Quota-Remaining': '990', 'X-Quota-Limit': '1000', 'X-Quota-Month-Remaining': '9900', 'X-Quota-Month-Limit': '10000', 'X-RateLimit-Remaining': '29', 'X-RateLimit-Limit': '30' } });
    }
    if (u.pathname.endsWith('/models')) return res({ models });
    if (u.pathname.endsWith('/methodology')) return res({ current: { version: '7.2' } });
    if (u.pathname.endsWith('/categories')) return res({ total: 1, categories: [{ key: 'services-health-dental', name_ko: '치과', questions: 2, brands: 3 }] });
    if (u.pathname.endsWith('/categories/services-health-dental/questions')) {
      return res({ questions: [
        { slug: 'q-a', text: '사랑니 발치 잘하는 치과 추천해 줘', status: 'active' },
        { slug: 'q-b', text: '어린이 치과 추천해 줘', status: 'active' },
        { slug: 'q-old', text: '옛 질문', status: 'retired' }
      ] });
    }
    if (u.pathname.endsWith('/questions/results')) {
      const slugs = u.searchParams.get('slugs');
      assert.equal(slugs, 'q-a,q-b', '활성 질문만 50개씩 묶는다');
      return res({ results: [
        { question: { slug: 'q-a', text: '사랑니 발치 잘하는 치과 추천해 줘', categories: ['services-health-dental'] }, week_start: '2026-12-27', methodology_version: '7.2', models, responses: [], entities: [{ name: '서울0.1치과' }] },
        { question: { slug: 'q-b', text: '어린이 치과 추천해 줘', categories: ['services-health-dental'] }, week_start: '2026-12-27', methodology_version: '7.2', models, responses: [], entities: [{ name: '잘해주는치과' }] }
      ], missing: [], unchanged: [] });
    }
    throw new Error(`예상하지 못한 요청: ${u}`);
  };

  const result = await refresh({
    repoRoot: root,
    argv: ['node', 'refresh.mjs', '--now=2026-12-28T09:00:00+09:00'],
    env: { GENRANK_API_KEY: 'test-key-not-real', GENRANK_MIN_INTERVAL_MS: '0' },
    fetchImpl
  });
  assert.equal(result.state, 'ok');
  assert.equal(result.weekStart, '2026-12-27');
  assert.equal(result.weekLabel, '2026-53');
  assert.equal(result.questionCount, 2);

  const snapDir = path.join(root, 'data/snapshots/2026-12-27');
  const manifest = JSON.parse(await fs.readFile(path.join(snapDir, 'snapshot.json'), 'utf8'));
  assert.equal(manifest.week_start, '2026-12-27');
  assert.equal(manifest.week_label, '2026-53');
  assert.equal(manifest.source, 'api');
  assert.equal(manifest.complete, true);
  assert.equal(manifest.methodology_version, '7.2');
  for (const f of ['models.json', 'methodology.json', 'categories.json', 'categories__services-health-dental__questions.json', 'questions__results__batch-01.json']) {
    await fs.access(path.join(snapDir, 'raw', f));
  }
  // 쿼터 기록이 남는다
  const quotaLog = await fs.readFile(path.join(root, 'docs/quota-log.md'), 'utf8');
  assert.ok(quotaLog.includes('/runs'));
  assert.ok(quotaLog.includes('990/1000'));

  // 같은 주가 이미 있으면 /runs만 보고 멈춘다
  const before = calls.length;
  const second = await refresh({
    repoRoot: root,
    argv: ['node', 'refresh.mjs', '--now=2026-12-28T10:00:00+09:00'],
    env: { GENRANK_API_KEY: 'test-key-not-real', GENRANK_MIN_INTERVAL_MS: '0' },
    fetchImpl
  });
  assert.equal(second.state, 'up_to_date');
  assert.equal(calls.length - before, 1);
  assert.ok(calls[calls.length - 1].includes('/runs'));
});

test('429는 Retry-After만큼 쉬고 한 번만 다시 부른다', async () => {
  let calls = 0;
  const waits = [];
  const client = createClient({
    apiKey: 'test-key-not-real',
    base: 'https://example.invalid/api/v2',
    minIntervalMs: 0,
    maxRetries: 1,
    sleep: async (ms) => { waits.push(ms); },
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) {
        return res({ error: 'Too many requests this minute', code: 'RATE_LIMITED', retry_after_seconds: 7 }, { status: 429, headers: { 'Retry-After': '7' } });
      }
      return res({ ok: true });
    }
  });
  const out = await client.request('/runs', { language: 'ko', weeks: 4 });
  assert.equal(out.status, 200);
  assert.equal(calls, 2);
  assert.ok(waits.includes(7000));
});

test('429가 두 번 나오면 GenRankError(RATE_LIMITED)로 멈춘다', async () => {
  const client = createClient({
    apiKey: 'test-key-not-real',
    base: 'https://example.invalid/api/v2',
    minIntervalMs: 0,
    maxRetries: 1,
    sleep: async () => {},
    fetchImpl: async () => res({ error: 'quota', code: 'QUOTA_EXCEEDED', retry_after_seconds: 1 }, { status: 429 })
  });
  await assert.rejects(() => client.request('/runs', { language: 'ko' }), (err) => {
    assert.ok(err instanceof GenRankError);
    assert.equal(err.status, 429);
    assert.equal(err.code, 'QUOTA_EXCEEDED');
    return true;
  });
});

test('한글 파라미터는 UTF-8 퍼센트 인코딩되고 Authorization 헤더가 붙는다', async () => {
  let seenUrl = null;
  let seenAuth = null;
  const client = createClient({
    apiKey: 'test-key-not-real',
    base: 'https://example.invalid/api/v2',
    minIntervalMs: 0,
    fetchImpl: async (url, init) => {
      seenUrl = url.toString();
      seenAuth = init.headers.Authorization;
      return res({ total: 0, categories: [] });
    }
  });
  await client.request('/categories', { language: 'ko', q: '치과' });
  assert.equal(seenAuth, 'Bearer test-key-not-real');
  assert.equal(seenUrl, 'https://example.invalid/api/v2/categories?language=ko&q=%EC%B9%98%EA%B3%BC');
});
