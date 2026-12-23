#!/usr/bin/env node
// 스냅샷(data/snapshots/{week}/raw/*.json) → 계산 결과(data/derived/*.json)
// 네트워크를 쓰지 않는 순수 계산 단계. 같은 스냅샷이면 언제나 같은 결과가 나온다.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson, writeJson, listSnapshots, exists, isoWeekLabel } from './lib/fsutil.mjs';
import { tokenize, namesMatch } from './lib/tokens.mjs';
import { buildPairs, computeWordStats } from './lib/stats.mjs';
import { genrankCategoryUrl, genrankQuestionUrl, genrankEntityUrl, sitePath } from './lib/url.mjs';

export const METHODOLOGY_VERSION = 'han-kkeut-1';

export async function derive({ repoRoot, snapshotName = null } = {}) {
  const root = repoRoot ?? path.resolve(fileURLToPath(new URL('..', import.meta.url)));
  const scope = await readJson(path.join(root, 'config/scope.json'));
  const snapshotsRoot = path.join(root, 'data/snapshots');
  const snapshots = await listSnapshots(snapshotsRoot);
  if (snapshots.length === 0) {
    throw new Error('data/snapshots 안에 스냅샷이 없습니다. 먼저 npm run refresh를 실행하거나 스냅샷을 넣어 주세요.');
  }

  let snapshot;
  if (snapshotName) {
    snapshot = snapshots.find((s) => s.name === snapshotName);
    if (!snapshot) throw new Error(`스냅샷을 찾을 수 없습니다: ${snapshotName}`);
  } else {
    // snapshot.json의 week_start가 가장 큰 스냅샷
    snapshot = [...snapshots].sort((a, b) => {
      const wa = a.manifest?.week_start ?? a.name;
      const wb = b.manifest?.week_start ?? b.name;
      return wb.localeCompare(wa);
    })[0];
  }

  const manifest = snapshot.manifest ?? { week_start: snapshot.name, source: 'unknown', complete: false };
  const rawDir = path.join(snapshot.dir, 'raw');
  const weekStart = manifest.week_start ?? snapshot.name;
  const weekLabel = manifest.week_label ?? isoWeekLabel(weekStart);

  const categoriesRaw = await readJson(path.join(rawDir, 'categories.json'));
  const modelsRaw = await exists(path.join(rawDir, 'models.json'))
    ? await readJson(path.join(rawDir, 'models.json'))
    : { models: [] };

  const allCategoryMeta = new Map();
  for (const c of categoriesRaw.categories ?? []) {
    allCategoryMeta.set(c.key, c);
  }

  // 모델 목록: 가중치 큰 순서(같으면 응답 순서)
  const models = [...(modelsRaw.models ?? [])]
    .filter((m) => m && m.model_id)
    .map((m) => ({
      model_id: m.model_id,
      name: m.name ?? m.model_id,
      model_label: m.model_label ?? null,
      provider: m.provider ?? null,
      weight: typeof m.weight === 'number' ? m.weight : null,
      web_search: m.web_search ?? null,
      collection: m.collection ?? null
    }))
    .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0));

  const categories = [];
  const questions = [];
  const pairs = [];
  const wordStatsByCategory = [];

  for (const categoryKey of scope.categories ?? []) {
    const meta = allCategoryMeta.get(categoryKey) ?? { key: categoryKey, name_ko: categoryKey };
    const questionsFile = path.join(rawDir, `categories__${categoryKey}__questions.json`);
    let qFile = null;
    if (await exists(questionsFile)) qFile = await readJson(questionsFile);
    const qRecords = new Map();
    for (const q of qFile?.questions ?? []) {
      if (q.status && q.status !== 'active') continue;
      qRecords.set(q.slug, q);
    }

    // 이 카테고리의 결과 모음(배치 파일 전부에서 찾는다)
    const results = [];
    for (const file of await readBatchFiles(rawDir)) {
      for (const r of file.results ?? []) {
        const cats = r.question?.categories ?? [];
        if (cats.includes(categoryKey) || (cats.length === 0 && (scope.categories ?? []).length === 1)) {
          results.push(r);
        }
      }
    }

    const catQuestions = [];
    for (const r of results) {
      const slug = r.question?.slug;
      if (!slug) continue;
      const qRecord = qRecords.get(slug);
      const text = r.question?.text ?? qRecord?.text ?? slug;
      const topEntities = (r.entities ?? []).filter((e) => e && e.name);
      if (topEntities.length === 0) continue; // 1위가 없으면 이 주에는 보여 줄 결과가 없다
      const top = topEntities.slice(0, 10).map((e, i) => ({
        rank: i + 1,
        name: e.name,
        slug: e.slug ?? null,
        url: genrankEntityUrl(e.name)
      }));
      const winner = top[0].name;

      const mentions = {};
      let mentionedCount = 0;
      let measuredModels = 0;
      for (const model of models) {
        const resp = (r.responses ?? []).find((x) => x.model_id === model.model_id);
        if (!resp) {
          mentions[model.model_id] = null;
          continue;
        }
        measuredModels += 1;
        const named = (resp.entities ?? []).some((e) => namesMatch(e.name, winner));
        mentions[model.model_id] = named;
        if (named) mentionedCount += 1;
      }

      const record = {
        slug,
        text,
        tokens: tokenize(text),
        category_key: categoryKey,
        category_name: meta.name_ko ?? categoryKey,
        week_start: r.week_start ?? weekStart,
        methodology_version: r.methodology_version ?? manifest.methodology_version ?? null,
        winner,
        top: top.slice(0, 3),
        top_all: top,
        mentions,
        mentioned_count: measuredModels > 0 ? mentionedCount : null,
        measured_models: measuredModels,
        question_rank_score: qRecord?.rank?.score ?? null,
        brands_named: qRecord?.gate?.entities ?? null,
        genrank_url: genrankQuestionUrl(slug),
        site_url: sitePath(`q/${encodeURIComponent(slug)}/`, scope.site.base_path),
        responses_measured_at: (r.responses ?? []).map((x) => ({
          model_id: x.model_id,
          status: x.status ?? null,
          names_count: (x.entities ?? []).length
        }))
      };
      catQuestions.push(record);
    }

    // 질문 순서: 원본 질문 목록 순서(질문 랭킹 점수 순) → 없으면 결과 순서
    const order = new Map([...qRecords.keys()].map((s, i) => [s, i]));
    catQuestions.sort((a, b) => (order.get(a.slug) ?? 999) - (order.get(b.slug) ?? 999));

    const winners = [];
    for (const q of catQuestions) {
      if (!winners.includes(q.winner)) winners.push(q.winner);
    }

    const category = {
      key: categoryKey,
      name: meta.name_ko ?? categoryKey,
      name_en: meta.name_en ?? null,
      name_ja: meta.name_ja ?? null,
      parent_key: meta.parent_key ?? null,
      questions: catQuestions.length,
      winner_count: winners.length,
      winners,
      brands: meta.brands ?? null,
      regional_questions: meta.regional_questions ?? null,
      leaders: (meta.leaders ?? []).slice(0, 3).map((l, i) => ({
        rank: i + 1,
        name: l.name,
        score: l.score,
        url: genrankEntityUrl(l.name)
      })),
      week_start: weekStart,
      methodology_version: manifest.methodology_version ?? null,
      genrank_url: genrankCategoryUrl(categoryKey),
      site_url: sitePath(`c/${encodeURIComponent(categoryKey)}/`, scope.site.base_path),
      question_slugs: catQuestions.map((q) => q.slug)
    };
    categories.push(category);
    questions.push(...catQuestions);

    // 대표 쌍: 설정에 적힌 featured_pair가 이 카테고리에 있으면 맨 앞으로
    const catPairs = buildPairs(catQuestions, scope.pair_rules ?? {});
    const featured = scope.featured_pair && scope.featured_pair.category === categoryKey
      ? catPairs.find((p) =>
        (p.a === scope.featured_pair.a && p.b === scope.featured_pair.b) ||
        (p.a === scope.featured_pair.b && p.b === scope.featured_pair.a))
      : null;
    const orderedPairs = [];
    if (featured) orderedPairs.push({ ...featured, featured: true });
    for (const p of catPairs) {
      if (featured && p.a === featured.a && p.b === featured.b) continue;
      orderedPairs.push({ ...p, featured: false });
    }
    for (const p of orderedPairs) {
      pairAddQuestionFields(p, catQuestions);
      pairs.push(p);
    }

    wordStatsByCategory.push({
      category_key: categoryKey,
      category_name: category.name,
      stats: computeWordStats(catQuestions, scope.word_rules ?? {})
    });
  }

  // 단어 페이지: 카테고리별 통계를 단어로 묶는다
  const wordMap = new Map();
  for (const block of wordStatsByCategory) {
    for (const st of block.stats) {
      if (!wordMap.has(st.word)) {
        wordMap.set(st.word, {
          word: st.word,
          representative: st.representative,
          disjoint: st.disjoint,
          by_category: []
        });
      }
      const w = wordMap.get(st.word);
      w.representative = w.representative || st.representative;
      w.disjoint = w.disjoint && st.disjoint;
      w.by_category.push({ category_key: block.category_key, category_name: block.category_name, ...st });
    }
  }
  const words = [...wordMap.values()].map((w) => {
    const first = w.by_category[0];
    return {
      ...w,
      nA: w.by_category.reduce((s, c) => s + c.nA, 0),
      nB: w.by_category.reduce((s, c) => s + c.nB, 0),
      distinctA: w.by_category.reduce((s, c) => s + c.distinctA, 0),
      distinctB: w.by_category.reduce((s, c) => s + c.distinctB, 0),
      site_url: sitePath(`w/${encodeURIComponent(w.word)}/`, scope.site.base_path),
      topA: first.topA,
      topB: first.topB,
      overlap: w.by_category.flatMap((c) => c.overlap)
    };
  }).sort((a, b) => {
    if (a.disjoint !== b.disjoint) return a.disjoint ? -1 : 1;
    if ((b.distinctA + b.distinctB) !== (a.distinctA + a.distinctB)) {
      return (b.distinctA + b.distinctB) - (a.distinctA + a.distinctB);
    }
    if ((b.nA + b.nB) !== (a.nA + a.nB)) return (b.nA + b.nB) - (a.nA + a.nB);
    return a.word.localeCompare(b.word, 'ko');
  });

  // 질문마다 들어 있는 단어 페이지 링크
  for (const q of questions) {
    q.word_links = words
      .filter((w) => w.by_category.some((c) => c.questionsA.includes(q.slug)))
      .map((w) => ({ word: w.word, site_url: w.site_url }));
  }

  // 이전 주 스냅샷이 있으면 1위 변동 계산
  const earlier = snapshots
    .filter((s) => (s.manifest?.week_start ?? s.name) < weekStart)
    .sort((a, b) => (b.manifest?.week_start ?? b.name).localeCompare(a.manifest?.week_start ?? a.name));
  const previousWeek = earlier[0] ?? null;
  const changes = [];
  if (previousWeek) {
    try {
      const prevDerived = await deriveForSnapshot(root, scope, previousWeek);
      for (const q of questions) {
        const prevQ = prevDerived.questions.find((x) => x.slug === q.slug);
        if (prevQ && prevQ.winner !== q.winner) {
          changes.push({
            slug: q.slug,
            text: q.text,
            from: prevQ.winner,
            to: q.winner,
            category_key: q.category_key,
            site_url: q.site_url
          });
        }
      }
    } catch {
      // 이전 스냅샷이 깨져 있으면 변동만 건너뛴다.
    }
  }

  let refreshStatus = null;
  if (await exists(path.join(root, 'data/refresh-status.json'))) {
    refreshStatus = await readJson(path.join(root, 'data/refresh-status.json'));
  }
  const isSample = (manifest.source ?? '') !== 'api';
  if (!refreshStatus) {
    refreshStatus = isSample
      ? { state: 'sample', message: '아직 API 키가 연결되지 않아 공개 페이지에서 확인한 예시 스냅샷으로 만들었습니다.', at: manifest.captured_at ?? null }
      : { state: 'ok', message: 'GenRank.com API v2로 받은 스냅샷입니다.', at: manifest.captured_at ?? null };
  }

  let previousWeekStart = null;
  if (previousWeek) previousWeekStart = previousWeek.manifest?.week_start ?? previousWeek.name;

  const meta = {
    site: scope.site,
    week_start: weekStart,
    week_label: weekLabel,
    week_date_ko: formatDate(weekStart),
    previous_week_start: previousWeekStart,
    generated_at: new Date().toISOString(),
    methodology_version: manifest.methodology_version ?? null,
    calculation_version: METHODOLOGY_VERSION,
    source: manifest.source ?? 'unknown',
    source_note: manifest.note ?? null,
    partial_fields: manifest.partial_fields ?? [],
    source_pages: manifest.source_pages ?? null,
    is_sample: isSample,
    scope: {
      categories: categories.length,
      questions: questions.length,
      brands: categories.reduce((s, c) => s + (c.brands ?? 0), 0)
    },
    refresh_status: refreshStatus,
    quota: manifest.quota ?? null,
    models
  };

  const derived = {
    meta,
    categories,
    questions,
    pairs,
    words,
    changes,
    wordStatsByCategory
  };

  await writeDerived(root, derived);
  return derived;
}

function pairAddQuestionFields(pair, catQuestions) {
  const qa = catQuestions.find((q) => q.slug === pair.a);
  const qb = catQuestions.find((q) => q.slug === pair.b);
  pair.a_text = qa?.text ?? '';
  pair.b_text = qb?.text ?? '';
  pair.a_category_key = qa?.category_key ?? null;
}

function formatDate(isoDate) {
  const [y, m, d] = String(isoDate).split('-').map(Number);
  if (!y || !m || !d) return String(isoDate);
  return `${y}년 ${m}월 ${d}일`;
}

async function readBatchFiles(rawDir) {
  const { promises: fs } = await import('node:fs');
  let names = [];
  try {
    names = await fs.readdir(rawDir);
  } catch {
    return [];
  }
  const batch = names.filter((n) => n.startsWith('questions__results') && n.endsWith('.json')).sort();
  const out = [];
  for (const n of batch) {
    out.push(await readJson(path.join(rawDir, n)));
  }
  return out;
}

// 이전 주 스냅샷만 따로 계산한다(파일을 다시 쓰지 않는다).
async function deriveForSnapshot(root, scope, snapshot) {
  const tmpRoot = await import('node:os').then((m) => m.tmpdir());
  // 간단히: 이전 스냅샷의 원본에서 질문별 1위만 뽑는다.
  const rawDir = path.join(snapshot.dir, 'raw');
  const prev = [];
  for (const file of await readBatchFiles(rawDir)) {
    for (const r of file.results ?? []) {
      const top = (r.entities ?? []).filter((e) => e && e.name);
      if (top.length === 0) continue;
      prev.push({ slug: r.question?.slug, winner: top[0].name });
    }
  }
  void root; void scope; void tmpRoot;
  return { questions: prev };
}

async function writeDerived(root, d) {
  const dir = path.join(root, 'data/derived');
  await writeJson(path.join(dir, 'meta.json'), d.meta);
  await writeJson(path.join(dir, 'categories.json'), d.categories);
  await writeJson(path.join(dir, 'questions.json'), d.questions);
  await writeJson(path.join(dir, 'pairs.json'), d.pairs);
  await writeJson(path.join(dir, 'words.json'), d.words);
  await writeJson(path.join(dir, 'changes.json'), d.changes);

  // 브라우저에서 검색·내 문장 다듬기에 쓰는 가벼운 색인
  const index = {
    week_start: d.meta.week_start,
    week_label: d.meta.week_label,
    week_date_ko: d.meta.week_date_ko,
    base_path: d.meta.site.base_path,
    categories: d.categories.map((c) => ({
      key: c.key, name: c.name, questions: c.questions, winner_count: c.winner_count, site_url: c.site_url
    })),
    questions: d.questions.map((q) => ({
      slug: q.slug,
      text: q.text,
      tokens: q.tokens,
      winner: q.winner,
      top: q.top.map((t) => t.name),
      category_key: q.category_key,
      category_name: q.category_name,
      site_url: q.site_url
    })),
    words: d.words.map((w) => ({ word: w.word, nA: w.nA, nB: w.nB, distinctA: w.distinctA, distinctB: w.distinctB, disjoint: w.disjoint, site_url: w.site_url }))
  };
  await writeJson(path.join(dir, 'index.json'), index);
}

// 직접 실행하면 결과를 요약해 출력한다.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  derive().then((d) => {
    console.log(`[derive] ${d.meta.week_label} 주(${d.meta.week_start}) — 카테고리 ${d.categories.length} · 질문 ${d.questions.length} · 쌍 ${d.pairs.length} · 단어 ${d.words.length}`);
  }).catch((err) => {
    console.error('[derive] 실패:', err.message);
    process.exit(1);
  });
}
