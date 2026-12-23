#!/usr/bin/env node
// GenRank.com API v2에서 새 측정 주(완료된 주)를 받아 data/snapshots/{week}/에 저장한다.
//
// 지키는 규칙
// 1) 일요일(KST)에는 부르지 않는다 (주간 측정일이라 분·일 한도가 기본값으로 내려감).
// 2) GENRANK_API_KEY는 환경변수/CI Secret에서만 읽는다. 없으면 수집을 건너뛰고 기존 스냅샷을 둔다.
// 3) /runs에서 완료된 가장 최근 주를 확인하고, 이미 스냅샷이 있는 주는 다시 받지 않는다.
// 4) /questions/results는 50개씩 묶고, 응답의 week_start를 스냅샷 폴더 이름으로 쓴다.
// 5) 요청 간격 2.2초(분당 30건 대비 여유), 429/503은 Retry-After만큼 쉬고 1회 재시도.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promises as fs } from 'node:fs';
import { readJson, writeJson, exists, isoWeekLabel, kstWeekday, kstDateString, listSnapshots } from './lib/fsutil.mjs';
import { createClient, GenRankError } from './genrank.mjs';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

export function parseArgs(argv) {
  const out = { force: false, now: null, allowSunday: false, snapshotName: null };
  for (const arg of argv.slice(2)) {
    if (arg === '--force') out.force = true;
    else if (arg === '--allow-sunday') out.allowSunday = true;
    else if (arg.startsWith('--now=')) out.now = arg.slice('--now='.length);
    else if (arg.startsWith('--snapshot=')) out.snapshotName = arg.slice('--snapshot='.length);
  }
  return out;
}

async function writeStatus(root, status) {
  await writeJson(path.join(root, 'data/refresh-status.json'), {
    ...status,
    at: new Date().toISOString()
  });
}

export async function refresh({ repoRoot = REPO_ROOT, argv = process.argv, env = process.env, fetchImpl = globalThis.fetch, clientOptions = {} } = {}) {
  const root = repoRoot;
  const args = parseArgs(argv);
  const scope = await readJson(path.join(root, 'config/scope.json'));
  const now = args.now ? new Date(args.now) : new Date();
  const log = (...a) => console.log('[refresh]', ...a);

  // 1) 일요일 가드 (KST)
  if ((scope.refresh?.sunday_guard ?? true) && kstWeekday(now) === 0 && !args.allowSunday) {
    const message = `오늘은 일요일(${kstDateString(now)} KST)입니다. 주간 측정일이라 일·분 한도가 낮아져 수집하지 않고 기존 스냅샷을 그대로 둡니다.`;
    await writeStatus(root, { state: 'sunday', message });
    log(message);
    return { state: 'sunday' };
  }

  // 2) 키 확인
  const apiKey = env.GENRANK_API_KEY ?? '';
  if (!apiKey) {
    const message = 'GENRANK_API_KEY가 없어 수집을 건너뜁니다. 기존 스냅샷으로 빌드합니다. GitHub 저장소 Settings → Secrets and variables → Actions에 GENRANK_API_KEY를 넣으면 다음 실행부터 받습니다.';
    await writeStatus(root, { state: 'no_key', message });
    log(message);
    return { state: 'no_key' };
  }

  const client = createClient({
    apiKey,
    base: scope.refresh?.api_base,
    minIntervalMs: Number(env.GENRANK_MIN_INTERVAL_MS ?? scope.refresh?.min_interval_ms ?? 2200),
    maxRetries: scope.refresh?.max_retries ?? 1,
    fetchImpl,
    quotaLogPath: path.join(root, 'docs/quota-log.md'),
    ...clientOptions
  });

  const language = scope.language ?? 'ko';

  try {
    // 3) 완료된 최신 주 확인
    const runs = await client.request('/runs', { language, weeks: 4 });
    const completed = (runs.data?.runs ?? [])
      .filter((r) => r.status === 'completed' && (r.scope ?? 'national') === 'national' && (!r.language || r.language === language))
      .sort((a, b) => String(b.week_start).localeCompare(String(a.week_start)));
    if (completed.length === 0) {
      throw new GenRankError('/runs에 완료된 한국 지수 실행이 없습니다.');
    }
    const latest = completed[0];
    const weekStart = latest.week_start;
    const weekLabel = isoWeekLabel(weekStart);
    const snapDir = path.join(root, 'data/snapshots', weekStart);

    if (await exists(snapDir) && !args.force) {
      const message = `${weekStart} 주(${weekLabel}) 스냅샷이 이미 있습니다. 다시 받지 않습니다.`;
      await writeStatus(root, { state: 'up_to_date', message, week_start: weekStart, week_label: weekLabel });
      log(message);
      return { state: 'up_to_date', weekStart };
    }

    const staging = `${snapDir}.staging`;
    const rawDir = path.join(staging, 'raw');
    await fs.rm(staging, { recursive: true, force: true });
    await fs.mkdir(rawDir, { recursive: true });

    // 4) 메타·패널·방법론·카테고리
    const models = await client.request('/models', { language });
    await writeJson(path.join(rawDir, 'models.json'), models.data);

    const methodology = await client.request('/methodology', { language });
    await writeJson(path.join(rawDir, 'methodology.json'), methodology.data);

    const categories = await client.request('/categories', { language, limit: 1000 });
    await writeJson(path.join(rawDir, 'categories.json'), categories.data);

    const slugs = [];
    for (const categoryKey of scope.categories ?? []) {
      const q = await client.request(`/categories/${encodeURIComponent(categoryKey)}/questions`, {
        language,
        limit: scope.questions_per_category_limit ?? 200
      });
      await writeJson(path.join(rawDir, `categories__${categoryKey}__questions.json`), q.data);
      for (const qq of q.data?.questions ?? []) {
        if (qq.status && qq.status !== 'active') continue;
        if (!slugs.includes(qq.slug)) slugs.push(qq.slug);
      }
    }

    // 5) 질문별 결과(50개씩)
    const batchSize = scope.bulk_batch_size ?? 50;
    const batches = Math.ceil(slugs.length / batchSize);
    const missing = [];
    let measuredWeek = null;
    for (let i = 0; i < batches; i += 1) {
      const chunk = slugs.slice(i * batchSize, (i + 1) * batchSize);
      const res = await client.request('/questions/results', { slugs: chunk.join(','), language });
      const name = `questions__results__batch-${String(i + 1).padStart(2, '0')}.json`;
      await writeJson(path.join(rawDir, name), res.data);
      for (const m of res.data?.missing ?? []) missing.push(m);
      for (const r of res.data?.results ?? []) {
        if (r.week_start && (!measuredWeek || r.week_start > measuredWeek)) measuredWeek = r.week_start;
      }
    }

    // 6) 스냅샷 manifest
    const snapshots = await listSnapshots(path.join(root, 'data/snapshots'));
    const previous = snapshots
      .map((s) => s.manifest?.week_start ?? s.name)
      .filter((w) => w < weekStart)
      .sort()
      .pop() ?? null;

    const manifest = {
      week_start: measuredWeek ?? weekStart,
      week_label: isoWeekLabel(measuredWeek ?? weekStart),
      previous_week_start: previous,
      methodology_version: methodology.data?.current?.version ?? null,
      captured_at: now.toISOString(),
      source: 'api',
      complete: true,
      note: `GenRank.com API v2로 받은 스냅샷 (${language}). 질문 ${slugs.length}개, 묶음 ${batches}개.`,
      question_count: slugs.length,
      missing,
      quota: {
        last: client.lastQuota
      }
    };
    await writeJson(path.join(staging, 'snapshot.json'), manifest);

    await fs.rm(snapDir, { recursive: true, force: true });
    await fs.rename(staging, snapDir);

    const message = `${manifest.week_start} 주(${manifest.week_label}) 스냅샷을 받았습니다. 질문 ${slugs.length}개. 다음: npm run derive && npm run build`;
    await writeStatus(root, { state: 'ok', message, week_start: manifest.week_start, week_label: manifest.week_label });
    log(message);
    return { state: 'ok', weekStart: manifest.week_start, weekLabel: manifest.week_label, questionCount: slugs.length };
  } catch (err) {
    const message = `수집 실패: ${err.message}. 기존 스냅샷을 그대로 둡니다.`;
    await writeStatus(root, { state: 'failed', message });
    log(message);
    throw err;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  refresh().then((res) => {
    console.log(`[refresh] 끝: ${res.state}`);
  }).catch((err) => {
    console.error('[refresh] 실패:', err.message);
    process.exit(1);
  });
}
