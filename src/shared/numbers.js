// Swiss number input and output.
// Accepts 1'234 · 1’234 · 1 234 · 1.5 · 1,5 · 1.000.000 · 1'234.5 · 1.234,5 · "9,1 Mio" · "2 Mia" · "23k".

const NF = new Intl.NumberFormat('de-CH', { maximumFractionDigits: 2 });
const NF0 = new Intl.NumberFormat('de-CH', { maximumFractionDigits: 0 });

export const fmt = v => (v == null || !Number.isFinite(v)) ? '–' : NF.format(v);
export const fmt0 = v => (v == null || !Number.isFinite(v)) ? '–' : NF0.format(v);

const SUFFIX = [
  [/(milliarden|milliarde|mrd\.?|mia\.?)$/, 1e9],
  [/(millionen|million|mio\.?)$/, 1e6],
  [/(tausend|tsd\.?|k)$/, 1e3],
];

export function parseNumber(raw) {
  if (raw == null) return null;
  let s = String(raw).trim().toLowerCase();
  if (!s) return null;
  let mult = 1;
  for (const [re, m] of SUFFIX) if (re.test(s)) { s = s.replace(re, '').trim(); mult = m; break; }
  s = s.replace(/[\s   '’‘`´]/g, '');
  if (!s || !/^(\d[\d.,]*|[.,]\d+)$/.test(s)) return null;
  const dots = (s.match(/\./g) || []).length, commas = (s.match(/,/g) || []).length;
  if (dots && commas) {
    // the last separator is the decimal one: 1.234,5 or 1,234.5
    const dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
    const th = dec === '.' ? ',' : '.';
    s = s.split(th).join('');
    if (s.split(dec).length > 2) return null;
    s = s.replace(dec, '.');
  } else if (dots + commas > 1) {
    // 1.000.000 or 1,000,000: thousands separators, every group must have 3 digits
    const parts = s.split(dots ? '.' : ',');
    if (!parts[0] || parts.slice(1).some(p => p.length !== 3)) return null;
    s = parts.join('');
  } else if (dots + commas === 1) {
    const [a, b] = s.split(dots ? '.' : ',');
    // "24.572" or "2,361": one separator followed by exactly three digits reads as thousands
    if (mult === 1 && b.length === 3 && a.length >= 1 && a.length <= 3 && !/^0+$/.test(a)) s = a + b;
    else s = (a || '0') + '.' + b;
  }
  if (s.endsWith('.')) s = s.slice(0, -1);
  let n = Number(s);
  if (!Number.isFinite(n)) return null;
  n *= mult;
  if (n < 0 || n > 1e15) return null;
  return Math.round(n * 1e6) / 1e6;
}

// "nice" scale ticks
export function niceStep(range, count = 6) {
  const raw = range / Math.max(1, count), p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
}
