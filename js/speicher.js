// Alles, was die App sich merkt, liegt nur im Browser (localStorage).
// Nichts davon geht an einen Server, auch der Finnhub-Schlüssel nicht.

const KEY = 'boersenwatch:v1';

const STANDARD = {
  watchlist: [
    { symbol: 'AAPL', name: 'Apple Inc.', typ: 'Aktie', waehrung: 'USD' },
    { symbol: 'NVDA', name: 'NVIDIA Corp.', typ: 'Aktie', waehrung: 'USD' },
    { symbol: 'SAP.DE', name: 'SAP SE', typ: 'Aktie', waehrung: 'EUR' },
    { symbol: 'EUNL.DE', name: 'iShares Core MSCI World UCITS ETF', typ: 'ETF', waehrung: 'EUR' },
    { symbol: 'VWCE.DE', name: 'Vanguard FTSE All-World UCITS ETF (Acc)', typ: 'ETF', waehrung: 'EUR' }
  ],
  alarme: [],
  einstellungen: {
    finnhubKey: '',
    proxyUrl: '',
    demo: null // null = automatisch (an, solange keine Quelle eingerichtet ist)
  }
};

function laden() {
  try {
    const roh = localStorage.getItem(KEY);
    if (!roh) return structuredClone(STANDARD);
    const d = JSON.parse(roh);
    return {
      watchlist: Array.isArray(d.watchlist) ? d.watchlist : structuredClone(STANDARD.watchlist),
      alarme: Array.isArray(d.alarme) ? d.alarme : [],
      einstellungen: { ...STANDARD.einstellungen, ...(d.einstellungen || {}) }
    };
  } catch {
    return structuredClone(STANDARD);
  }
}

export const daten = laden();

const hoerer = new Set();

export function speichern() {
  localStorage.setItem(KEY, JSON.stringify(daten));
  hoerer.forEach((fn) => fn(daten));
}

export function beiAenderung(fn) {
  hoerer.add(fn);
}

export function exportieren() {
  const { finnhubKey, ...rest } = daten.einstellungen;
  return JSON.stringify({ watchlist: daten.watchlist, alarme: daten.alarme, einstellungen: rest }, null, 2);
}

export function importieren(text) {
  const d = JSON.parse(text);
  if (!Array.isArray(d.watchlist)) throw new Error('Keine Watchlist in der Datei gefunden.');
  daten.watchlist = d.watchlist.filter((e) => e && typeof e.symbol === 'string');
  daten.alarme = Array.isArray(d.alarme) ? d.alarme : [];
  if (d.einstellungen) Object.assign(daten.einstellungen, d.einstellungen);
  speichern();
}

export function zuruecksetzen() {
  localStorage.removeItem(KEY);
  localStorage.removeItem('boersenwatch:ticks');
  location.reload();
}

// Effektiver Demo-Zustand
export function demoAktiv() {
  const e = daten.einstellungen;
  if (e.demo === true) return true;
  if (e.demo === false) return false;
  return !e.finnhubKey && !e.proxyUrl;
}
