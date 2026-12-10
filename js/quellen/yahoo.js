import { fmtPreis } from '../util.js';

// Yahoo-Finance-Daten über deinen eigenen kleinen Proxy (siehe proxy/ANLEITUNG.md).
// Liefert deutsche und europäische Börsen (Xetra, Tradegate, …), Charts für alle Papiere
// und eine Suche, die auch ISINs versteht. Yahoo selbst erlaubt keinen direkten Abruf
// aus dem Browser, deshalb der Umweg.

export const ZEITRAEUME = {
  '1T': { range: '1d', interval: '5m' },
  '1W': { range: '5d', interval: '15m' },
  '1M': { range: '1mo', interval: '60m' },
  '6M': { range: '6mo', interval: '1d' },
  '1J': { range: '1y', interval: '1d' },
  '5J': { range: '5y', interval: '1wk' }
};

const TYPEN = { EQUITY: 'Aktie', ETF: 'ETF', INDEX: 'Index', MUTUALFUND: 'Fonds' };

export class Yahoo {
  constructor(basis) {
    this.basis = basis.replace(/\/+$/, '');
  }

  async chart(symbol, range, interval) {
    const url = `${this.basis}/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`;
    const r = await fetch(url);
    if (!r.ok && r.status !== 404) throw new Error('Proxy antwortet mit ' + r.status);
    const j = await r.json();
    const res = j?.chart?.result?.[0];
    if (!res) throw new Error(j?.chart?.error?.description || 'Keine Daten für ' + symbol);
    return res;
  }

  static punkte(res) {
    const ts = res.timestamp || [];
    const close = res.indicators?.quote?.[0]?.close || [];
    const out = [];
    for (let i = 0; i < ts.length; i++) {
      if (close[i] != null) out.push({ t: ts[i] * 1000, p: close[i] });
    }
    return out;
  }

  async kurs(symbol) {
    const res = await this.chart(symbol, '1d', '5m');
    const m = res.meta;
    const open = (res.indicators?.quote?.[0]?.open || []).find((v) => v != null);
    return {
      kurs: {
        preis: m.regularMarketPrice,
        vortag: m.chartPreviousClose ?? m.previousClose,
        eroeffnung: open ?? null,
        hoch: m.regularMarketDayHigh ?? null,
        tief: m.regularMarketDayLow ?? null,
        hoch52: m.fiftyTwoWeekHigh ?? null,
        tief52: m.fiftyTwoWeekLow ?? null,
        zeit: (m.regularMarketTime || 0) * 1000,
        waehrung: m.currency,
        boerse: m.fullExchangeName || m.exchangeName,
        name: m.longName || m.shortName
      },
      intraday: Yahoo.punkte(res)
    };
  }

  async verlauf(symbol, zeitraum) {
    const z = ZEITRAEUME[zeitraum] || ZEITRAEUME['1T'];
    const res = await this.chart(symbol, z.range, z.interval);
    return { punkte: Yahoo.punkte(res), vortag: res.meta.chartPreviousClose, waehrung: res.meta.currency };
  }

  async suche(q) {
    const r = await fetch(`${this.basis}/search?q=${encodeURIComponent(q)}`);
    if (!r.ok) throw new Error('Proxy antwortet mit ' + r.status);
    const j = await r.json();
    return (j.quotes || [])
      .filter((t) => TYPEN[t.quoteType] && t.symbol)
      .map((t) => ({
        symbol: t.symbol,
        name: t.longname || t.shortname || t.symbol,
        typ: TYPEN[t.quoteType],
        boerse: t.exchDisp || t.exchange || ''
      }))
      // Deutsche Handelsplätze zuerst, dann US-Börsen, dann der Rest
      .map((t, i) => ({ t, i, rang: /XETRA|Tradegate/i.test(t.boerse) ? 0 : /\.(DE|TG|F|SG|MU|BE|DU|HM)$/.test(t.symbol) ? 1 : !t.symbol.includes('.') && !/OTC/i.test(t.boerse) ? 2 : 3 }))
      .sort((a, b) => a.rang - b.rang || a.i - b.i)
      .map((x) => x.t);
  }

  // Für den "Testen"-Knopf in den Einstellungen
  async test() {
    const { kurs } = await this.kurs('EUNL.DE');
    return `Proxy läuft. iShares MSCI World auf Xetra: ${fmtPreis(kurs.preis, kurs.waehrung)}`;
  }
}
