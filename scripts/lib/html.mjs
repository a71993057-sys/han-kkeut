export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeAttr(value) {
  return escapeHtml(value).replace(/\n/g, ' ');
}

// 2026-12-20 → "2026년 12월 20일"
export function formatDateKo(isoDate) {
  const [y, m, d] = String(isoDate).split('-').map(Number);
  if (!y || !m || !d) return String(isoDate ?? '');
  return `${y}년 ${m}월 ${d}일`;
}

// 2026-12-20 → "2026-12-20 주"
export function formatWeek(weekStart) {
  return `${weekStart} 주`;
}

export function pct(weight) {
  const n = Math.round(Number(weight) * 100);
  return `${n}%`;
}

// JSON-LD는 <script> 안에 들어가므로 '<'를 이스케이프해 닫는 태그 주입을 막는다.
export function jsonForScript(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}
