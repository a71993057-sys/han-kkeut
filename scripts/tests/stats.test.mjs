import test from 'node:test';
import assert from 'node:assert/strict';
import { computeWordStats, buildPairs } from '../lib/stats.mjs';
import { tokenize } from '../lib/tokens.mjs';

function makeQuestions(list) {
  return list.map(([slug, text, winner]) => ({
    slug, text, winner, tokens: tokenize(text), category_key: 'test-cat'
  }));
}

test('단어 통계: 손으로 계산한 작은 픽스처', () => {
  const qs = makeQuestions([
    ['q1', '사랑니 발치 잘하는 치과 추천해 줘', '서울0.1치과'],
    ['q2', '진료 잘하는 치과대학병원', '서울대학교치과병원'],
    ['q3', '어린이 치과 보기로 유명한', '잘해주는치과'],
    ['q4', '합리적인 네트워크 치과 브랜드', '유디치과']
  ]);
  const stats = computeWordStats(qs, { minLen: 2, minQuestions: 2 });
  const 잘하는 = stats.find((s) => s.word === '잘하는');
  assert.ok(잘하는, '잘하는 통계가 있어야 한다');
  assert.equal(잘하는.nA, 2);
  assert.equal(잘하는.nB, 2);
  assert.deepEqual(잘하는.winnersA, ['서울0.1치과', '서울대학교치과병원']);
  assert.deepEqual(잘하는.winnersB, ['잘해주는치과', '유디치과']);
  assert.equal(잘하는.distinctA, 2);
  assert.equal(잘하는.distinctB, 2);
  assert.equal(잘하는.overlap.length, 0);
  assert.equal(잘하는.disjoint, true);
  assert.equal(잘하는.representative, true);

  // '치과'는 q2의 '치과대학병원'에는 토큰으로 들어 있지 않아 3개 질문에만 나온다
  const 치과 = stats.find((s) => s.word === '치과');
  assert.ok(치과);
  assert.equal(치과.nA, 3);
  assert.equal(치과.nB, 1);
  assert.equal(치과.representative, false); // B 표본이 1개라 대표는 아니다
  // 한 질문에만 나오는 말은 빠진다
  assert.equal(stats.find((s) => s.word === '사랑니'), undefined);
});

test('단어 통계: 겹친 1위가 있으면 disjoint가 아니고 대표가 아니다', () => {
  const qs = makeQuestions([
    ['a', '어린이 치과 추천해 줘', '같은치과'],
    ['b', '어린이 실비 치과', '같은치과'],
    ['c', '라미네이트 치과', '다른치과'],
    ['d', '임플란트 치과', ' third치과']
  ]);
  const stats = computeWordStats(qs, { minLen: 2, minQuestions: 2 });
  const 어린이 = stats.find((s) => s.word === '어린이');
  assert.deepEqual(어린이.winnersA, ['같은치과']);
  assert.equal(어린이.distinctA, 1);
  assert.equal(어린이.overlap.length, 0);
  // B 쪽에 같은치과가 없으면 disjoint=true지만, A 표본이 2·B 표본 2이면 대표 가능
  assert.equal(어린이.disjoint, true);
  assert.equal(어린이.representative, true);

  const qs2 = makeQuestions([
    ['a', '어린이 치과 추천', '같은치과'],
    ['b', '어린이 실비 치과', '같은치과'],
    ['c', '라미네이트 치과', '같은치과'],
    ['d', '임플란트 치과', '다른치과']
  ]);
  const s2 = computeWordStats(qs2, { minLen: 2, minQuestions: 2 }).find((s) => s.word === '어린이');
  assert.equal(s2.disjoint, false);
  assert.equal(s2.representative, false);
  assert.deepEqual(s2.overlap, ['같은치과']);
});

test('한 끗 쌍: 바뀐 토큰이 적고 1위가 다른 쌍을 앞에 둔다', () => {
  const qs = makeQuestions([
    ['q1', '사랑니 발치 잘하는 치과 추천해 줘', '서울0.1치과'],
    ['q2', '치과대학병원 중에 진료 잘하는 곳 어디야?', '서울대학교치과병원'],
    ['q3', '어린이 치과 잘 보기로 유명한 곳 추천해 줘', '잘해주는치과'],
    ['q4', '라미네이트 자연스럽게 잘하는 치과 추천해 줘', '루시드 치과의원']
  ]);
  const pairs = buildPairs(qs, { minChanged: 1, maxChanged: 8 });
  assert.equal(pairs.length, 6);
  const top = pairs[0];
  assert.equal(top.a, 'q1');
  assert.equal(top.b, 'q4');
  assert.equal(top.changedCount, 4);
  assert.equal(top.sameWinner, false);
  assert.equal(top.headlineA, '사랑니');
  assert.equal(top.headlineB, '라미네이트');
  // 같은 1위인 쌍은 뒤로
  const same = buildPairs(makeQuestions([
    ['a', '사랑니 발치 잘하는 치과', '같은치과'],
    ['b', '라미네이트 잘하는 치과', '같은치과'],
    ['c', '어린이 치과', '다른치과']
  ]), {});
  assert.equal(same[same.length - 1].sameWinner, true);
});

test('한 끗 쌍: maxChanged를 넘는 쌍은 버린다', () => {
  const qs = makeQuestions([
    ['a', '사랑니 발치 잘하는 치과 추천해 줘', 'A'],
    ['b', '합리적인 가격의 네트워크 치과 브랜드는?', 'B']
  ]);
  const pairs = buildPairs(qs, { minChanged: 1, maxChanged: 5 });
  assert.equal(pairs.length, 0);
});
