// 時刻・残り時間フォーマット用ユーティリティ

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
  return date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds();
}

export function getTodayServiceType(date: Date = new Date()): 'weekday' | 'holiday' {
  const day = date.getDay();
  return day === 0 || day === 6 ? 'holiday' : 'weekday';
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
