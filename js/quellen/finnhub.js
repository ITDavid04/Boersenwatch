// Finnhub: Live-Kurse für US-Aktien und US-ETFs.
// Gratis-Schlüssel: WebSocket (Echtzeit-Trades) + REST (Kurs, Vortag, Suche), 60 Abrufe/Minute.
// Nicht im Gratis-Tarif: deutsche Börsen und historische Kerzen (dafür ist der Proxy da).

const REST = 'https://finnhub.io/api/v1';
const WS = 'wss://ws.finnhub.io';

export class Finnhub {
  constructor(key, { beiTrade, beiStatus }) {
    this.key = key;
    this.beiTrade = beiTrade;
    this.beiStatus = beiStatus;
    this.symbole = new Set();
    this.ws = null;
    this.wartezeit = 2000;
    this.beendet = false;
  }

  async abrufen(pfad, params = {}) {
    const url = new URL(REST + pfad);
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    url.searchParams.set('token', this.key);
    const r = await fetch(url);
    if (r.status === 401) throw new Error('Finnhub-Schlüssel ungültig');
    if (r.status === 403) throw new Error('Nicht im Finnhub-Gratistarif enthalten');
    if (r.status === 429) throw new Error('Finnhub-Limit erreicht, kurz warten');
    if (!r.ok) throw new Error('Finnhub antwortet mit ' + r.status);
    return r.json();
  }

  async kurs(symbol) {
    const j = await this.abrufen('/quote', { symbol });
    if (!j || (j.c === 0 && j.pc === 0)) throw new Error('Finnhub kennt ' + symbol + ' nicht');
    return {
      preis: j.c,
      vortag: j.pc,
      eroeffnung: j.o || null,
      hoch: j.h || null,
      tief: j.l || null,
      zeit: j.t ? j.t * 1000 : Date.now(),
      waehrung: 'USD'
    };
  }

  async suche(q) {
    const j = await this.abrufen('/search', { q });
    const erlaubt = { 'Common Stock': 'Aktie', ETP: 'ETF', ADR: 'Aktie', REIT: 'Aktie' };
    return (j.result || [])
      .filter((t) => erlaubt[t.type] !== undefined)
      .slice(0, 12)
      .map((t) => ({ symbol: t.symbol, name: t.description, typ: erlaubt[t.type], boerse: '' }));
  }

  // --- WebSocket ---
  verbinden() {
    if (this.beendet || this.ws) return;
    let ws;
    try {
      ws = new WebSocket(`${WS}?token=${encodeURIComponent(this.key)}`);
    } catch {
      return this.spaeterNeu();
    }
    this.ws = ws;
    ws.onopen = () => {
      this.wartezeit = 2000;
      this.beiStatus('live');
      this.symbole.forEach((s) => this.senden('subscribe', s));
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.type === 'trade' && Array.isArray(msg.data)) {
        // pro Symbol nur den letzten Trade der Nachricht weitergeben
        const letzte = new Map();
        for (const t of msg.data) {
          const bisher = letzte.get(t.s);
          if (!bisher || t.t >= bisher.t) letzte.set(t.s, t);
        }
        letzte.forEach((t) => this.beiTrade(t.s, t.p, t.t));
      } else if (msg.type === 'error') {
        this.beiStatus('fehler', msg.msg);
      }
    };
    ws.onclose = () => {
      this.ws = null;
      if (!this.beendet) {
        this.beiStatus('getrennt');
        this.spaeterNeu();
      }
    };
    ws.onerror = () => ws.close();
  }

  spaeterNeu() {
    clearTimeout(this.neuTimer);
    this.neuTimer = setTimeout(() => this.verbinden(), this.wartezeit);
    this.wartezeit = Math.min(this.wartezeit * 2, 60000);
  }

  senden(type, symbol) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, symbol }));
    }
  }

  setzeSymbole(liste) {
    const neu = new Set(liste);
    this.symbole.forEach((s) => { if (!neu.has(s)) this.senden('unsubscribe', s); });
    neu.forEach((s) => { if (!this.symbole.has(s)) this.senden('subscribe', s); });
    this.symbole = neu;
    if (neu.size && !this.ws) this.verbinden();
  }

  beenden() {
    this.beendet = true;
    clearTimeout(this.neuTimer);
    if (this.ws) this.ws.close();
    this.ws = null;
  }
}
