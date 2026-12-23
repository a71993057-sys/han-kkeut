import { tokenize, splitWords } from './tokens.mjs';

// 두 질문 문장을 토큰(뜻이 있는 낱말) 기준으로 맞대어, 서로 다른 말을 찾는다.
// LCS(가장 긴 공통 부분열)가 아니라 집합 비교를 쓴다: 질문 문장은 짧고 어순이 비슷해
// 집합 비교만으로도 "어린이 ↔ 라미네이트"처럼 사람이 읽을 수 있는 결과가 나온다.
export function diffQuestions(textA, textB) {
  const tokensA = tokenize(textA);
  const tokensB = tokenize(textB);
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);

  const onlyA = tokensA.filter((t) => !setB.has(t));
  const onlyB = tokensB.filter((t) => !setA.has(t));
  const common = tokensA.filter((t) => setB.has(t));

  return {
    tokensA,
    tokensB,
    onlyA,
    onlyB,
    common,
    changedCount: onlyA.length + onlyB.length,
    headlineA: onlyA[0] ?? null,
    headlineB: onlyB[0] ?? null
  };
}

// 원문 낱말 순서를 지키면서 바뀐 말만 <mark class="correction">로 감싼 HTML 조각을 만든다.
// escape 함수는 주입받는다(html.mjs와 순환 참조하지 않기 위해).
export function highlightChanged(text, changedTokens, escapeHtml) {
  const changed = new Set(changedTokens);
  return splitWords(text)
    .map(({ raw, token }) => {
      if (token && changed.has(token)) {
        return `<mark class="correction">${escapeHtml(raw)}<span class="caret" aria-hidden="true"></span></mark>`;
      }
      return escapeHtml(raw);
    })
    .join(' ');
}
