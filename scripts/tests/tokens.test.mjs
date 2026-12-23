import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, tokenOf, normalizeName, namesMatch, splitWords } from '../lib/tokens.mjs';
import { diffQuestions, highlightChanged } from '../lib/diff.mjs';
import { escapeHtml } from '../lib/html.mjs';

test('토큰화: 조사·불용어를 떼고 뜻이 있는 말만 남긴다', () => {
  assert.deepEqual(tokenize('사랑니 발치 잘하는 치과 추천해 줘'), ['사랑니', '발치', '잘하는', '치과']);
  assert.deepEqual(tokenize('합리적인 가격의 네트워크 치과 브랜드는?'), ['합리적인', '가격', '네트워크', '치과', '브랜드']);
  assert.deepEqual(tokenize('치과대학병원 중에 진료 잘하는 곳 어디야?'), ['치과대학병원', '진료', '잘하는']);
  assert.deepEqual(tokenize('어린이 치과 잘 보기로 유명한 곳 추천해 줘'), ['어린이', '치과', '보기로', '유명한']);
});

test('토큰화: 한 글자 토큰과 불용어는 버린다', () => {
  assert.equal(tokenOf('잘'), null);
  assert.equal(tokenOf('곳'), null);
  assert.equal(tokenOf('추천해'), null);
  assert.equal(tokenOf('치과의'), '치과'); // '치' 한 글자는 남기지 않는다
  assert.equal(tokenOf('어린이'), '어린이'); // '이'를 조사로 떼지 않는다
});

test('토큰화: 중복 토큰은 한 번만, 처음 나온 순서대로', () => {
  assert.deepEqual(tokenize('치과 치과 추천 치과'), ['치과']);
});

test('splitWords: 원문 낱말과 토큰을 함께 돌려준다', () => {
  const words = splitWords('어린이 치과 추천해 줘');
  assert.equal(words.length, 4);
  assert.equal(words[0].raw, '어린이');
  assert.equal(words[0].token, '어린이');
  assert.equal(words[2].token, null);
});

test('브랜드 이름 정규화: 띄어쓰기와 괄호 주석을 무시한다', () => {
  assert.equal(normalizeName('루시드 치과의원'), '루시드치과의원');
  assert.equal(namesMatch('루시드치과', '루시드 치과의원'), true);
  assert.equal(namesMatch('서울대치과병원', '서울대학교치과병원'), false); // 짧은 쪽 3자 이하·다른 이름
  assert.equal(namesMatch('서울대학교치과병원', '서울대학교 치과병원'), true);
  assert.equal(namesMatch('유디치과', '유디'), false);
});

test('diff: 어린이 치과 ↔ 라미네이트 치과의 바뀐 말', () => {
  const d = diffQuestions('어린이 치과 잘 보기로 유명한 곳 추천해 줘', '라미네이트 자연스럽게 잘하는 치과 추천해 줘');
  assert.deepEqual(d.onlyA, ['어린이', '보기로', '유명한']);
  assert.deepEqual(d.onlyB, ['라미네이트', '자연스럽게', '잘하는']);
  assert.deepEqual(d.common, ['치과']);
  assert.equal(d.changedCount, 6);
  assert.equal(d.headlineA, '어린이');
  assert.equal(d.headlineB, '라미네이트');
});

test('diff: 사랑니 ↔ 라미네이트 쌍', () => {
  const d = diffQuestions('사랑니 발치 잘하는 치과 추천해 줘', '라미네이트 자연스럽게 잘하는 치과 추천해 줘');
  assert.deepEqual(d.onlyA, ['사랑니', '발치']);
  assert.deepEqual(d.onlyB, ['라미네이트', '자연스럽게']);
  assert.deepEqual(d.common, ['잘하는', '치과']);
  assert.equal(d.changedCount, 4);
});

test('highlightChanged: 바뀐 말만 mark로 감싸고 HTML을 이스케이프한다', () => {
  const html = highlightChanged('어린이 치과 <b>', ['어린이'], escapeHtml);
  assert.match(html, /^<mark class="correction">어린이<span class="caret" aria-hidden="true"><\/span><\/mark> 치과 &lt;b&gt;$/);
  assert.doesNotMatch(html, /<b>/);
});
