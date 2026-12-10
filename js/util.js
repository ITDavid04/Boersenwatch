// Kleine Helfer für Formatierung und DOM.

const preisFormate = new Map();

export function fmtPreis(wert, waehrung = 'EUR') {
  if (wert == null || !Number.isFinite(wert)) return '–';
  const key = waehrung || 'EUR';
  if (!preisFormate.has(key)) {
    let f;
    try {
      f = new Intl.NumberFormat('de-DE', { style: 'currency', currency: key, minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch {
      f = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    preisFormate.set(key, f);
  }
  // Pennystocks mit mehr Nachkommastellen zeigen
  if (Math.abs(wert) < 1 && wert !== 0) {
    return new Intl.NumberFormat('de-DE', { style: 'currency', currency: key, minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(wert);
  }
  return preisFormate.get(key).format(wert);
}

function fmtPreis2(wert, waehrung = 'EUR') {
  try {
    return new Intl.NumberFormat('de-DE', { style: 'currency', currency: waehrung || 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(wert);
  } catch {
    return zahl2.format(wert);
  }
}

const zahl2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function fmtZahl(wert) {
  if (wert == null || !Number.isFinite(wert)) return '–';
  return zahl2.format(wert);
}

export function fmtProzent(wert) {
  if (wert == null || !Number.isFinite(wert)) return '–';
  const v = zahl2.format(Math.abs(wert));
  return (wert > 0 ? '+' : wert < 0 ? '−' : '±') + v + ' %';
}

export function fmtDiff(wert, waehrung) {
  if (wert == null || !Number.isFinite(wert)) return '–';
  // Veränderungen ab 1 Cent mit zwei Nachkommastellen, kleinere mit vier
  const s = Math.abs(wert) >= 0.01 ? fmtPreis2(Math.abs(wert), waehrung) : fmtPreis(Math.abs(wert), waehrung);
  return (wert > 0 ? '+' : wert < 0 ? '−' : '±') + s;
}

export function fmtZeit(ms) {
  if (!ms) return '–';
  const d = new Date(ms);
  const heute = new Date();
  const gleicherTag = d.toDateString() === heute.toDateString();
  return gleicherTag
    ? d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

// Börsenkürzel-Endungen, die NICHT an einer US-Börse gehandelt werden (Yahoo-/Finnhub-Schreibweise)
const AUSLANDS_ENDUNGEN = new Set([
  'DE', 'F', 'MU', 'SG', 'BE', 'DU', 'HM', 'HA', 'TG', 'L', 'IL', 'PA', 'AS', 'BR', 'MI', 'MC', 'LS',
  'SW', 'VI', 'ST', 'CO', 'HE', 'OL', 'IR', 'WA', 'PR', 'TO', 'V', 'NE', 'AX', 'NZ', 'HK', 'T', 'SS', 'SZ',
  'KS', 'KQ', 'TW', 'SI', 'BO', 'NS', 'SA', 'MX', 'JO', 'TA'
]);

export function istUS(symbol) {
  const m = /\.([A-Z]{1,3})$/.exec(symbol);
  if (!m) return !symbol.startsWith('^');
  return !AUSLANDS_ENDUNGEN.has(m[1]);
}

export function boerseAusSymbol(symbol) {
  const m = /\.([A-Z]{1,3})$/.exec(symbol);
  const namen = { DE: 'Xetra', F: 'Frankfurt', MU: 'München', SG: 'Stuttgart', BE: 'Berlin', DU: 'Düsseldorf', HM: 'Hamburg', HA: 'Hannover', TG: 'Tradegate', L: 'London', PA: 'Paris', AS: 'Amsterdam', MI: 'Mailand', SW: 'Zürich', VI: 'Wien' };
  if (!m) return symbol.startsWith('^') ? 'Index' : 'USA';
  return namen[m[1]] || m[1];
}

export function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function entprellen(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function warte(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export function richtung(wert) {
  if (wert == null || !Number.isFinite(wert) || wert === 0) return 'flat';
  return wert > 0 ? 'up' : 'down';
}
