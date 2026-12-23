import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { promises as fs } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { derive } from '../derive.mjs';
import { buildSite } from '../build.mjs';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
let outDir;
let derived;
let buildResult;

const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{1F1E6}-\u{1F1FF}]/u;

async function walk(dir, out = []) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p, out);
    else out.push(p);
  }
  return out;
}

before(async () => {
  derived = await derive({ repoRoot: REPO_ROOT });
  outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hankkeut-dist-'));
  buildResult = await buildSite({ repoRoot: REPO_ROOT, outDir, skipOg: true });
});

test('파생 데이터: 치과 질문 5개 · 1위 5가지 (실측 예시)', () => {
  assert.equal(derived.questions.length, 5);
  assert.equal(derived.categories[0].key, 'services-health-dental');
  assert.equal(derived.categories[0].winner_count, 5);
  const winners = derived.questions.map((q) => q.winner);
  assert.deepEqual(winners, ['서울0.1치과', '서울대학교치과병원', '잘해주는치과', '루시드 치과의원', '유디치과']);
  assert.equal(derived.meta.week_start, '2026-12-20');
  assert.equal(derived.meta.week_label, '2026-52');
  assert.equal(derived.meta.is_sample, true);
  const featured = derived.pairs.find((p) => p.featured);
  assert.ok(featured, '대표 비교 쌍이 있어야 한다');
  assert.equal(featured.headlineA, '어린이');
  assert.equal(featured.headlineB, '라미네이트');
  const word = derived.words.find((w) => w.word === '잘하는');
  assert.ok(word);
  assert.equal(word.nA, 3);
  assert.equal(word.nB, 2);
  assert.equal(word.distinctA, 3);
  assert.equal(word.distinctB, 2);
  assert.equal(word.disjoint, true);
  // AI 서비스별 언급(이번 주 응답 기준) — 서울대는 4/6, 유디는 6/6
  const general = derived.questions.find((q) => q.slug === 'health-dental-best-general');
  assert.equal(general.mentioned_count, 4);
  const affordable = derived.questions.find((q) => q.slug === 'dental-network-brands-affordable');
  assert.equal(affordable.mentioned_count, 6);
});

test('페이지마다 h1 1개·고유 title·description·og:image·canonical·측정 주·출처', async () => {
  const files = (await walk(outDir)).filter((f) => f.endsWith('.html'));
  assert.ok(files.length >= 10, `HTML ${files.length}쪽`);
  const titles = new Set();
  for (const f of files) {
    const html = await fs.readFile(f, 'utf8');
    const h1s = html.match(/<h1[\s>]/g) ?? [];
    assert.equal(h1s.length, 1, `${path.basename(path.dirname(f))}: h1 ${h1s.length}개`);
    const title = html.match(/<title>([^<]+)<\/title>/);
    assert.ok(title && title[1].trim().length > 3, `${f}: title`);
    assert.equal(titles.has(title[1]), false, `title 중복: ${title[1]}`);
    titles.add(title[1]);
    assert.match(html, /<meta name="description" content="[^"]{20,}">/, `${f}: description`);
    assert.match(html, /<link rel="canonical" href="https:\/\/a71993057-sys\.github\.io\/han-kkeut\/[^"]*">/, `${f}: canonical`);
    assert.match(html, /<meta property="og:image" content="https:\/\/a71993057-sys\.github\.io\/han-kkeut\/og\/[^"]+\.png">/, `${f}: og:image`);
    assert.match(html, /<meta property="og:title" content="[^"]+">/, `${f}: og:title`);
    assert.match(html, /<meta property="og:description" content="[^"]+">/, `${f}: og:description`);
    assert.match(html, /<meta name="twitter:card" content="summary_large_image">/, `${f}: twitter card`);
    assert.ok(html.includes('2026-12-20'), `${f}: 측정 주 표시`);
    assert.ok(html.includes('출처:'), `${f}: 출처 표시`);
    assert.ok(html.includes('GenRank.com'), `${f}: GenRank.com 표시`);
    // 모든 페이지에 GenRank.com 링크가 있어야 한다
    assert.match(html, /<a href="https:\/\/www\.genrank\.com\/[^"]*">GenRank\.com/, `${f}: GenRank 링크`);
    // 404는 noindex, 나머지는 noindex 없음
    if (f.endsWith('404.html')) assert.match(html, /<meta name="robots" content="noindex">/);
    else assert.doesNotMatch(html, /noindex/);
  }
});

test('질문·카테고리 페이지: GenRank 원문 링크 형식과 데이터 블록 옆 출처', async () => {
  const qFiles = (await walk(outDir)).filter((f) => f.includes(`${path.sep}q${path.sep}`));
  assert.equal(qFiles.length, 5);
  for (const f of qFiles) {
    const html = await fs.readFile(f, 'utf8');
    assert.match(html, /href="https:\/\/www\.genrank\.com\/ko-kr\/q\/[a-z0-9-]+"/, `${f}: 질문 원문 링크`);
    assert.match(html, /href="https:\/\/www\.genrank\.com\/ko-kr\/e\/[^"]+"/, `${f}: 브랜드 링크`);
    assert.match(html, /이 문장 복사/, `${f}: 복사 버튼`);
    assert.match(html, /chatgpt\.com\/\?q=/, `${f}: ChatGPT 링크`);
    assert.match(html, /claude\.ai\/new\?q=/, `${f}: Claude 링크`);
    assert.match(html, /data-save-question=/, `${f}: 문장함 저장 버튼`);
    assert.match(html, /class="source-line"[^>]*>출처: <a href="https:\/\/www\.genrank\.com\/ko-kr\/q\//, `${f}: 질문 옆 출처`);
  }
  const cFile = path.join(outDir, 'c/services-health-dental/index.html');
  const cHtml = await fs.readFile(cFile, 'utf8');
  assert.match(cHtml, /href="https:\/\/www\.genrank\.com\/ko-kr\/c\/services-health-dental"/);
  assert.ok(cHtml.includes('질문 5개'), '카테고리 요약');
  assert.ok(cHtml.includes('1위가 5가지'), '카테고리 요약 1위');
  assert.match(cHtml, /data-pair-picker/, '견주기 선택 상자');
  assert.equal((cHtml.match(/class="compare"/g) ?? []).length, 10, '질문 쌍 10개');
  // 견주기 블록에도 데이터 옆 출처
  assert.match(cHtml, /class="source-line">출처: <a href="https:\/\/www\.genrank\.com\/ko-kr\/q\//);
});

test('홈: 대표 비교가 교정 표시와 함께 바로 보이고 검색·내 문장·문장함이 있다', async () => {
  const html = await fs.readFile(path.join(outDir, 'index.html'), 'utf8');
  assert.match(html, /<h1><span class="h1-name">한 끗<\/span><span class="h1-tagline">/);
  assert.match(html, /data-search-form/);
  assert.match(html, /data-my-sentence-input/);
  assert.match(html, /data-saved-list/);
  assert.match(html, /<mark class="correction">어린이<span class="caret"/);
  assert.match(html, /<mark class="correction">라미네이트<span class="caret"/);
  assert.ok(html.includes('잘해주는치과'));
  assert.ok(html.includes('루시드 치과의원'));
  assert.ok(html.includes('표본 수와 함께'));
  assert.doesNotMatch(html, /AI 기반|한눈에|인사이트|스마트한/, '빈말 문구 금지');
});

test('디자인 검사: 그라데이션·유리 효과·이모지·색 띠 카드 없음, 색은 넷만', async () => {
  const css = await fs.readFile(path.join(outDir, 'style.css'), 'utf8');
  assert.doesNotMatch(css, /gradient/i);
  assert.doesNotMatch(css, /backdrop-filter/i);
  assert.doesNotMatch(css, /filter:\s*blur/i);
  assert.doesNotMatch(css, /box-shadow/i, '유리 상자·빛나는 상자 금지');
  assert.doesNotMatch(css, /border-left:\s*[^;]*var\(--vermilion\)/);
  assert.match(css, /\.btn\s*\{[^}]*min-height:\s*44px/);
  assert.match(css, /\.site-head nav a\s*\{[^}]*min-height:\s*44px/);

  // CSS에 쓰인 색을 모아 넷(종이·먹·주홍·회색)과 그 rgba 파생만 허용
  const hexes = new Set((css.match(/#[0-9A-Fa-f]{6}\b/g) ?? []).map((x) => x.toUpperCase()));
  for (const allowed of ['#F7F4EC', '#1A1A1A', '#D2452B', '#6B655C']) {
    assert.ok(hexes.has(allowed), `팔레트 ${allowed}`);
  }
  // data URI 안의 SVG 색(#D2452B)도 팔레트 안
  const outsidePalette = [...hexes].filter((h) => !['#F7F4EC', '#1A1A1A', '#D2452B', '#6B655C'].includes(h));
  assert.deepEqual(outsidePalette, [], `팔레트 밖의 색: ${outsidePalette.join(', ')}`);

  // HTML·CSS에 이모지 없음
  const all = (await walk(outDir)).filter((f) => f.endsWith('.html') || f.endsWith('.css') || f.endsWith('.js'));
  for (const f of all) {
    const txt = await fs.readFile(f, 'utf8');
    assert.equal(EMOJI_RE.test(txt), false, `이모지 발견: ${f}`);
  }
});

test('대비 계산: 본문 글자 4.5:1 이상, 주홍은 글자 아닌 표시로 3:1 이상', () => {
  function lum(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast(a, b) {
    const [hi, lo] = lum(a) > lum(b) ? [lum(a), lum(b)] : [lum(b), lum(a)];
    return (hi + 0.05) / (lo + 0.05);
  }
  const PAPER = '#F7F4EC', INK = '#1A1A1A', VERMILION = '#D2452B', GRAY = '#6B655C';
  assert.ok(contrast(INK, PAPER) >= 4.5, `먹/종이 ${contrast(INK, PAPER).toFixed(2)}`);
  assert.ok(contrast(GRAY, PAPER) >= 4.5, `회색/종이 ${contrast(GRAY, PAPER).toFixed(2)}`);
  assert.ok(contrast(PAPER, INK) >= 4.5, `종이/먹(버튼) ${contrast(PAPER, INK).toFixed(2)}`);
  assert.ok(contrast(VERMILION, PAPER) >= 3, `주홍/종이 ${contrast(VERMILION, PAPER).toFixed(2)}`);
});

test('외부 링크는 허용 목록(GenRank.com·ChatGPT·Claude·Gemini·저장소)만', async () => {
  const allowed = new Set([
    'www.genrank.com', 'genrank.com', 'chatgpt.com', 'claude.ai', 'gemini.google.com',
    'github.com', 'a71993057-sys.github.io'
  ]);
  const files = (await walk(outDir)).filter((f) => f.endsWith('.html'));
  for (const f of files) {
    const html = await fs.readFile(f, 'utf8');
    const hrefs = html.match(/href="https?:\/\/[^"]+"/g) ?? [];
    for (const h of hrefs) {
      const url = h.slice(6, -1);
      const host = new URL(url).hostname;
      assert.ok(allowed.has(host), `${f}: 허용되지 않은 외부 링크 ${url}`);
    }
  }
});

test('비밀 문자열이 저장소·dist에 없다 (grk 접두 패턴·하드코딩 키)', async () => {
  const secretPrefix = 'grk' + '_';
  const repoFiles = (await walk(REPO_ROOT)).filter((f) => {
    const rel = path.relative(REPO_ROOT, f);
    return !rel.startsWith('.git/') && !rel.startsWith('dist/') && !rel.startsWith('node_modules/') && !rel.startsWith('.cache/');
  });
  for (const f of [...repoFiles, ...(await walk(outDir))]) {
    if (f.endsWith('.png') || f.endsWith('.woff2') || f.endsWith('.ttf')) continue;
    const txt = await fs.readFile(f, 'utf8').catch(() => '');
    assert.equal(txt.includes(secretPrefix), false, `키 접두 패턴 발견: ${f}`);
    assert.doesNotMatch(txt, /GENRANK_API_KEY\s*=\s*['"][A-Za-z0-9_-]{8,}['"]/, `키 하드코딩: ${f}`);
  }
});

test('sitemap·robots·404·색인 파일', async () => {
  const sitemap = await fs.readFile(path.join(outDir, 'sitemap.xml'), 'utf8');
  assert.ok(sitemap.includes('https://a71993057-sys.github.io/han-kkeut/'));
  for (const p of buildResult.pages) {
    assert.ok(sitemap.includes(`<loc>https://a71993057-sys.github.io/han-kkeut${p.path}</loc>`), `sitemap에 ${p.path}`);
  }
  const robots = await fs.readFile(path.join(outDir, 'robots.txt'), 'utf8');
  assert.match(robots, /User-agent: \*/);
  assert.match(robots, /Allow: \//);
  assert.doesNotMatch(robots, /Disallow:\s*\//);
  assert.ok(robots.includes('Sitemap: https://a71993057-sys.github.io/han-kkeut/sitemap.xml'));
  assert.ok((await fs.stat(path.join(outDir, '404.html'))).isFile());
  const index = JSON.parse(await fs.readFile(path.join(outDir, 'data/derived/index.json'), 'utf8'));
  assert.equal(index.questions.length, 5);
  assert.equal(index.base_path, '/han-kkeut/');
  // OG 매니페스트의 모든 파일이 og:image로 참조된다
  const manifest = JSON.parse(await fs.readFile(path.join(outDir, 'og/manifest.json'), 'utf8'));
  assert.ok(manifest.length >= 10);
  const htmlAll = await Promise.all((await walk(outDir)).filter((f) => f.endsWith('.html')).map((f) => fs.readFile(f, 'utf8')));
  for (const entry of manifest) {
    const basename = path.basename(entry.file);
    const encoded = encodeURIComponent(basename);
    assert.ok(htmlAll.some((h) => h.includes(`/han-kkeut/og/${encoded}`) || h.includes(`/han-kkeut/og/${basename}`)), `og:image 참조 없음: ${entry.file}`);
  }
});

test('단어 페이지: 표본 수를 함께 적고 공식 순위 아님을 밝힌다', async () => {
  const f = path.join(outDir, 'w', '잘하는', 'index.html');
  const html = await fs.readFile(f, 'utf8');
  assert.ok(html.includes('잘하는'));
  assert.ok(html.includes('들어간 질문 <strong>3개</strong>'));
  assert.ok(html.includes('들어가지 않은 질문 <strong>2개</strong>'));
  assert.ok(html.includes('겹친 1위 없음'));
  assert.ok(html.includes('공식 순위가 아닙니다'));
  assert.match(html, /출처: <a href="https:\/\/www\.genrank\.com\/ko-kr\/c\/services-health-dental">/);
});

test('소개 페이지: 계산 방법·한계·AI 도구·API 경로', async () => {
  const html = await fs.readFile(path.join(outDir, 'about/index.html'), 'utf8');
  for (const needle of ['토큰화', '한 끗 쌍', 'AI 추천을 바꾸는 말', '한계', '인과', 'localStorage', 'Claude', 'GET /questions/results', '출처']) {
    assert.ok(html.includes(needle), `소개 페이지에 ${needle}`);
  }
});
