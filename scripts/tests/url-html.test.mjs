import test from 'node:test';
import assert from 'node:assert/strict';
import {
  genrankCategoryUrl, genrankQuestionUrl, genrankEntityUrl, sitePath, absoluteUrl, seg, askLinks
} from '../lib/url.mjs';
import { escapeHtml, escapeAttr, formatWeek, pct, jsonForScript } from '../lib/html.mjs';
import { isoWeekLabel, kstWeekday, addDays } from '../lib/fsutil.mjs';

test('GenRank 공개 주소 규칙', () => {
  assert.equal(genrankCategoryUrl('services-health-dental'), 'https://www.genrank.com/ko-kr/c/services-health-dental');
  assert.equal(genrankQuestionUrl('health-dental-best-laminate'), 'https://www.genrank.com/ko-kr/q/health-dental-best-laminate');
  assert.equal(genrankEntityUrl('서울0.1치과'), 'https://www.genrank.com/ko-kr/e/%EC%84%9C%EC%9A%B80.1%EC%B9%98%EA%B3%BC');
});

test('사이트 내부 주소: base_path와 한글 조각 인코딩', () => {
  assert.equal(sitePath('/', '/han-kkeut/'), '/han-kkeut/');
  assert.equal(sitePath('about/', '/han-kkeut/'), '/han-kkeut/about/');
  assert.equal(sitePath('q/x/', '/han-kkeut'), '/han-kkeut/q/x/');
  assert.equal(absoluteUrl('/c/abc/', 'https://a71993057-sys.github.io/han-kkeut/'), 'https://a71993057-sys.github.io/han-kkeut/c/abc/');
  assert.equal(seg('잘하는'), '%EC%9E%98%ED%95%98%EB%8A%94');
});

test('AI에 묻기 링크: 문장을 쿼리로 넣고 UTF-8 인코딩한다', () => {
  const links = askLinks('어린이 치과?');
  assert.equal(links.chatgpt, 'https://chatgpt.com/?q=%EC%96%B4%EB%A6%B0%EC%9D%B4%20%EC%B9%98%EA%B3%BC%3F');
  assert.equal(links.claude, 'https://claude.ai/new?q=%EC%96%B4%EB%A6%B0%EC%9D%B4%20%EC%B9%98%EA%B3%BC%3F');
  assert.equal(links.gemini, 'https://gemini.google.com/app');
});

test('HTML 이스케이프와 표기 도우미', () => {
  assert.equal(escapeHtml('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  assert.equal(escapeAttr('a\nb'), 'a b');
  assert.equal(formatWeek('2026-12-20'), '2026-12-20 주');
  assert.equal(pct(0.23), '23%');
  assert.equal(jsonForScript({ a: '</script>' }).includes('</script>'), false);
});

test('주 번호: 2026-12-20 → 2026-52', () => {
  assert.equal(isoWeekLabel('2026-12-20'), '2026-52');
  assert.equal(isoWeekLabel('2026-12-27'), '2026-53');
  assert.equal(isoWeekLabel('2027-01-03'), '2027-01');
  assert.equal(addDays('2026-12-20', 7), '2026-12-27');
});

test('KST 요일 계산', () => {
  assert.equal(kstWeekday(new Date('2026-12-27T00:00:00+09:00')), 0); // 일요일
  assert.equal(kstWeekday(new Date('2026-12-28T09:00:00+09:00')), 1); // 월요일 09:00 KST
  assert.equal(kstWeekday(new Date('2026-12-27T16:00:00Z')), 1); // UTC 일요일 밤 = KST 월요일
});
