// GenRank.com 공개 페이지 주소 규칙(요강 §8)과 사이트 내부 주소를 한 곳에서 만든다.

export const GENRANK_BASE = 'https://www.genrank.com';

export function genrankCategoryUrl(key) {
  return `${GENRANK_BASE}/ko-kr/c/${encodeURIComponent(key)}`;
}

export function genrankQuestionUrl(slug) {
  return `${GENRANK_BASE}/ko-kr/q/${encodeURIComponent(slug)}`;
}

// 엔티티(브랜드) 공개 페이지: 이름을 URL 인코딩한 주소.
export function genrankEntityUrl(name) {
  return `${GENRANK_BASE}/ko-kr/e/${encodeURIComponent(name)}`;
}

export function genrankHomeUrl() {
  return `${GENRANK_BASE}/ko-kr`;
}

// 사이트 내부 경로를 base_path와 합친다. 예: ('/q/x/', '/han-kkeut/') → '/han-kkeut/q/x/'
export function sitePath(pathname, basePath = '/') {
  const base = basePath.endsWith('/') ? basePath : `${basePath}/`;
  const rest = String(pathname ?? '/').replace(/^\/+/, '');
  return `${base}${rest}`;
}

export function absoluteUrl(pathname, baseUrl = '/') {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const rest = String(pathname ?? '/').replace(/^\/+/, '');
  return `${base}${rest}`;
}

// 질문 slug·단어처럼 한글이 들어가는 경로 조각
export function seg(value) {
  return encodeURIComponent(String(value));
}

// AI 서비스에 질문 문장을 들고 가는 링크
export function askLinks(text) {
  const q = encodeURIComponent(text);
  return {
    chatgpt: `https://chatgpt.com/?q=${q}`,
    claude: `https://claude.ai/new?q=${q}`,
    // Gemini는 주소로 질문을 넘길 수 없어 페이지를 열고 문장은 클립보드로 복사한다.
    gemini: 'https://gemini.google.com/app'
  };
}
