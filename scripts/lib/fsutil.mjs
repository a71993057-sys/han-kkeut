import { promises as fs } from 'node:fs';
import path from 'node:path';

export async function readJson(filePath) {
  const text = await fs.readFile(filePath, 'utf8');
  return JSON.parse(text);
}

export async function writeJson(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export async function writeText(filePath, text) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, text, 'utf8');
}

export async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function listSnapshots(snapshotsRoot) {
  let entries;
  try {
    entries = await fs.readdir(snapshotsRoot, { withFileTypes: true });
  } catch {
    return [];
  }
  const dirs = entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();
  const out = [];
  for (const name of dirs) {
    const dir = path.join(snapshotsRoot, name);
    let manifest = null;
    try {
      manifest = await readJson(path.join(dir, 'snapshot.json'));
    } catch {
      manifest = null;
    }
    out.push({ name, dir, manifest });
  }
  return out;
}

// 주 시작일(일요일, YYYY-MM-DD) 문자열을 비교 가능한 날짜로.
export function parseDate(isoDate) {
  const [y, m, d] = String(isoDate).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(isoDate, days) {
  const dt = parseDate(isoDate);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

// GenRank.com 주 라벨: 주는 일요일 시작이고, 주의 목요일이 속한 해의 몇 번째 주인지로 매긴다.
// 2026-12-20 → 2026-52, 2026-12-27 → 2026-53, 2027-01-03 → 2027-01
export function isoWeekLabel(isoDate) {
  const anchor = parseDate(addDays(isoDate, 4)); // 주의 목요일
  const year = anchor.getUTCFullYear();
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const dayOfYear = Math.round((anchor - jan1) / 86400000) + 1;
  const week = Math.floor((dayOfYear - 1) / 7) + 1;
  return `${year}-${String(week).padStart(2, '0')}`;
}

// 한국 시간(KST) 기준 요일. 0=일 … 6=토
export function kstWeekday(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', weekday: 'short' });
  const map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return map[fmt.format(date)];
}

export function kstDateString(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
  });
  return fmt.format(date);
}
