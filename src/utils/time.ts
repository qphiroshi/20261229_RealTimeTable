import toeiCalendar from '../data/toeiCalendar.json';

export function normalizeSecOfDay(sec: number): number {
  const s = Math.floor(sec);
  return ((s % 86400) + 86400) % 86400;
}

export function formatTimeHM(sec: number): string {
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600) % 24;
  const m = Math.floor((total % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTimeHMS(sec: number): string {
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600) % 24;
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatDelay(seconds: number): string {
  if (seconds === 0) return '遅れなし';
  const value = Math.abs(seconds);
  const minutes = Math.floor(value / 60);
  return (minutes ? minutes + '分' : '') + (value % 60 ? value % 60 + '秒' : '')
    + (seconds > 0 ? '遅れ' : '早着');
}

export function formatCountdown(sec: number): string {
  if (sec <= 0) return 'まもなく発車';
  const total = Math.ceil(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m === 0) return `あと ${s}秒`;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const remM = m % 60;
    return `あと ${h}時間${remM}分`;
  }
  return `あと ${m}分${String(s).padStart(2, '0')}秒`;
}

export function formatRemainingMinutes(sec: number): string {
  if (sec <= 0) return '0';
  return String(Math.ceil(sec / 60));
}

export function getNowSecOfDay(date: Date = new Date()): number {
  return normalizeSecOfDay(date.getTime() / 1000 + 9 * 3600);
}

// GTFSの範囲より前の祝日・振替休日・国民の休日（内閣府 2026年）
const previousHolidays = new Set([
  '20260101', '20260112', '20260211', '20260223', '20260320', '20260429',
  '20260503', '20260504', '20260505', '20260506', '20260720', '20260811',
  '20260921', '20260922', '20260923', '20261012', '20261103',
]);

const exceptions: Record<string, string> = toeiCalendar;

export function jstDateKey(date: Date): string {
  return new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 10).replaceAll('-', '');
}

export function getTodayServiceType(date: Date = new Date()): 'weekday' | 'holiday' {
  const key = jstDateKey(date);
  const override = exceptions[key];
  if (override === 'holiday' || override === 'weekday') return override;
  const day = new Date(date.getTime() + 9 * 3600000).getUTCDay();
  const md = key.slice(4);
  return day === 0 || day === 6 || previousHolidays.has(key) || md >= '1230' || md <= '0103'
    ? 'holiday' : 'weekday';
}

// 深夜便は前日の24〜26時台。ODPTの時刻変換と同じ午前3時を境界にする。
export function serviceClock(date: Date) {
  const serviceDay = new Date(date.getTime() - 3 * 3600000);
  const sec = getNowSecOfDay(date);
  return {
    key: jstDateKey(serviceDay),
    serviceType: getTodayServiceType(serviceDay),
    seconds: sec < 3 * 3600 ? sec + 86400 : sec,
  };
}

// 2点間の距離（km）をハーバーサイン公式で算出
export function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}
