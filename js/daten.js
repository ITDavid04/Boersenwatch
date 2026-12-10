// Datenzentrale: entscheidet pro Papier, woher der Kurs kommt, und hält alle Kurse aktuell.
//
//   US-Papier + Finnhub-Schlüssel  -> Finnhub (WebSocket live, REST als Absicherung)
//   alle anderen + Proxy           -> Yahoo über Proxy (alle 20 s abgefragt)
//   Demo-Modus                     -> simulierte Kurse
//
// Charts kommen vom Proxy; ohne Proxy zeigt der Tageschart die Kurse, die seit dem Öffnen
// der App heute mitgeschrieben wurden.

import { Finnhub } from './quellen/finnhub.js';
import { Yahoo } from './quellen/yahoo.js';
import { Demo } from './quellen/demo.js';
import { istUS, fmtPreis } from './util.js';

const TICK_KEY = 'boersenwatch:ticks';
const YAHOO_TAKT = 20000;
const YAHOO_TAKT_HINTERGRUND = 60000;
const INTRADAY_NACHLADEN = 5 * 60000;

export class Datenzentrale {
  constructor({ beiKurs, beiStatus }) {
    this.beiKurs = beiKurs;
    this.beiStatus = beiStatus;
    this.kurse = new Map();
    this.intraday = new Map();
    this.faellig = new Map(); // symbol -> Zeitpunkt der nächsten Abfrage
    this.intradayFaellig = new Map();
    this.symbole = [];
    this.gen = 0; // steigt bei jeder Neueinrichtung; ältere Antworten werden dann verworfen
    this.laeuft = new Set(); // Symbole mit laufender Abfrage
    this.finnhubAbgelehnt = new Set(); // US-Kürzel, die Finnhub nicht kennt -> Proxy
    this.vorab = new Map(); // Live-Trades, die vor der ersten Abfrage ankommen
    this.st = { finnhub: 'aus', finnhubText: '', yahoo: 'aus', yahooText: '', demo: false };
    this.ticksLaden();
    this.schleife = setInterval(() => this.takt(), 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.alleSofort(); });
  }

  // ---------- Einrichtung ----------
  konfigurieren({ finnhubKey, proxyUrl }, demo) {
    this.finnhub?.beenden();
    this.demo?.beenden();
    this.finnhub = this.yahoo = this.demo = null;
    this.gen++;
    this.laeuft.clear();
    this.finnhubAbgelehnt.clear();
    this.vorab.clear();
    this.st = { finnhub: 'aus', finnhubText: '', yahoo: 'aus', yahooText: '', demo };

    if (demo) {
      this.demo = new Demo({ beiTrade: (s, p, t) => this.trade(s, p, t, true) });
    } else {
      if (finnhubKey) {
        this.finnhub = new Finnhub(finnhubKey, {
          beiTrade: (s, p, t) => this.trade(s, p, t, true),
          beiStatus: (zustand, text = '') => { this.st.finnhub = zustand; this.st.finnhubText = text; this.beiStatus(this.st); }
        });
        this.st.finnhub = 'verbinde';
      }
      if (proxyUrl) {
        this.yahoo = new Yahoo(proxyUrl);
        this.st.yahoo = 'verbinde';
      }
    }
    this.kurse.clear();
    if (demo) this.intraday.clear();
    this.setzeSymbole(this.symbole, true);
    this.beiStatus(this.st);
  }

  quelleFuer(symbol) {
    if (this.demo) return 'demo';
    if (this.finnhub && istUS(symbol)) {
      // Fällt Finnhub für dieses Papier (oder ganz) aus, übernimmt der Proxy, falls vorhanden
      const ausweichen = this.yahoo && (this.finnhubAbgelehnt.has(symbol) || this.st.finnhub === 'fehler');
      if (!ausweichen) return 'finnhub';
    }
    if (this.yahoo) return 'yahoo';
    return null;
  }

  setzeSymbole(symbole, neu = false) {
    const vorher = new Set(this.symbole);
    this.symbole = [...symbole];
    for (const s of this.symbole) {
      if (neu || !vorher.has(s)) {
        this.faellig.set(s, 0);
        this.intradayFaellig.set(s, 0);
      }
    }
    this.finnhub?.setzeSymbole(this.symbole.filter((s) => this.quelleFuer(s) === 'finnhub'));
    this.demo?.setzeSymbole(this.symbole);
    this.takt();
  }

  alleSofort() {
    this.symbole.forEach((s) => this.faellig.set(s, 0));
  }

  // ---------- Abfrage-Takt ----------
  takt() {
    const jetzt = Date.now();
    const usAnzahl = this.symbole.filter((s) => this.quelleFuer(s) === 'finnhub').length;
    // Finnhub erlaubt 60 Abrufe/Minute; die REST-Abfrage ist nur die Absicherung zum WebSocket
    const finnhubTakt = Math.max(30000, usAnzahl * 2000);

    for (const s of this.symbole) {
      if ((this.faellig.get(s) ?? 0) > jetzt || this.laeuft.has(s)) continue;
      const q = this.quelleFuer(s);
      if (!q) continue;
      const takt = q === 'finnhub' ? finnhubTakt : q === 'yahoo' ? (document.hidden ? YAHOO_TAKT_HINTERGRUND : YAHOO_TAKT) : 3600000;
      // leicht streuen, damit nicht alle Abfragen gleichzeitig rausgehen
      this.faellig.set(s, jetzt + takt + Math.random() * 3000);
      this.abfragen(s, q);
    }
  }

  // Gilt eine Antwort noch? (Einstellungen geändert oder Papier entfernt -> verwerfen)
  aktuell(gen, symbol) {
    return gen === this.gen && this.symbole.includes(symbol);
  }

  async abfragen(symbol, quelle) {
    const gen = this.gen;
    this.laeuft.add(symbol);
    try {
      if (quelle === 'finnhub') {
        const kurs = await this.finnhub.kurs(symbol);
        if (!this.aktuell(gen, symbol)) return;
        this.setzeKurs(symbol, { ...kurs, quelle });
        // Tagesverlauf zusätzlich vom Proxy, falls vorhanden
        if (this.yahoo && (this.intradayFaellig.get(symbol) ?? 0) <= Date.now()) {
          this.intradayFaellig.set(symbol, Date.now() + INTRADAY_NACHLADEN);
          this.yahoo.kurs(symbol).then(({ kurs: yk, intraday }) => {
            if (!this.aktuell(gen, symbol)) return;
            this.mischeIntraday(symbol, intraday);
            const k = this.kurse.get(symbol);
            if (k) Object.assign(k, { hoch52: yk.hoch52, tief52: yk.tief52, boerse: yk.boerse });
            this.beiKurs(symbol, false);
          }).catch(() => {});
        }
      } else if (quelle === 'yahoo') {
        const { kurs, intraday } = await this.yahoo.kurs(symbol);
        if (!this.aktuell(gen, symbol)) return;
        this.st.yahoo = 'ok';
        this.mischeIntraday(symbol, intraday, true);
        this.setzeKurs(symbol, { ...kurs, quelle });
      } else if (quelle === 'demo') {
        const { kurs, intraday } = await this.demo.kurs(symbol);
        if (!this.aktuell(gen, symbol)) return;
        this.mischeIntraday(symbol, intraday, true);
        this.setzeKurs(symbol, { ...kurs, quelle });
      }
      if (quelle === 'finnhub' && this.st.finnhub === 'fehler') this.st.finnhub = 'live';
    } catch (e) {
      if (!this.aktuell(gen, symbol)) return;
      const alt = this.kurse.get(symbol) || {};
      this.kurse.set(symbol, { ...alt, fehler: e.message, quelle });
      if (quelle === 'yahoo') { this.st.yahoo = 'fehler'; this.st.yahooText = e.message; }
      if (quelle === 'finnhub' && /Schlüssel/.test(e.message)) { this.st.finnhub = 'fehler'; this.st.finnhubText = e.message; this.quellenNeuVerteilen(); }
      if (quelle === 'finnhub' && this.yahoo && /kennt|Gratistarif/.test(e.message)) {
        this.finnhubAbgelehnt.add(symbol);
        this.quellenNeuVerteilen();
      }
      this.beiStatus(this.st);
      this.beiKurs(symbol, false); // Fehler anzeigen, aber keinen Alarm mit altem Kurs prüfen
    } finally {
      if (gen === this.gen) this.laeuft.delete(symbol);
    }
    this.beiStatus(this.st);
  }

  quellenNeuVerteilen() {
    this.finnhub?.setzeSymbole(this.symbole.filter((s) => this.quelleFuer(s) === 'finnhub'));
    this.symbole.forEach((s) => { if (this.quelleFuer(s) === 'yahoo' && !this.kurse.get(s)?.preis) this.faellig.set(s, 0); });
  }

  setzeKurs(symbol, kurs) {
    const alt = this.kurse.get(symbol) || {};
    const neu = { ...alt, ...kurs, fehler: null };
    // Live-Trade, der vor dieser ersten Antwort kam, übernehmen
    const v = this.vorab.get(symbol);
    this.vorab.delete(symbol);
    let vorabPreis = null;
    if (v && v.t > (neu.liveZeit || 0)) {
      neu.liveZeit = v.t;
      vorabPreis = v.p;
    }
    // Ein frischerer Live-Trade darf nicht von einer älteren REST-Antwort überschrieben werden
    if (neu.liveZeit && neu.liveZeit > (kurs.zeit || 0)) {
      neu.preis = vorabPreis ?? alt.preis;
      neu.zeit = neu.liveZeit;
    }
    this.kurse.set(symbol, neu);
    this.trade(symbol, neu.preis, neu.zeit || Date.now(), false);
  }

  // Jeder neue Preis (Live-Trade oder Abfrage) läuft hier durch
  trade(symbol, preis, zeit, live) {
    if (!Number.isFinite(preis)) return;
    const k = this.kurse.get(symbol);
    if (k) {
      if (live) {
        if (k.liveZeit && zeit < k.liveZeit) return; // verspäteter Trade, neuerer Kurs ist schon da
        k.preis = preis;
        k.zeit = zeit;
        k.liveZeit = zeit;
        if (k.hoch != null) k.hoch = Math.max(k.hoch, preis);
        if (k.tief != null) k.tief = Math.min(k.tief, preis);
      }
      k.zuletzt = Date.now();
    } else if (live) {
      // Vortageskurs ist noch nicht bekannt: Trade merken, die erste Abfrage übernimmt ihn
      const v = this.vorab.get(symbol);
      if (!v || zeit >= v.t) this.vorab.set(symbol, { p: preis, t: zeit });
      return;
    }
    this.tickMerken(symbol, preis, zeit);
    this.beiKurs(symbol, true);
  }

  // ---------- Tagesverlauf ----------
  tickMerken(symbol, preis, zeit) {
    const liste = this.intraday.get(symbol) || [];
    const letzter = liste[liste.length - 1];
    if (letzter && zeit < letzter.t) return;
    // höchstens ein Punkt pro festem 30-Sekunden-Fenster
    if (letzter && Math.floor(zeit / 30000) === Math.floor(letzter.t / 30000)) {
      letzter.p = preis;
      letzter.t = zeit;
    } else {
      liste.push({ t: zeit, p: preis });
    }
    if (liste.length > 1200) liste.splice(0, liste.length - 1200);
    this.intraday.set(symbol, liste);
    this.ticksSpeichernBald();
  }

  mischeIntraday(symbol, punkte, ersetzen = false) {
    if (!punkte?.length) return;
    const eigene = this.intraday.get(symbol) || [];
    const ende = punkte[punkte.length - 1].t;
    const danach = ersetzen ? [] : eigene.filter((p) => p.t > ende);
    this.intraday.set(symbol, [...punkte, ...danach]);
    this.ticksSpeichernBald();
  }

  ticksLaden() {
    try {
      const d = JSON.parse(localStorage.getItem(TICK_KEY) || '{}');
      if (d.tag !== new Date().toDateString()) return;
      Object.entries(d.ticks || {}).forEach(([s, l]) => this.intraday.set(s, l));
    } catch { /* egal */ }
  }

  ticksSpeichernBald() {
    if (this.speicherTimer) return;
    this.speicherTimer = setTimeout(() => {
      this.speicherTimer = null;
      if (this.demo) return;
      const ticks = {};
      this.symbole.forEach((s) => { if (this.intraday.has(s)) ticks[s] = this.intraday.get(s).slice(-400); });
      try { localStorage.setItem(TICK_KEY, JSON.stringify({ tag: new Date().toDateString(), ticks })); } catch { /* voll */ }
    }, 15000);
  }

  // ---------- Charts & Suche ----------
  async verlauf(symbol, zeitraum) {
    if (this.demo) return this.demo.verlauf(symbol, zeitraum);
    if (this.yahoo) {
      const v = await this.yahoo.verlauf(symbol, zeitraum);
      if (zeitraum === '1T') {
        // Live-Ticks nach dem letzten Yahoo-Punkt anhängen
        const ende = v.punkte[v.punkte.length - 1]?.t || 0;
        const eigene = (this.intraday.get(symbol) || []).filter((p) => p.t > ende);
        v.punkte = [...v.punkte, ...eigene];
      }
      return v;
    }
    if (zeitraum === '1T') {
      const k = this.kurse.get(symbol);
      return { punkte: [...(this.intraday.get(symbol) || [])], vortag: k?.vortag, waehrung: k?.waehrung, nurMitgeschrieben: true };
    }
    throw new Error('Für längere Zeiträume brauchst du den Proxy (Einstellungen → Proxy). Finnhub liefert im Gratistarif keine historischen Kurse.');
  }

  async suche(q) {
    if (this.demo) return this.demo.suche(q);
    const ergebnisse = [];
    const fehler = [];
    if (this.yahoo) {
      try { ergebnisse.push(...await this.yahoo.suche(q)); } catch (e) { fehler.push(e.message); }
    }
    if (this.finnhub && ergebnisse.length === 0) {
      try { ergebnisse.push(...await this.finnhub.suche(q)); } catch (e) { fehler.push(e.message); }
    }
    if (!ergebnisse.length && fehler.length) throw new Error(fehler.join(' · '));
    // doppelte Symbole raus
    const gesehen = new Set();
    return ergebnisse.filter((e) => !gesehen.has(e.symbol) && gesehen.add(e.symbol));
  }

  async finnhubTesten(key) {
    const f = new Finnhub(key, { beiTrade() {}, beiStatus() {} });
    const k = await f.kurs('AAPL');
    return `Schlüssel funktioniert. Apple: ${fmtPreis(k.preis, 'USD')}`;
  }

  async proxyTesten(url) {
    return new Yahoo(url).test();
  }
}
