// Единые форматтеры чисел и дат (Intl, русская локаль).
const int = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const one = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const fmtInt = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? '-' : int.format(Math.round(v)));
export const fmt1 = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? '-' : one.format(v));

export function fmtDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (!h) return `${m} мин`;
  return `${h} ч ${String(m).padStart(2, '0')} мин`;
}

export const fmtTime = (ms: number) => new Date(ms).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
export const fmtDate = (ms: number) => new Date(ms).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
export const fmtDateLong = (ms: number) => new Date(ms).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
export const fmtDateTime = (ms: number) =>
  new Date(ms).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const fmtWeekday = (ms: number) => new Date(ms).toLocaleDateString('ru-RU', { weekday: 'short' });

export function nightLabel(end: number): string {
  const d = new Date(end);
  const prev = new Date(end - 24 * 3600 * 1000);
  return `${prev.getDate()}-${d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}`;
}
