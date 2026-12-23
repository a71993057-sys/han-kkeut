#!/usr/bin/env node
// 계산 결과(data/derived/*.json) → 정적 사이트(dist/)
// 의존성 없음(Node 20 표준 라이브러리만). OG 그림만 Python Pillow(tools/og.py)로 만든다.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promises as fs, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { readJson, writeJson, writeText, exists } from './lib/fsutil.mjs';
import { escapeHtml as esc, escapeAttr, formatWeek, jsonForScript, pct } from './lib/html.mjs';
import { highlightChanged } from './lib/diff.mjs';
import {
  genrankEntityUrl, genrankQuestionUrl, genrankCategoryUrl, genrankHomeUrl,
  absoluteUrl, sitePath, askLinks
} from './lib/url.mjs';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

export async function buildSite({ repoRoot = REPO_ROOT, outDir = null, skipOg = false } = {}) {
  const root = repoRoot;
  const scope = await readJson(path.join(root, 'config/scope.json'));
  const copy = await readJson(path.join(root, 'content/ko.json'));
  const basePath = scope.site.base_path;
  const baseUrl = scope.site.base_url;

  const derivedPath = path.join(root, 'data/derived/meta.json');
  if (!(await exists(derivedPath))) {
    const { derive } = await import('./derive.mjs');
    await derive({ repoRoot: root });
  }
  const meta = await readJson(derivedPath);
  const categories = await readJson(path.join(root, 'data/derived/categories.json'));
  const questions = await readJson(path.join(root, 'data/derived/questions.json'));
  const pairs = await readJson(path.join(root, 'data/derived/pairs.json'));
  const words = await readJson(path.join(root, 'data/derived/words.json'));
  const changes = await readJson(path.join(root, 'data/derived/changes.json'));
  const indexJson = await readJson(path.join(root, 'data/derived/index.json'));

  const dist = outDir ? path.resolve(outDir) : path.join(root, 'dist');
  await fs.rm(dist, { recursive: true, force: true });
  await fs.mkdir(dist, { recursive: true });

  // public 정적 파일 복사
  await copyDir(path.join(root, 'public'), dist);

  const qBySlug = new Map(questions.map((q) => [q.slug, q]));
  const catByKey = new Map(categories.map((c) => [c.key, c]));
  const ogEntries = [];
  const pages = []; // sitemap용 {path, lastmod, priority}

  const ctx = {
    root, scope, copy, meta, categories, questions, pairs, words, changes,
    qBySlug, catByKey, basePath, baseUrl
  };

  // ---------- 홈 ----------
  const homeUrl = absoluteUrl('/', baseUrl);
  const featured = pairs.find((p) => p.featured) ?? pairs[0] ?? null;
  const homeOg = 'og/home.png';
  ogEntries.push({
    file: homeOg,
    kicker: '한 끗 · GenRank.com 데이터',
    title: copy.tagline,
    subtitle: `GenRank.com ${formatWeek(meta.week_start)} 측정 · 질문에 한 마디를 붙이면 1위가 바뀝니다`,
    footer: `출처: GenRank.com · ${meta.week_start} 주(${meta.week_label})`
  });
  const homeHtml = renderHome(ctx, { featured, ogImage: homeOg, canonical: homeUrl });
  await writeText(path.join(dist, 'index.html'), homeHtml);
  pages.push({ path: '/', lastmod: meta.week_start, priority: '1.0' });

  // ---------- 소개 ----------
  const aboutOg = 'og/about.png';
  ogEntries.push({
    file: aboutOg,
    kicker: '한 끗 · 계산 방법',
    title: '무엇을 어떻게 계산했나',
    subtitle: '토큰화 · 1위 비교 · 표본 수 · 한계와 출처 표기',
    footer: `출처: GenRank.com · ${meta.week_start} 주(${meta.week_label})`
  });
  await writeText(path.join(dist, 'about/index.html'), renderAbout(ctx, { ogImage: aboutOg, canonical: absoluteUrl('/about/', baseUrl) }));
  pages.push({ path: '/about/', lastmod: meta.week_start, priority: '0.5' });

  // ---------- 카테고리 ----------
  for (const cat of categories) {
    const ogFile = `og/c-${safeFileName(cat.key)}.png`;
    ogEntries.push({
      file: ogFile,
      kicker: `한 끗 · ${cat.name}`,
      title: `${cat.name} — 질문 ${cat.questions}개, 1위가 ${cat.winner_count}가지`,
      subtitle: cat.question_slugs.map((s) => qBySlug.get(s)?.winner).filter(Boolean).slice(0, 4).join(' · '),
      footer: `출처: GenRank.com · ${meta.week_start} 주(${meta.week_label})`
    });
    const file = path.join(dist, 'c', encodeURIComponent(cat.key), 'index.html');
    await writeText(file, renderCategory(ctx, cat, { ogImage: ogFile, canonical: absoluteUrl(`/c/${encodeURIComponent(cat.key)}/`, baseUrl) }));
    pages.push({ path: `/c/${encodeURIComponent(cat.key)}/`, lastmod: meta.week_start, priority: '0.8' });
  }

  // ---------- 질문 ----------
  for (const q of questions) {
    const ogFile = `og/q-${safeFileName(q.slug)}.png`;
    ogEntries.push({
      file: ogFile,
      kicker: `한 끗 · ${q.category_name} · 질문`,
      title: q.text,
      subtitle: `1위 ${q.winner}${q.top[1] ? ` · 2위 ${q.top[1].name}` : ''}${q.top[2] ? ` · 3위 ${q.top[2].name}` : ''}`,
      footer: `출처: GenRank.com · ${meta.week_start} 주(${meta.week_label})`
    });
    const file = path.join(dist, 'q', encodeURIComponent(q.slug), 'index.html');
    await writeText(file, renderQuestion(ctx, q, { ogImage: ogFile, canonical: absoluteUrl(`/q/${encodeURIComponent(q.slug)}/`, baseUrl) }));
    pages.push({ path: `/q/${encodeURIComponent(q.slug)}/`, lastmod: meta.week_start, priority: '0.7' });
  }

  // ---------- 단어 ----------
  for (const w of words) {
    const ogFile = `og/w-${w.word}.png`;
    ogEntries.push({
      file: ogFile,
      kicker: '한 끗 · AI 추천을 바꾸는 말',
      title: `‘${w.word}’이 들어간 질문과 아닌 질문`,
      subtitle: `들어간 질문 ${w.nA}개 · 1위 ${w.distinctA}가지 / 아닌 질문 ${w.nB}개 · 1위 ${w.distinctB}가지`,
      footer: `출처: GenRank.com · ${meta.week_start} 주(${meta.week_label})`
    });
    // 폴더·파일 이름은 한글 그대로 두고, 주소에서만 퍼센트 인코딩한다(정적 서버가 디코딩해 찾는다).
    const file = path.join(dist, 'w', w.word, 'index.html');
    await writeText(file, renderWord(ctx, w, { ogImage: ogFile, canonical: absoluteUrl(`/w/${encodeURIComponent(w.word)}/`, baseUrl) }));
    pages.push({ path: `/w/${encodeURIComponent(w.word)}/`, lastmod: meta.week_start, priority: '0.6' });
  }

  // ---------- 404 ----------
  await writeText(path.join(dist, '404.html'), render404(ctx));

  // ---------- robots / sitemap ----------
  const sitemap = renderSitemap(baseUrl, pages);
  await writeText(path.join(dist, 'sitemap.xml'), sitemap);
  await writeText(path.join(dist, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${absoluteUrl('/sitemap.xml', baseUrl)}\n`);

  // ---------- 브라우저용 색인 ----------
  await writeJson(path.join(dist, 'data/derived/index.json'), indexJson);

  // ---------- OG 그림 ----------
  const manifestPath = path.join(dist, 'og', 'manifest.json');
  await fs.mkdir(path.dirname(manifestPath), { recursive: true });
  await writeJson(manifestPath, ogEntries);
  if (!skipOg) {
    runOg(root, dist, manifestPath);
  }

  return { dist, pages, ogEntries };
}

// ============================================================================
// 공통 조각
// ============================================================================

function headAndShell(ctx, opts, content, { bodyAttrs = '', jsonLd = null, mainAttrs = '' } = {}) {
  const { copy, meta, basePath, scope } = ctx;
  const { title, description, canonical, ogImage, pageType = 'website', bodyClass = '', noindex = false } = opts;
  const ogUrl = absoluteUrl(encodeUrlPath(ogImage), ctx.baseUrl);
  const ld = jsonLd ? `<script type="application/ld+json">${jsonForScript(jsonLd)}</script>` : '';
  const robots = noindex ? '<meta name="robots" content="noindex">' : '';
  const nav = [
    `<a href="${esc(sitePath('/', basePath))}">찾기</a>`,
    ...ctx.categories.map((c) => `<a href="${esc(c.site_url)}">${esc(c.name)}</a>`),
    `<a href="${esc(sitePath('about/', basePath))}">계산 방법</a>`
  ].join('');

  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${escapeAttr(description)}">
<link rel="canonical" href="${esc(canonical)}">
${robots}
<meta property="og:type" content="${esc(pageType)}">
<meta property="og:site_name" content="${esc(copy.site_name)}">
<meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${escapeAttr(title)}">
<meta property="og:description" content="${escapeAttr(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(ogUrl)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeAttr(title)}">
<meta name="twitter:description" content="${escapeAttr(description)}">
<meta name="twitter:image" content="${esc(ogUrl)}">
<meta name="theme-color" content="#F7F4EC">
<link rel="icon" href="${esc(sitePath('favicon.svg', basePath))}" type="image/svg+xml">
<link rel="preload" href="${esc(sitePath('fonts/Hahmlet-var.woff2', basePath))}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${esc(sitePath('style.css', basePath))}">
${ld}
</head>
<body class="${esc(bodyClass)}" data-base="${escapeAttr(basePath)}" data-week-start="${escapeAttr(meta.week_start)}" data-week-label="${escapeAttr(meta.week_label)}" ${bodyAttrs}>
<a class="skip" href="#main">본문으로 건너뛰기</a>
<header class="site-head">
  <div class="wrap head-inner">
    <a class="brand" href="${esc(sitePath('/', basePath))}"><svg class="brand-mark" viewBox="0 0 34 14" width="34" height="14" aria-hidden="true"><path d="M2 11 C 7 5, 11 4, 17 8 S 27 12, 32 4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg><span>${esc(copy.site_name)}</span></a>
    <nav aria-label="주요 메뉴">${nav}</nav>
  </div>
</header>
<main id="main" class="wrap" ${mainAttrs}>
${content}
</main>
${renderFooter(ctx)}
<div class="visually-hidden" aria-live="polite" data-live></div>
<script src="${esc(sitePath('app.js', basePath))}" defer></script>
</body>
</html>
`;
}

function renderFooter(ctx) {
  const { copy, meta, basePath, scope } = ctx;
  const genrankLink = categoriesFirstUrl(ctx);
  return `<footer class="site-foot">
  <div class="wrap">
    <p class="source-line">${esc(copy.source_prefix)} <a href="${esc(genrankLink)}">${esc(copy.source_name)}</a> · ${esc(formatWeek(meta.week_start))}(${esc(meta.week_label)}) 측정${meta.methodology_version ? ` · 방법론 v${esc(meta.methodology_version)}` : ''}</p>
    <p class="fine">${esc(copy.disclaimer)}</p>
    <p class="fine"><a href="${esc(sitePath('about/', basePath))}">계산 방법과 한계</a> · <a href="${esc(scope.site.repo_url)}">소스 코드</a> · <a href="${esc(genrankHomeUrl())}">GenRank.com에서 더 보기</a></p>
  </div>
</footer>`;
}

function categoriesFirstUrl(ctx) {
  return ctx.categories[0]?.genrank_url ?? genrankHomeUrl();
}

function sourceLine(ctx, href, label) {
  const { copy, meta } = ctx;
  return `<p class="source-line">${esc(copy.source_prefix)} <a href="${esc(href)}">${esc(copy.source_name)}${label ? ` — ${esc(label)}` : ''}</a> · ${esc(formatWeek(meta.week_start))} 측정</p>`;
}

function noticeHtml(ctx) {
  const { meta, copy } = ctx;
  const parts = [];
  if (meta.refresh_status?.state === 'failed') {
    parts.push(`<p class="notice notice-warn" role="note"><strong>최신 측정 주를 받지 못했습니다.</strong> ${esc(meta.refresh_status.message ?? '')} 지금은 ${esc(meta.week_start)} 주 자료를 보여 줍니다.</p>`);
  }
  if (meta.is_sample) {
    parts.push(`<p class="notice" role="note">${esc(copy.sample_banner)}</p>`);
  }
  return parts.join('\n');
}

function searchBlock(ctx, { idPrefix = 'q' } = {}) {
  const { copy } = ctx;
  return `<section class="search" aria-labelledby="${idPrefix}-search-title">
  <h2 id="${idPrefix}-search-title" class="label">${esc(copy.search_label)}</h2>
  <form class="search-form" role="search" data-search-form>
    <label class="visually-hidden" for="${idPrefix}-search-input">${esc(copy.search_label)}</label>
    <div class="search-row">
      <input id="${idPrefix}-search-input" name="q" type="search" placeholder="${escapeAttr(copy.search_placeholder)}" autocomplete="off" enterkeyhint="search" data-search-input>
      <button class="btn btn-ink" type="submit">${esc(copy.search_button)}</button>
    </div>
  </form>
  <div class="search-results" data-search-results hidden aria-live="polite"></div>
  <noscript><p class="fine">검색은 브라우저에서 자바스크립트로 동작합니다. 아래 질문 목록을 바로 눌러도 됩니다.</p></noscript>
</section>`;
}

function servicesCompact(ctx, q) {
  if (!q || !q.mentions || q.mentioned_count === null) {
    return `<p class="mentions-empty">${esc(ctx.copy.services_unknown)}</p>`;
  }
  const items = ctx.meta.models.map((m) => {
    const v = q.mentions[m.model_id];
    const cls = v === true ? 'is-yes' : v === false ? 'is-no' : 'is-unknown';
    const label = v === true ? '언급' : v === false ? '없음' : '자료 없음';
    return `<li class="${cls}"><span class="m-name">${esc(m.name)}</span> <span class="m-val">${label}</span></li>`;
  }).join('');
  return `<p class="mentions-count">이번 주 응답에서 1위를 부른 AI <strong>${q.mentioned_count}/${q.measured_models}</strong></p>
  <ul class="mentions">${items}</ul>`;
}

function renderCompare(ctx, pair, opts = {}) {
  const { copy, meta, qBySlug } = ctx;
  const qa = qBySlug.get(pair.a);
  const qb = qBySlug.get(pair.b);
  if (!qa || !qb) return '';
  const id = opts.id ?? `pair-${pair.a}--${pair.b}`;
  const hidden = opts.hidden ? ' hidden' : '';
  const headText = pair.headlineA && pair.headlineB
    ? `${pair.headlineA} → ${pair.headlineB}`
    : (pair.changedA[0] ?? pair.changedB[0] ?? '');
  const featuredBadge = pair.featured ? '<span class="featured-mark">대표 비교</span>' : '';
  const headingLevel = opts.headingLevel ?? 3;
  const hTag = `h${headingLevel}`;
  return `<article class="compare" id="${esc(id)}" data-pair-a="${escapeAttr(pair.a)}" data-pair-b="${escapeAttr(pair.b)}"${hidden}>
  <p class="compare-kicker">${featuredBadge}질문 두 개를 견주면 · 바뀐 말 <strong>${esc(headText)}</strong></p>
  <div class="compare-sentences">
    <div class="sentence-block">
      <${hTag} class="sentence" lang="ko">${highlightChanged(qa.text, pair.changedA, esc)}</${hTag}>
      <p class="sentence-caption"><a href="${esc(qa.site_url)}">이 질문 살펴보기</a></p>
    </div>
    <div class="compare-arrow" aria-hidden="true"><svg viewBox="0 0 24 28" width="20" height="24"><path d="M12 2 V22 M4 15 L12 24 L20 15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
    <div class="sentence-block">
      <${hTag} class="sentence" lang="ko">${highlightChanged(qb.text, pair.changedB, esc)}</${hTag}>
      <p class="sentence-caption"><a href="${esc(qb.site_url)}">이 질문 살펴보기</a></p>
    </div>
  </div>
  <p class="compare-result"><span class="result-label">바뀐 말</span> <strong>${esc(pair.headlineA ?? '')} → ${esc(pair.headlineB ?? '')}</strong> <span class="result-dot" aria-hidden="true">·</span> <span class="result-label">1위</span> <strong>${esc(qa.winner)} → ${esc(qb.winner)}</strong></p>
  <div class="winners">
    <div class="winner-col">
      <p class="winner-rank">1위</p>
      <p class="winner-name"><a href="${esc(genrankEntityUrl(qa.winner))}">${esc(qa.winner)}</a></p>
      ${servicesCompact(ctx, qa)}
      <p class="source-line">${esc(copy.source_prefix)} <a href="${esc(genrankQuestionUrl(qa.slug))}">${esc(copy.source_name)} — 이 질문</a> · ${esc(meta.week_start)} 주</p>
    </div>
    <div class="winner-col">
      <p class="winner-rank">1위</p>
      <p class="winner-name"><a href="${esc(genrankEntityUrl(qb.winner))}">${esc(qb.winner)}</a></p>
      ${servicesCompact(ctx, qb)}
      <p class="source-line">${esc(copy.source_prefix)} <a href="${esc(genrankQuestionUrl(qb.slug))}">${esc(copy.source_name)} — 이 질문</a> · ${esc(meta.week_start)} 주</p>
    </div>
  </div>
  <p class="fine">바뀐 말은 두 질문 문장에서 겹치지 않는 토큰입니다. 순위는 GenRank.com 질문 결과(4주 누적 점수) 순서이고, AI 서비스 언급은 ${esc(meta.week_start)} 주에 받은 응답 기준입니다. 인과가 아니라 측정 결과입니다.</p>
  <div class="compare-actions">
    <button class="btn btn-line" type="button" data-copy="${escapeAttr(qb.text)}" data-copy-label="${escapeAttr(copy.copy_button)}">${esc(copy.copy_button)}</button>
    <a class="btn btn-line" href="${esc(askLinks(qb.text).chatgpt)}" target="_blank" rel="noopener">${esc(copy.ask_chatgpt)}</a>
  </div>
</article>`;
}

// ============================================================================
// 홈
// ============================================================================

function renderHome(ctx, { featured, ogImage, canonical }) {
  const { copy, meta, categories, questions, words, changes, basePath } = ctx;
  const title = `${copy.site_name} — 같은 ‘치과’도 한 마디에 AI 1위가 바뀝니다`;
  const description = `GenRank.com이 측정한 ‘치과’ 질문 5개의 1위가 모두 다릅니다. 질문에 말 한 마디를 붙이면 AI 1위가 누구로 바뀌는지 견주고, 마음에 드는 문장을 복사해 ChatGPT·Claude·Gemini에 그대로 물어보세요. 출처: GenRank.com · ${meta.week_start} 주 측정`;

  const cat = categories[0];
  const qRows = questions.map((q, i) => `<li class="q-row">
      <span class="q-order">${String(i + 1).padStart(2, '0')}</span>
      <div class="q-row-body">
        <a class="q-row-text" href="${esc(q.site_url)}" lang="ko">${esc(q.text)}</a>
        <p class="q-row-winner"><span class="rank-tag">1위</span> <a href="${esc(genrankEntityUrl(q.winner))}">${esc(q.winner)}</a></p>
      </div>
    </li>`).join('\n');

  const wordRows = words.length === 0
    ? `<p class="fine">아직 표본이 충분한 말이 없습니다. 질문이 더 모이면 이곳에 표시됩니다.</p>`
    : `<ul class="word-list">${words.slice(0, 5).map((w) => `<li>
        <a class="word-link" href="${esc(w.site_url)}">‘${esc(w.word)}’</a>
        <span class="word-stat">들어간 질문 ${w.nA}개(1위 ${w.distinctA}가지) · 아닌 질문 ${w.nB}개(1위 ${w.distinctB}가지)${w.disjoint ? ' · 겹친 1위 없음' : ` · 겹친 1위 ${w.overlap.length}개`}</span>
      </li>`).join('')}</ul>`;

  const changeSection = changes.length > 0
    ? `<ul class="change-list">${changes.map((c) => `<li><a href="${esc(c.site_url)}">${esc(c.text)}</a> <span class="change-from">${esc(c.from)}</span> → <strong>${esc(c.to)}</strong></li>`).join('')}</ul>`
    : `<p class="fine">${esc(copy.week_changed_none)}</p>`;

  const otherCats = categories.slice(1);
  const catsLine = otherCats.length
    ? `<p class="fine">다른 주제: ${otherCats.map((c) => `<a href="${esc(c.site_url)}">${esc(c.name)}</a>`).join(' · ')}</p>`
    : '';

  const content = `<section class="hero">
  <h1><span class="h1-name">${esc(copy.site_name)}</span><span class="h1-tagline">같은 ‘치과’도 한 마디에 AI 1위가 바뀝니다</span></h1>
  <p class="lead">${esc(copy.lead)}</p>
  <p class="why">${esc(copy.why)}</p>
</section>
${noticeHtml(ctx)}
${searchBlock(ctx, { idPrefix: 'home' })}
<section class="featured-compare" aria-labelledby="featured-title">
  <h2 id="featured-title" class="section-title">질문 한 끗 다르게 물으면</h2>
  ${featured ? renderCompare(ctx, featured, { id: 'featured-pair', headingLevel: 3 }) : '<p class="fine">견줄 질문 쌍이 아직 없습니다.</p>'}
</section>
<section class="case" aria-labelledby="case-title">
  <h2 id="case-title" class="section-title">${cat ? `${esc(cat.name)} 질문 ${cat.questions}개 · 1위가 ${cat.winner_count}가지` : '수록 주제'}</h2>
  <ol class="q-list">
${qRows}
  </ol>
  <p class="source-line">${esc(copy.source_prefix)} <a href="${esc(cat?.genrank_url ?? genrankHomeUrl())}">${esc(copy.source_name)} — ${esc(cat?.name ?? '')} 카테고리</a> · ${esc(formatWeek(meta.week_start))} 측정</p>
  <p><a class="text-link" href="${esc(cat?.site_url ?? sitePath('/', basePath))}">${esc(copy.hero_cta)}</a></p>
  ${catsLine}
</section>
<section class="week-changes" aria-labelledby="changes-title">
  <h2 id="changes-title" class="section-title">${esc(copy.week_changed_title)}</h2>
  ${changeSection}
</section>
<section class="words" aria-labelledby="words-title">
  <h2 id="words-title" class="section-title">${esc(copy.word_section_title)}</h2>
  ${wordRows}
  <p class="fine">${esc(copy.word_section_note)}</p>
</section>
<section class="my-sentence" aria-labelledby="my-sentence-title">
  <h2 id="my-sentence-title" class="section-title">${esc(copy.my_sentence_title)}</h2>
  <label class="visually-hidden" for="my-sentence-input">쓰려는 문장</label>
  <textarea id="my-sentence-input" class="sentence-input" rows="2" placeholder="예: 강남 라미네이트 치과" data-my-sentence-input></textarea>
  <div class="near-results" data-near-results aria-live="polite"><p class="fine">${esc(copy.my_sentence_empty)}</p></div>
  <p class="fine">브라우저 안에서만 계산합니다. 문장은 서버로 보내지 않습니다.</p>
</section>
<section class="saved" aria-labelledby="saved-title">
  <h2 id="saved-title" class="section-title">${esc(copy.saved_title)}</h2>
  <div class="saved-list" data-saved-list aria-live="polite"><p class="fine">${esc(copy.saved_empty)}</p></div>
  <p class="fine">${esc(copy.saved_note)}</p>
</section>`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: copy.site_name,
    url: absoluteUrl('/', ctx.baseUrl),
    description,
    inLanguage: 'ko',
    isBasedOn: genrankHomeUrl()
  };
  return headAndShell(ctx, {
    title, description, canonical, ogImage, pageType: 'website'
  }, content, { jsonLd, bodyClass: 'page-home' });
}

// ============================================================================
// 카테고리
// ============================================================================

function renderCategory(ctx, cat, { ogImage, canonical }) {
  const { copy, meta, questions, pairs } = ctx;
  const catQuestions = cat.question_slugs.map((s) => ctx.qBySlug.get(s)).filter(Boolean);
  const catPairs = pairs.filter((p) => p.a_category_key === cat.key || catQuestions.some((q) => q.slug === p.a));
  const catWords = ctx.words.filter((w) => w.by_category.some((b) => b.category_key === cat.key));

  const title = `${cat.name} — 질문 ${cat.questions}개에 1위가 ${cat.winner_count}가지 | ${copy.site_name}`;
  const description = `${cat.name} 질문 ${cat.questions}개에서 1위가 ${cat.winner_count}가지로 갈렸습니다(${meta.week_start} 주, GenRank.com). 질문에 붙인 말에 따라 달라지는 1위를 견주고 GenRank.com 원문으로 이어집니다.`;

  const qRows = catQuestions.map((q, i) => `<li class="q-row">
    <span class="q-order">${String(i + 1).padStart(2, '0')}</span>
    <div class="q-row-body">
      <a class="q-row-text" href="${esc(q.site_url)}" lang="ko">${esc(q.text)}</a>
      <p class="q-row-winner"><span class="rank-tag">1위</span> <a href="${esc(genrankEntityUrl(q.winner))}">${esc(q.winner)}</a>${q.top[1] ? ` <span class="q-others">2위 ${esc(q.top[1].name)} · 3위 ${esc(q.top[2]?.name ?? '')}</span>` : ''}</p>
    </div>
  </li>`).join('\n');

  const optionsA = catQuestions.map((q) => `<option value="${escapeAttr(q.slug)}"${ctxPairsDefault(catPairs, q.slug, 'a') ? ' selected' : ''}>${esc(q.text)}</option>`).join('');
  const optionsB = catQuestions.map((q) => `<option value="${escapeAttr(q.slug)}"${ctxPairsDefault(catPairs, q.slug, 'b') ? ' selected' : ''}>${esc(q.text)}</option>`).join('');

  const pairBlocks = catPairs.length === 0
    ? '<p class="fine">견줄 질문 쌍이 아직 없습니다.</p>'
    : catPairs.map((p, i) => renderCompare(ctx, p, {
      id: `pair-${p.a}--${p.b}`,
      hidden: !(p.featured || (i === 0 && !catPairs.some((x) => x.featured))),
      headingLevel: 3
    })).join('\n');

  const wordRows = catWords.length === 0
    ? '<p class="fine">이 주제에는 아직 표본이 충분한 말이 없습니다.</p>'
    : `<ul class="word-list">${catWords.map((w) => {
      const b = w.by_category.find((x) => x.category_key === cat.key);
      return `<li><a class="word-link" href="${esc(w.site_url)}">‘${esc(w.word)}’</a> <span class="word-stat">들어간 질문 ${b.nA}개(1위 ${b.distinctA}가지 · ${b.winnersA.map(esc).join(', ')}) · 아닌 질문 ${b.nB}개(1위 ${b.distinctB}가지 · ${b.winnersB.map(esc).join(', ')})${b.disjoint ? ' · 겹친 1위 없음' : ` · 겹친 1위 ${b.overlap.length}개`}</span></li>`;
    }).join('')}</ul>`;

  const emptyBlock = catQuestions.length === 0
    ? `<p class="notice">${esc(copy.no_questions)} — <a href="${esc(cat.genrank_url)}">${esc(copy.source_name)}에서 보기</a></p>`
    : '';

  const content = `<nav class="crumbs" aria-label="위치"><a href="${esc(sitePath('/', ctx.basePath))}">찾기</a> <span aria-hidden="true">/</span> <span>${esc(cat.name)}</span></nav>
<header class="cat-head">
  <p class="kicker">주제 · ${esc(cat.name)}</p>
  <h1>${esc(cat.name)}</h1>
  <p class="cat-summary">질문 <strong>${cat.questions}개</strong> · 1위가 <strong>${cat.winner_count}가지</strong>${cat.brands ? ` · 브랜드 ${cat.brands}개` : ''} · ${esc(meta.week_start)} 주(${esc(meta.week_label)}) 측정${meta.methodology_version ? ` · 방법론 v${esc(meta.methodology_version)}` : ''}</p>
  <p class="source-line">${esc(copy.source_prefix)} <a href="${esc(cat.genrank_url)}">${esc(copy.source_name)} — ${esc(cat.name)} 카테고리</a></p>
</header>
${noticeHtml(ctx)}
${searchBlock(ctx, { idPrefix: 'cat' })}
<section class="q-list-section" aria-labelledby="q-list-title">
  <h2 id="q-list-title" class="section-title">측정된 질문 ${cat.questions}개</h2>
  ${emptyBlock}
  <ol class="q-list">
${qRows}
  </ol>
</section>
<section class="pair-section" aria-labelledby="pair-title">
  <h2 id="pair-title" class="section-title">${esc(copy.bank_title)}</h2>
  <form class="pair-picker" data-pair-picker>
    <div class="pair-field">
      <label for="pair-select-a">질문 하나</label>
      <select id="pair-select-a" data-pair-select="a">${optionsA}</select>
    </div>
    <div class="pair-field">
      <label for="pair-select-b">질문 둘</label>
      <select id="pair-select-b" data-pair-select="b">${optionsB}</select>
    </div>
    <button class="btn btn-ink" type="submit">견주기</button>
  </form>
  <p class="pair-message fine" data-pair-message aria-live="polite"></p>
  <div class="pair-list" data-pair-list>
${pairBlocks}
  </div>
  <noscript><p class="fine">견주기 선택 상자는 자바스크립트로 동작합니다. 질문마다 따로 열어 볼 수도 있습니다.</p></noscript>
</section>
<section class="words" aria-labelledby="cat-words-title">
  <h2 id="cat-words-title" class="section-title">${esc(copy.word_section_title)}</h2>
  ${wordRows}
  <p class="fine">${esc(copy.word_section_note)} 표본 수가 작은 말은 대표로 쓰지 않았습니다.</p>
</section>`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: `${cat.name} — 질문 ${cat.questions}개, 1위가 ${cat.winner_count}가지`,
    url: canonical,
    description,
    inLanguage: 'ko',
    about: { '@type': 'Thing', name: `${cat.name} (GenRank.com 카테고리)`, sameAs: cat.genrank_url },
    isPartOf: { '@type': 'WebSite', name: copy.site_name, url: absoluteUrl('/', ctx.baseUrl) }
  };
  return headAndShell(ctx, {
    title, description, canonical, ogImage, pageType: 'website'
  }, content, { jsonLd, bodyClass: 'page-category' });
}

function ctxPairsDefault(catPairs, slug, which) {
  const first = catPairs.find((p) => p.featured) ?? catPairs[0];
  if (!first) return false;
  return which === 'a' ? first.a === slug : first.b === slug;
}

// ============================================================================
// 질문
// ============================================================================

function renderQuestion(ctx, q, { ogImage, canonical }) {
  const { copy, meta, questions, basePath } = ctx;
  const cat = ctx.catByKey.get(q.category_key);
  const title = `${q.text} — 1위 ${q.winner} | ${copy.site_name}`;
  const description = `${q.text} — GenRank.com ${meta.week_start} 주 질문 결과 1위 ${q.winner}${q.top[1] ? `, 2위 ${q.top[1].name}` : ''}${q.top[2] ? `, 3위 ${q.top[2].name}` : ''}. 이 문장을 복사해 AI에 그대로 물어보세요. 출처: GenRank.com`;

  const similar = findSimilar(q, questions, 3);
  const similarRows = similar.length === 0
    ? '<p class="fine">비슷한 질문이 아직 없습니다.</p>'
    : `<ul class="similar-list">${similar.map((s) => `<li>
        <a class="q-row-text" href="${esc(s.q.site_url)}" lang="ko">${esc(s.q.text)}</a>
        <p class="q-row-winner"><span class="rank-tag">1위</span> <a href="${esc(genrankEntityUrl(s.q.winner))}">${esc(s.q.winner)}</a> <span class="q-others">겹친 말 ${s.shared.length}개${s.shared.length ? `: ${s.shared.map(esc).join(', ')}` : ''}</span></p>
      </li>`).join('')}</ul>`;

  const rankRows = q.top.map((t) => `<li class="rank-item">
      <span class="rank-num" aria-hidden="true">${t.rank}</span>
      <div class="rank-body">
        <p class="rank-name"><span class="visually-hidden">${t.rank}위 </span><a href="${esc(t.url)}">${esc(t.name)}</a></p>
        ${t.rank === 1 ? `<p class="rank-meta">${q.mentioned_count === null ? esc(copy.services_unknown) : `이번 주 응답 ${q.measured_models}곳 중 <strong>${q.mentioned_count}곳</strong>이 이 이름을 불렀습니다`}</p>` : ''}
      </div>
    </li>`).join('');

  const serviceRows = ctx.meta.models.map((m) => {
    const v = q.mentions?.[m.model_id];
    const cls = v === true ? 'is-yes' : v === false ? 'is-no' : 'is-unknown';
    const val = v === true ? '언급' : v === false ? '없음' : copy.services_unknown;
    return `<li class="service ${cls}">
      <span class="service-name">${esc(m.name)}${m.model_label ? ` <span class="service-label">${esc(m.model_label)}</span>` : ''}</span>
      <span class="service-weight">${m.weight === null ? '' : `가중치 ${pct(m.weight)}`}</span>
      <span class="service-val">${val}</span>
    </li>`;
  }).join('');

  const links = askLinks(q.text);
  const wordsLine = (q.word_links ?? []).length
    ? `<p class="word-links">이 질문에 들어 있는 말: ${q.word_links.map((w) => `<a href="${esc(w.site_url)}">‘${esc(w.word)}’</a>`).join(' · ')}</p>`
    : '';

  const content = `<nav class="crumbs" aria-label="위치"><a href="${esc(sitePath('/', basePath))}">찾기</a> <span aria-hidden="true">/</span> <a href="${esc(cat?.site_url ?? sitePath('/', basePath))}">${esc(cat?.name ?? q.category_name)}</a> <span aria-hidden="true">/</span> <span>질문</span></nav>
<article class="question-page">
  <header class="q-head">
    <p class="kicker">${esc(q.category_name)} · 질문</p>
    <h1 class="question-text" lang="ko">${esc(q.text)}</h1>
    <p class="week-line">GenRank.com ${esc(meta.week_start)} 주(${esc(meta.week_label)}) 측정${meta.methodology_version ? ` · 방법론 v${esc(meta.methodology_version)}` : ''}</p>
    <p class="source-line">${esc(copy.source_prefix)} <a href="${esc(q.genrank_url)}">${esc(copy.source_name)} — 이 질문의 순위와 AI별 원문 답변</a></p>
  </header>
  ${noticeHtml(ctx)}
  <section class="top3" aria-labelledby="top-title">
    <h2 id="top-title" class="section-title">${esc(copy.top_title)}</h2>
    <ol class="rank-list">
${rankRows}
    </ol>
    <p class="fine">GenRank.com 질문 랭킹 순서를 그대로 옮겼습니다. 순위는 4주 누적 점수 기준입니다. 1위의 점수: ${esc(String(q.question_rank_score ?? '—'))}${q.brands_named ? ` · 이 질문에서 이름이 나온 브랜드 ${q.brands_named}개` : ''}</p>
    <p class="source-line">${esc(copy.source_prefix)} <a href="${esc(q.genrank_url)}">${esc(copy.source_name)} — ${esc(q.text)}</a> · ${esc(formatWeek(q.week_start))}</p>
  </section>
  <section class="services" aria-labelledby="services-title">
    <h2 id="services-title" class="section-title">${esc(copy.services_title)}</h2>
    <ul class="service-list">${serviceRows}</ul>
    <p class="fine">${esc(copy.services_note.replace('2026-12-20', meta.week_start))}</p>
  </section>
  <section class="ask" aria-labelledby="ask-title">
    <h2 id="ask-title" class="section-title">이 문장으로 AI에 묻기</h2>
    <div class="ask-actions">
      <button class="btn btn-ink" type="button" data-copy="${escapeAttr(q.text)}" data-copy-label="${escapeAttr(copy.copy_button)}">${esc(copy.copy_button)}</button>
      <a class="btn btn-line" href="${esc(links.chatgpt)}" target="_blank" rel="noopener">${esc(copy.ask_chatgpt)}</a>
      <a class="btn btn-line" href="${esc(links.claude)}" target="_blank" rel="noopener">${esc(copy.ask_claude)}</a>
      <a class="btn btn-line" href="${esc(links.gemini)}" target="_blank" rel="noopener" data-copy-before-nav="${escapeAttr(q.text)}">${esc(copy.ask_gemini)}</a>
      <button class="btn btn-line" type="button" data-save-question="${escapeAttr(q.slug)}" data-save-text="${escapeAttr(q.text)}">${esc(copy.save_button)}</button>
    </div>
    <p class="fine">${esc(copy.ask_note)}</p>
  </section>
  <section class="similar" aria-labelledby="similar-title">
    <h2 id="similar-title" class="section-title">${esc(copy.similar_title)}</h2>
    ${similarRows}
  </section>
  ${wordsLine}
</article>
<p><a class="text-link" href="${esc(sitePath('/', basePath))}">다른 질문 찾기</a></p>`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: q.text,
    url: canonical,
    description,
    inLanguage: 'ko',
    about: { '@type': 'Question', name: q.text },
    isPartOf: { '@type': 'WebPage', name: `${q.category_name} — 질문 ${cat?.questions ?? ''}개`, url: absoluteUrl(`/c/${encodeURIComponent(q.category_key)}/`, ctx.baseUrl) },
    isBasedOn: q.genrank_url
  };
  return headAndShell(ctx, {
    title, description, canonical, ogImage, pageType: 'article'
  }, content, { jsonLd, bodyClass: 'page-question' });
}

export function findSimilar(q, questions, limit = 3) {
  const own = new Set(q.tokens ?? []);
  return questions
    .filter((x) => x.slug !== q.slug && x.category_key === q.category_key)
    .map((x, i) => {
      const shared = (x.tokens ?? []).filter((t) => own.has(t));
      return { q: x, shared, score: shared.length, i };
    })
    .sort((a, b) => (b.score - a.score) || (a.i - b.i))
    .slice(0, limit);
}

// ============================================================================
// 단어
// ============================================================================

function renderWord(ctx, w, { ogImage, canonical }) {
  const { copy, meta, qBySlug } = ctx;
  const title = `‘${w.word}’이 들어간 질문과 아닌 질문의 1위 | ${copy.site_name}`;
  const description = `‘${w.word}’이 들어간 질문 ${w.nA}개와 아닌 질문 ${w.nB}개에서 1위가 어떻게 다른지 표본 수와 함께 보여 줍니다. 한 끗이 GenRank.com API 응답으로 계산(${meta.week_start} 주).`;

  const blocks = w.by_category.map((b) => {
    const listA = b.questionsA.map((slug) => qBySlug.get(slug)).filter(Boolean);
    const listB = b.questionsB.map((slug) => qBySlug.get(slug)).filter(Boolean);
    const rows = (list) => list.map((q) => `<li>
      <a class="q-row-text" href="${esc(q.site_url)}" lang="ko">${esc(q.text)}</a>
      <p class="q-row-winner"><span class="rank-tag">1위</span> <a href="${esc(genrankEntityUrl(q.winner))}">${esc(q.winner)}</a></p>
    </li>`).join('');
    return `<section class="word-block" aria-labelledby="word-${escapeAttr(b.category_key)}">
  <h2 id="word-${escapeAttr(b.category_key)}" class="section-title">${esc(b.category_name)} · ‘${esc(w.word)}’</h2>
  <p class="word-summary">‘${esc(w.word)}’이 들어간 질문 <strong>${b.nA}개</strong> → 1위 <strong>${b.distinctA}가지</strong> (${b.winnersA.map(esc).join(', ')})<br>들어가지 않은 질문 <strong>${b.nB}개</strong> → 1위 <strong>${b.distinctB}가지</strong> (${b.winnersB.map(esc).join(', ')})<br>${b.disjoint ? '<strong>겹친 1위 없음</strong>' : `겹친 1위: ${b.overlap.map(esc).join(', ')}`}</p>
  <div class="word-columns">
    <div class="word-col">
      <h3 class="word-col-title">‘${esc(w.word)}’이 들어간 질문</h3>
      <ul class="q-list q-list-compact">${rows(listA)}</ul>
    </div>
    <div class="word-col">
      <h3 class="word-col-title">들어가지 않은 질문</h3>
      <ul class="q-list q-list-compact">${rows(listB)}</ul>
    </div>
  </div>
  <p class="source-line">${esc(copy.source_prefix)} <a href="${esc(ctx.catByKey.get(b.category_key)?.genrank_url ?? genrankHomeUrl())}">${esc(copy.source_name)} — ${esc(b.category_name)} 카테고리</a> · ${esc(formatWeek(meta.week_start))} 측정</p>
</section>`;
  }).join('\n');

  const content = `<nav class="crumbs" aria-label="위치"><a href="${esc(sitePath('/', ctx.basePath))}">찾기</a> <span aria-hidden="true">/</span> <span>‘${esc(w.word)}’</span></nav>
<header class="word-head">
  <p class="kicker">AI 추천을 바꾸는 말</p>
  <h1>‘${esc(w.word)}’이 들어간 질문과 아닌 질문</h1>
  <p class="lead">‘${esc(w.word)}’이 들어간 질문 ${w.nA}개에서 1위는 ${w.distinctA}가지, 들어가지 않은 질문 ${w.nB}개에서 1위는 ${w.distinctB}가지${w.disjoint ? '로 서로 겹치지 않았습니다.' : '입니다.'}</p>
  <p class="fine">표본이 작으면 우연일 수 있습니다. 수치는 GenRank.com API 응답에서 한 끗이 계산한 것이며 GenRank.com의 공식 순위가 아닙니다.</p>
</header>
${noticeHtml(ctx)}
${blocks}
<p class="fine">계산 방법: 질문 문장을 토큰(뜻이 있는 낱말)으로 나눈 뒤, 그 말이 들어간 질문과 아닌 질문으로 나눠 각각의 1위 이름을 셉니다. <a href="${esc(sitePath('about/', ctx.basePath))}">계산 방법과 한계</a></p>`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title,
    url: canonical,
    description,
    inLanguage: 'ko',
    isPartOf: { '@type': 'WebSite', name: copy.site_name, url: absoluteUrl('/', ctx.baseUrl) }
  };
  return headAndShell(ctx, { title, description, canonical, ogImage, pageType: 'article' }, content, { jsonLd, bodyClass: 'page-word' });
}

// ============================================================================
// 소개
// ============================================================================

function renderAbout(ctx, { ogImage, canonical }) {
  const { copy, meta, scope } = ctx;
  const title = `계산 방법과 한계 | ${copy.site_name}`;
  const description = `한 끗이 GenRank.com API v2 응답으로 1위와 바뀐 말을 계산하는 방법, 표본 수, 한계, 출처 표기와 AI 도구 사용 범위를 밝힙니다.`;
  const endpoints = [
    ['GET /runs', '새 측정 주가 완료됐는지 확인'],
    ['GET /models', 'AI 서비스 6곳의 가중치'],
    ['GET /methodology', '방법론 버전'],
    ['GET /categories', '수록 카테고리 목록'],
    ['GET /categories/{key}/questions', '카테고리의 질문 문장 목록'],
    ['GET /questions/results', '질문별 1위·상위 브랜드·AI별 응답(50개씩)']
  ].map(([p, d]) => `<tr><th scope="row"><code>${esc(p)}</code></th><td>${esc(d)}</td></tr>`).join('');

  const content = `<nav class="crumbs" aria-label="위치"><a href="${esc(sitePath('/', ctx.basePath))}">찾기</a> <span aria-hidden="true">/</span> <span>계산 방법</span></nav>
<article class="about">
  <header>
    <p class="kicker">계산 방법과 한계</p>
    <h1>한 끗은 이렇게 계산합니다</h1>
    <p class="lead">같은 주제라도 질문에 붙인 말에 따라 GenRank.com이 측정한 1위가 어떻게 달라지는지 보여 주고, 마음에 드는 문장을 복사해 AI에 그대로 물어보게 잇는 정적 웹 서비스입니다.</p>
    <p class="source-line">${esc(copy.source_prefix)} <a href="${esc(categoriesFirstUrl(ctx))}">${esc(copy.source_name)}</a> · ${esc(meta.week_start)} 주(${esc(meta.week_label)}) · 방법론 v${esc(meta.methodology_version ?? '—')}</p>
  </header>
  ${noticeHtml(ctx)}
  <section aria-labelledby="about-what">
    <h2 id="about-what" class="section-title">무엇을 하나</h2>
    <ol class="about-list">
      <li><strong>찾기</strong> — 질문 문장·주제·1위 이름을 브라우저에서 검색합니다(수록 범위 안에서만).</li>
      <li><strong>견주기</strong> — 질문 두 개를 골라 두 문장에서 겹치지 않는 말(주홍 교정 표시)과 각 질문의 1위, 1위를 부른 AI 서비스, 측정 주를 나란히 봅니다.</li>
      <li><strong>묻기</strong> — 문장을 복사하거나 ChatGPT·Claude·Gemini로 이어서 묻습니다. ‘내 문장함’은 이 브라우저에만 저장됩니다.</li>
      <li><strong>내 문장 다듬기</strong> — 쓴 문장과 단어가 가장 많이 겹치는 질문 3개와 1위를 브라우저 안에서 계산합니다.</li>
    </ol>
    <p class="fine">여는 순간: AI 검색이나 챗봇에 “치과 추천해 줘”처럼 묻기 직전. 수록 범위: 주제 ${meta.scope.categories}개 · 질문 ${meta.scope.questions}개 · 이름이 나온 브랜드 ${meta.scope.brands}개(${esc(meta.week_start)} 주 기준).</p>
  </section>
  <section aria-labelledby="about-data">
    <h2 id="about-data" class="section-title">데이터와 출처</h2>
    <p>모든 질문 문장, 1위·상위 브랜드, AI 서비스별 응답은 GenRank.com API v2 응답에서 나옵니다. 응답 원문은 <code>data/snapshots/${esc(meta.week_start)}/raw/</code>에 저장해 두고, 같은 주를 두 번 받지 않습니다. 새 주(일요일 시작)가 완료되면 월요일 09:00 KST에 자동으로 다시 읽습니다.</p>
    <table class="about-table"><thead><tr><th scope="col">GenRank.com API 경로</th><th scope="col">쓰는 곳</th></tr></thead><tbody>${endpoints}</tbody></table>
    <p class="fine">GenRank.com 공개 페이지 주소는 카테고리 <code>/ko-kr/c/{key}</code>, 질문 <code>/ko-kr/q/{slug}</code>, 브랜드 <code>/ko-kr/e/{이름}</code> 규칙으로 만듭니다. 데이터 이용약관 3조에 따라 출처를 GenRank.com으로 밝히고 원문 페이지로 링크하며, 이 서비스가 계산한 값을 GenRank.com의 공식 결론처럼 제시하지 않습니다.</p>
  </section>
  <section aria-labelledby="about-how">
    <h2 id="about-how" class="section-title">계산 방법</h2>
    <ol class="about-list">
      <li><strong>토큰화</strong> — 질문 문장을 공백으로 나누고, 조사·어미(은·는·을·를·의·에서·으로 등)를 떼고, 뜻을 가리지 않는 말(추천·해줘·알려줘·곳·중에·어디야 등)을 뺍니다. 한 글자 토큰은 버립니다. 결과는 <code>data/derived/questions.json</code>에 남습니다.</li>
      <li><strong>질문별 1위</strong> — <code>/questions/results</code>의 질문별 결과 목록(<code>entities</code>) 첫 번째 이름을 1위로 씁니다. 순위는 GenRank.com의 4주 누적 점수 기준입니다.</li>
      <li><strong>AI 서비스별 언급</strong> — 그 주에 각 AI 서비스가 받은 응답(<code>responses[].entities</code>)에 1위 이름이 나왔는지만 셉니다. 순위(4주 누적)와 이번 주 응답의 언급 수는 다를 수 있습니다.</li>
      <li><strong>한 끗 쌍</strong> — 같은 주제의 두 질문에서 겹치는 토큰과 겹치지 않는 토큰을 가르고, 바뀐 토큰 수가 적으면서 1위가 다른 쌍을 앞에 둡니다. 대표 비교는 설정에 적은 쌍(어린이 치과 ↔ 라미네이트 치과)입니다.</li>
      <li><strong>AI 추천을 바꾸는 말</strong> — 카테고리 안에서 어떤 말이 2개 이상 질문에 나오고 모든 질문에 나오지는 않을 때, 그 말이 든 질문 A와 아닌 질문 B로 나눠 각각의 1위 종류 수, 겹친 1위, 가장 많은 1위를 셉니다. 대표 카드 기준은 A ≥ 2, B ≥ 2, 겹친 1위 없음입니다. 정렬은 겹치지 않음 → 1위 종류 합 → 표본 수 → 가나다순입니다.</li>
      <li><strong>이번 주 바뀐 질문</strong> — 같은 질문의 이전 주 스냅샷 1위와 이번 주 1위를 비교합니다. 이전 주 스냅샷이 없으면 계산하지 않습니다.</li>
    </ol>
  </section>
  <section aria-labelledby="about-limits">
    <h2 id="about-limits" class="section-title">한계</h2>
    <ul class="about-list">
      <li>수치는 <strong>인과</strong>가 아닙니다. “그 말을 붙인 질문에서 AI는 다른 이름을 1위로 불렀다”는 측정 결과만 말합니다.</li>
      <li>표본이 작습니다. 질문 수가 적은 주제에서는 한 질문이 1위를 바꿀 수 있어, 항상 표본 수를 옆에 적습니다.</li>
      <li>정적 사이트입니다. GenRank.com 전체 561개 주제·6,549개 질문 중 수록한 범위만 다루며, 임의의 브랜드나 문장을 실시간으로 조회하지 않습니다.</li>
      <li>AI가 언급한 이름은 품질이나 판매 순위가 아닙니다. GenRank.com이 특정 브랜드를 보증한다는 뜻이 아닙니다.</li>
      <li>질문에 대한 AI 서비스별 응답은 그 주에 공개된 요약(이름 목록)을 기준으로 하며, 원문 답변 전체(<code>response_text</code>)가 비어 있는 초기 스냅샷에서는 “자료 없음”으로 표시됩니다.</li>
    </ul>
  </section>
  <section aria-labelledby="about-privacy">
    <h2 id="about-privacy" class="section-title">개인정보와 키</h2>
    <p>가입·서버 저장이 없습니다. 검색과 ‘내 문장 다듬기’는 브라우저 안에서만 계산하고, ‘내 문장함’은 브라우저 localStorage에만 저장됩니다. 외부 분석 스크립트는 넣지 않았습니다. GenRank.com API 키는 CI Secret과 환경변수로만 쓰며 저장소와 화면에는 들어가지 않습니다(테스트로 검사).</p>
  </section>
  <section aria-labelledby="about-ai">
    <h2 id="about-ai" class="section-title">쓴 도구와 AI가 한 범위</h2>
    <p>코드 작성, 문구 초안, 테스트 초안, 디자인 시안 정리에 AI 도구(Claude)를 썼습니다. 요구사항 정리·구조와 색·글꼴·계산 규칙 결정·검수·배포 확인은 사람이 했고, 화면의 데이터는 GenRank.com 공개 페이지와 API 응답에서 나옵니다. 글꼴은 Hahmlet·IBM Plex Sans KR(OFL)을 저장소에 넣어 씁니다.</p>
  </section>
  <section aria-labelledby="about-fix">
    <h2 id="about-fix" class="section-title">틀린 곳을 찾으면</h2>
    <p>질문·순위·링크가 GenRank.com 원문과 다르면 <a href="${esc(scope.site.repo_url)}/issues">저장소 이슈</a>로 알려 주세요. 계산 코드는 <code>scripts/lib/stats.mjs</code>, <code>scripts/lib/tokens.mjs</code>, <code>scripts/lib/diff.mjs</code>에 있습니다.</p>
  </section>
</article>`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    name: title,
    url: canonical,
    description,
    inLanguage: 'ko'
  };
  return headAndShell(ctx, { title, description, canonical, ogImage, pageType: 'article' }, content, { jsonLd, bodyClass: 'page-about' });
}

// ============================================================================
// 404 · sitemap
// ============================================================================

function render404(ctx) {
  const { copy, basePath, meta } = ctx;
  const content = `<section class="not-found">
  <p class="kicker">404</p>
  <h1>찾으시는 페이지가 없습니다</h1>
  <p class="lead">주소가 바뀌었거나 아직 수록하지 않은 질문일 수 있습니다.</p>
  <p><a class="btn btn-ink" href="${esc(sitePath('/', basePath))}">한 끗 첫 화면으로</a> <a class="btn btn-line" href="${esc(genrankHomeUrl())}">GenRank.com에서 찾기</a></p>
  <p class="source-line">${esc(copy.source_prefix)} <a href="${esc(genrankHomeUrl())}">${esc(copy.source_name)}</a> · ${esc(meta.week_start)} 주</p>
</section>`;
  return headAndShell(ctx, {
    title: `페이지를 찾을 수 없습니다 | ${copy.site_name}`,
    description: '찾으시는 페이지가 없습니다. 한 끗 첫 화면에서 질문을 찾아보세요.',
    canonical: absoluteUrl('/404.html', ctx.baseUrl),
    ogImage: 'og/home.png',
    noindex: true
  }, content, { bodyClass: 'page-404' });
}

function renderSitemap(baseUrl, pages) {
  const urls = pages.map((p) => {
    const loc = absoluteUrl(p.path, baseUrl);
    return `  <url>\n    <loc>${esc(loc)}</loc>\n    <lastmod>${esc(p.lastmod)}</lastmod>\n    <priority>${esc(p.priority)}</priority>\n  </url>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

// ============================================================================
// 잡일
// ============================================================================

function safeFileName(value) {
  return String(value).replace(/[^A-Za-z0-9._-]/g, '_');
}

// 'og/w-잘하는.png' → 'og/w-%EC%9E%98%ED%95%98%EB%8A%94.png'
function encodeUrlPath(p) {
  return String(p).split('/').map((seg) => encodeURIComponent(seg)).join('/');
}

async function copyDir(from, to) {
  await fs.mkdir(to, { recursive: true });
  const entries = await fs.readdir(from, { withFileTypes: true });
  for (const e of entries) {
    const src = path.join(from, e.name);
    const dst = path.join(to, e.name);
    if (e.isDirectory()) {
      await copyDir(src, dst);
    } else if (e.isFile()) {
      await fs.copyFile(src, dst);
    }
  }
}

function runOg(root, dist, manifestPath) {
  const script = path.join(root, 'tools/og.py');
  const fontTitle = path.join(root, 'public/fonts/og/Hahmlet-og-bold.ttf');
  const fontBody = path.join(root, 'public/fonts/og/IBMPlex-og.ttf');
  if (!existsSync(script)) {
    console.warn('[build] tools/og.py가 없어 OG 그림 생성을 건너뜁니다.');
    return;
  }
  const res = spawnSync('python3', [script, manifestPath, path.join(dist, 'og'), fontTitle, fontBody], {
    stdio: 'inherit'
  });
  if (res.error) {
    console.warn(`[build] OG 그림을 만들지 못했습니다: ${res.error.message} (페이지는 정상 생성됨)`);
  } else if (res.status !== 0) {
    console.warn(`[build] OG 그림 생성이 0이 아닌 코드로 끝났습니다: ${res.status} (페이지는 정상 생성됨)`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const skipOg = process.argv.includes('--skip-og');
  buildSite({ skipOg }).then(({ dist, pages, ogEntries }) => {
    console.log(`[build] ${pages.length}쪽 · OG ${ogEntries.length}장 → ${dist}`);
  }).catch((err) => {
    console.error('[build] 실패:', err.stack ?? err.message);
    process.exit(1);
  });
}
