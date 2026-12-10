// Demo-Modus: simulierte Kurse, damit die App ohne Schlüssel und Proxy ausprobiert werden kann.
// Die Zahlen sind ausgedacht und haben nichts mit echten Kursen zu tun.

const UNIVERSUM = [
  ['AAPL', 'Apple Inc.', 'Aktie', 'USD', 228],
  ['MSFT', 'Microsoft Corp.', 'Aktie', 'USD', 465],
  ['NVDA', 'NVIDIA Corp.', 'Aktie', 'USD', 142],
  ['AMZN', 'Amazon.com Inc.', 'Aktie', 'USD', 212],
  ['TSLA', 'Tesla Inc.', 'Aktie', 'USD', 318],
  ['GOOGL', 'Alphabet Inc. (A)', 'Aktie', 'USD', 186],
  ['SPY', 'SPDR S&P 500 ETF Trust', 'ETF', 'USD', 602],
  ['SAP.DE', 'SAP SE', 'Aktie', 'EUR', 251],
  ['SIE.DE', 'Siemens AG', 'Aktie', 'EUR', 189],
  ['ALV.DE', 'Allianz SE', 'Aktie', 'EUR', 302],
  ['RHM.DE', 'Rheinmetall AG', 'Aktie', 'EUR', 1620],
  ['DTE.DE', 'Deutsche Telekom AG', 'Aktie', 'EUR', 30.4],
  ['EUNL.DE', 'iShares Core MSCI World UCITS ETF', 'ETF', 'EUR', 104.6],
  ['VWCE.DE', 'Vanguard FTSE All-World UCITS ETF (Acc)', 'ETF', 'EUR', 131.2],
  ['SXR8.DE', 'iShares Core S&P 500 UCITS ETF', 'ETF', 'EUR', 588],
  ['EXS1.DE', 'iShares Core DAX UCITS ETF', 'ETF', 'EUR', 182],
  ['IS3N.DE', 'iShares Core MSCI EM IMI UCITS ETF', 'ETF', 'EUR', 33.9]
].map(([symbol, name, typ, waehrung, basis]) => ({ symbol, name, typ, waehrung, basis }));

const PUNKTE = { '1T': [96, 5], '1W': [130, 15 * 4], '1M': [160, 60 * 3], '6M': [130, 2016], '1J': [250, 2100], '5J': [260, 10080] };

// Reproduzierbarer Zufall pro Symbol, damit Charts beim Neuladen gleich aussehen
function zufall(seed) {
  let s = 0;
  for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Demo {
  constructor({ beiTrade }) {
    this.beiTrade = beiTrade;
    this.zustand = new Map();
    this.symbole = [];
    this.timer = setInterval(() => this.tick(), 1200);
  }

  info(symbol) {
    return UNIVERSUM.find((u) => u.symbol === symbol) || { symbol, name: symbol, typ: 'Aktie', waehrung: symbol.includes('.') ? 'EUR' : 'USD', basis: 50 + zufall(symbol)() * 200 };
  }

  z(symbol) {
    if (!this.zustand.has(symbol)) {
      const i = this.info(symbol);
      const r = zufall(symbol + new Date().toDateString());
      const vortag = i.basis * (0.97 + r() * 0.06);
      const preis = vortag * (0.985 + r() * 0.03);
      this.zustand.set(symbol, { vortag, preis, eroeffnung: vortag * (0.995 + r() * 0.01), hoch: preis, tief: preis });
    }
    return this.zustand.get(symbol);
  }

  tick() {
    // pro Takt bewegen sich ein paar zufällige Papiere
    for (const s of this.symbole) {
      if (Math.random() > 0.45) continue;
      const z = this.z(s);
      z.preis *= 1 + (Math.random() - 0.5) * 0.0024;
      z.hoch = Math.max(z.hoch, z.preis);
      z.tief = Math.min(z.tief, z.preis);
      this.beiTrade(s, z.preis, Date.now());
    }
  }

  setzeSymbole(liste) {
    this.symbole = liste;
  }

  async kurs(symbol) {
    const z = this.z(symbol);
    const i = this.info(symbol);
    const intraday = (await this.verlauf(symbol, '1T')).punkte;
    z.hoch = Math.max(z.hoch, ...intraday.map((p) => p.p));
    z.tief = Math.min(z.tief, ...intraday.map((p) => p.p));
    return {
      kurs: { preis: z.preis, vortag: z.vortag, eroeffnung: z.eroeffnung, hoch: z.hoch, tief: z.tief, zeit: Date.now(), waehrung: i.waehrung, name: i.name, boerse: 'Demo' },
      intraday
    };
  }

  async verlauf(symbol, zeitraum) {
    const [anzahl, minuten] = PUNKTE[zeitraum] || PUNKTE['1T'];
    const z = this.z(symbol);
    const r = zufall(symbol + zeitraum);
    const vol = zeitraum === '1T' ? 0.0025 : zeitraum === '1W' ? 0.004 : 0.012;
    // Rückwärts vom aktuellen Preis aus laufen, damit das Ende zum Live-Kurs passt
    const werte = [z.preis];
    for (let i = 1; i < anzahl; i++) {
      const drift = zeitraum === '1T' ? 0 : 0.0006;
      werte.push(werte[i - 1] / (1 + drift + (r() - 0.5) * 2 * vol));
    }
    if (zeitraum === '1T') {
      // Tagesverlauf soll beim Eröffnungskurs beginnen
      const korrektur = z.eroeffnung / werte[werte.length - 1];
      for (let i = 0; i < werte.length; i++) werte[i] *= 1 + (korrektur - 1) * (i / (werte.length - 1));
    }
    werte.reverse();
    const jetzt = Date.now();
    const punkte = werte.map((p, i) => ({ t: jetzt - (anzahl - 1 - i) * minuten * 60000, p }));
    return { punkte, vortag: z.vortag, waehrung: this.info(symbol).waehrung };
  }

  async suche(q) {
    const s = q.toLowerCase();
    return UNIVERSUM.filter((u) => u.symbol.toLowerCase().includes(s) || u.name.toLowerCase().includes(s))
      .map(({ symbol, name, typ }) => ({ symbol, name, typ, boerse: 'Demo' }));
  }

  beenden() {
    clearInterval(this.timer);
  }
}
