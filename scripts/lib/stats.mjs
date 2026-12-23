import { diffQuestions } from './diff.mjs';

// 카테고리 안의 질문 목록(questions: [{slug,text,tokens,winner}])에서
// "그 말이 들어간 질문 / 아닌 질문"의 1위 분포를 계산한다.
export function computeWordStats(questions, options = {}) {
  const minLen = options.minLen ?? 2;
  const minQuestions = options.minQuestions ?? 2;
  const total = questions.length;

  const byToken = new Map();
  for (const q of questions) {
    for (const token of q.tokens ?? []) {
      if (token.length < minLen) continue;
      if (!byToken.has(token)) byToken.set(token, []);
      byToken.get(token).push(q);
    }
  }

  const stats = [];
  for (const [word, withWord] of byToken.entries()) {
    if (withWord.length < minQuestions) continue;
    if (withWord.length >= total) continue; // 모든 질문에 있으면 견줄 '아닌 질문'이 없다.

    const withSlugs = new Set(withWord.map((q) => q.slug));
    const withoutWord = questions.filter((q) => !withSlugs.has(q.slug));
    if (withoutWord.length === 0) continue;

    const winnersA = uniqueInOrder(withWord.map((q) => q.winner));
    const winnersB = uniqueInOrder(withoutWord.map((q) => q.winner));
    const setB = new Set(winnersB);
    const overlap = winnersA.filter((w) => setB.has(w));

    stats.push({
      word,
      nA: withWord.length,
      nB: withoutWord.length,
      n: withWord.length + withoutWord.length,
      questionsA: withWord.map((q) => q.slug),
      questionsB: withoutWord.map((q) => q.slug),
      winnersA,
      winnersB,
      distinctA: winnersA.length,
      distinctB: winnersB.length,
      overlap,
      disjoint: overlap.length === 0,
      topA: mostFrequent(withWord.map((q) => q.winner)),
      topB: mostFrequent(withoutWord.map((q) => q.winner))
    });
  }

  // 대표 카드 기준: 양쪽 표본 2개 이상이고 1위 집합이 겹치지 않는 말.
  // 정렬: 겹치지 않음 → 양쪽 1위 종류가 많은 순 → 표본이 많은 순 → 가나다순.
  stats.sort((a, b) => {
    if (a.disjoint !== b.disjoint) return a.disjoint ? -1 : 1;
    if (a.distinctA + a.distinctB !== b.distinctA + b.distinctB) {
      return (b.distinctA + b.distinctB) - (a.distinctA + a.distinctB);
    }
    if (a.n !== b.n) return b.n - a.n;
    return a.word.localeCompare(b.word, 'ko');
  });

  for (const s of stats) {
    s.representative = s.nA >= 2 && s.nB >= 2 && s.disjoint;
  }
  return stats;
}

// 같은 카테고리 안의 모든 질문 쌍을 견주어 "한 끗 쌍"을 만든다.
// 바뀐 토큰이 적고 1위가 다른 쌍을 앞에 둔다.
export function buildPairs(questions, options = {}) {
  const minChanged = options.minChanged ?? 1;
  const maxChanged = options.maxChanged ?? 8;
  const pairs = [];

  for (let i = 0; i < questions.length; i += 1) {
    for (let j = i + 1; j < questions.length; j += 1) {
      const a = questions[i];
      const b = questions[j];
      const diff = diffQuestions(a.text, b.text);
      if (diff.changedCount < minChanged || diff.changedCount > maxChanged) continue;
      pairs.push({
        a: a.slug,
        b: b.slug,
        category_key: a.category_key ?? b.category_key ?? null,
        changedA: diff.onlyA,
        changedB: diff.onlyB,
        common: diff.common,
        changedCount: diff.changedCount,
        headlineA: diff.headlineA,
        headlineB: diff.headlineB,
        winnerA: a.winner,
        winnerB: b.winner,
        sameWinner: a.winner === b.winner
      });
    }
  }

  pairs.sort((p, q) => {
    if (p.sameWinner !== q.sameWinner) return p.sameWinner ? 1 : -1;
    if (p.changedCount !== q.changedCount) return p.changedCount - q.changedCount;
    const kp = `${p.a}|${p.b}`;
    const kq = `${q.a}|${q.b}`;
    return kp.localeCompare(kq);
  });

  return pairs;
}

function uniqueInOrder(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (!item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function mostFrequent(list) {
  const counts = new Map();
  for (const item of list) {
    if (!item) continue;
    counts.set(item, (counts.get(item) ?? 0) + 1);
  }
  let best = null;
  let bestCount = 0;
  for (const [item, count] of counts.entries()) {
    if (count > bestCount) {
      best = item;
      bestCount = count;
    }
  }
  return best;
}
