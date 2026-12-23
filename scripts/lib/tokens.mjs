// 질문 문장 토큰화 — 규칙 기반, 외부 사전·LLM 없음.
// 같은 입력이면 같은 출력이 나오고, 결과를 data/derived/*.json에 남겨 사람이 검수할 수 있게 한다.

// 조사·어미로 끝나면 떼어 낸다. 두 글자 이상 남을 때만 뗀다.
// (예: 가격의→가격, 브랜드는→브랜드. 치과의 '과'처럼 한 글자가 남는 경우는 그대로 둔다.)
export const SUFFIXES = [
  '에서는', '으로는', '에게는', '까지는', '부터는',
  '에서', '에게', '으로', '까지', '부터', '보다', '처럼',
  '은', '는', '을', '를', '의', '와', '과', '도', '만', '랑'
];

// 질문 문장에서 뜻을 가리지 않는 말들. 소문자로 비교한다.
export const STOPWORDS = new Set([
  '추천', '추천해', '해줘', '줘', '알려줘', '뭐가', '좋은', '좋은가', '제일', '가장',
  '어디야', '어디', '곳', '중에', '중', '어떤', '있는', '없는', '없나', '싶어', '좀',
  '정말', '진짜', '요즘', '대', '수', '것', '거', '때', '내', '저', '왜', '또', '그리고',
  '하면', '하는', '어떻게', '뭐', '무엇', '있어', '있나', '해요', '하나요', '인가요', '일까'
]);

const PUNCT_RE = /[?!.,;:'"“”‘’()\[\]{}<>~·…\/\\|\-–—]/g;

export function stripPunctuation(text) {
  return String(text ?? '').replace(PUNCT_RE, ' ').replace(/\s+/g, ' ').trim();
}

// 낱말 하나를 토큰으로. 뜻이 없으면 null.
export function tokenOf(rawWord) {
  let w = stripPunctuation(rawWord).replace(/\s+/g, '');
  if (!w) return null;
  w = w.toLowerCase();
  if (STOPWORDS.has(w)) return null;

  for (const suffix of SUFFIXES) {
    if (w.endsWith(suffix) && w.length - suffix.length >= 2) {
      const stem = w.slice(0, -suffix.length);
      // '잘하는'처럼 동사·형용사 어간(…하)에 어미가 붙은 말은 떼지 않는다(‘잘하’는 낱말이 아니다).
      if (stem.endsWith('하') && ['은', '는', '을', '를', '도', '만'].includes(suffix)) continue;
      if (!STOPWORDS.has(stem)) {
        w = stem;
        break;
      }
    }
  }
  if (STOPWORDS.has(w)) return null;

  // 한글 음절·알파벳·숫자만 남긴다.
  const cleaned = w.replace(/[^\p{L}\p{N}]/gu, '');
  if (cleaned.length < 2) return null;
  return cleaned;
}

// 질문 문장 → 뜻이 있는 토큰 배열(중복 제거, 처음 나온 순서).
export function tokenize(text) {
  const out = [];
  const seen = new Set();
  for (const raw of String(text ?? '').split(/\s+/)) {
    const token = tokenOf(raw);
    if (token && !seen.has(token)) {
      seen.add(token);
      out.push(token);
    }
  }
  return out;
}

// 문장을 낱말 조각으로 나눠 원문 표시와 토큰을 함께 들고 있는다(강조 표시용).
export function splitWords(text) {
  return String(text ?? '').split(/\s+/).filter(Boolean).map((raw) => ({
    raw,
    token: tokenOf(raw)
  }));
}

// 브랜드 이름 비교용 정규화: 공백·괄호 주석·대소문자 차이를 없앤다.
export function normalizeName(name) {
  return String(name ?? '')
    .replace(/\([^)]*\)/g, '')
    .replace(/[\s·・.,'"“”‘’\-–—]/g, '')
    .toLowerCase();
}

export function namesMatch(a, b) {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  // 짧은 쪽이 4자 이상이고 긴 쪽에 그대로 들어 있으면 같은 이름으로 본다(예: 루시드치과 ↔ 루시드치과의원).
  const [short, long] = na.length <= nb.length ? [na, nb] : [nb, na];
  return short.length >= 4 && long.includes(short);
}
