// Boersenwatch: Oberfläche. Verbindet Speicher, Datenzentrale, Chart und Alarme.

import { daten, speichern, demoAktiv, exportieren, importieren, zuruecksetzen } from './speicher.js';
import { Datenzentrale } from './daten.js';
import { zeichneChart, sparkline } from './chart.js';
import { neuerAlarm, alarmLoeschen, alarmUmschalten, alarmeFuer, pruefen, erlaubnisStatus, erlaubnisAnfragen } from './alarme.js';
import { fmtPreis, fmtProzent, fmtDiff, fmtZeit, esc, entprellen, richtung, boerseAusSymbol, istUS } from './util.js';

const $ = (sel) => document.querySelector(sel);

const ui = {
  bearbeiten: false,
  detail: null,
  zeitraum: '1T',
  sparkZeit: new Map()
};

// ---------------- Daten ----------------
const zentrale = new Datenzentrale({
  beiKurs: (symbol, neuerPreis) => kursAktualisiert(symbol, neuerPreis),
  beiStatus: () => statusZeigen()
});

function einrichten() {
  zentrale.konfigurieren(daten.einstellungen, demoAktiv());
  zentrale.setzeSymbole(daten.watchlist.map((e) => e.symbol));
  hinweisZeigen();
}

function eintrag(symbol) {
  return daten.watchlist.find((e) => e.symbol === symbol);
}

// ---------------- Status oben rechts ----------------
function statusZeigen() {
  const st = zentrale.st;
  const knopf = $('#status');
  let text, klasse;
  if (st.demo) { text = 'Demo'; klasse = 'demo'; }
  else if (st.finnhub === 'fehler' || st.yahoo === 'fehler') { text = 'Problem'; klasse = 'fehler'; }
  else if (st.finnhub === 'live') { text = 'Live'; klasse = 'live'; }
  else if (st.yahoo === 'ok') { text = 'Verbunden'; klasse = 'ok'; }
  else if (st.finnhub === 'aus' && st.yahoo === 'aus') { text = 'Keine Quelle'; klasse = 'fehler'; }
  else { text = 'Verbinde…'; klasse = 'warte'; }
  knopf.className = 'status ' + klasse;
  knopf.querySelector('.status-text').textContent = text;
  knopf.title = [
    st.demo ? 'Demo-Modus: simulierte Kurse' : '',
    !st.demo ? 'Finnhub: ' + ({ aus: 'nicht eingerichtet', verbinde: 'verbinde', live: 'live verbunden', getrennt: 'getrennt, verbinde neu', fehler: st.finnhubText || 'Fehler' }[st.finnhub]) : '',
    !st.demo ? 'Proxy: ' + ({ aus: 'nicht eingerichtet', verbinde: 'verbinde', ok: 'läuft', fehler: st.yahooText || 'Fehler' }[st.yahoo]) : ''
  ].filter(Boolean).join('\n');
}

function hinweisZeigen() {
  const box = $('#hinweis');
  const e = daten.einstellungen;
  if (demoAktiv()) {
    box.innerHTML = `<div class="banner demo"><strong>Demo-Modus:</strong> Die Kurse sind simuliert. Für echte Kurse trag in den <a href="#" data-geh="einstellungen">Einstellungen</a> deinen Finnhub-Schlüssel ein.</div>`;
  } else if (!e.proxyUrl && daten.watchlist.some((w) => !istUS(w.symbol))) {
    box.innerHTML = `<div class="banner">Deutsche Börsen (z.&nbsp;B. Xetra) und Charts brauchen den <a href="#" data-geh="einstellungen">Proxy</a>. US-Werte laufen schon live.</div>`;
  } else {
    box.innerHTML = '';
  }
}

// ---------------- Watchlist ----------------
function zeileHtml(e) {
  return `<li class="zeile" data-symbol="${esc(e.symbol)}">
    <button type="button" class="zeile-haupt" aria-label="${esc(e.name)} öffnen">
      <span class="z-name"><strong>${esc(e.name)}</strong><span class="z-meta">${esc(e.symbol)} · ${esc(e.boerse || boerseAusSymbol(e.symbol))}${e.typ === 'ETF' ? ' · ETF' : ''}</span></span>
      <span class="z-spark"></span>
      <span class="z-kurs"><span class="z-preis">–</span><span class="pill flat">–</span></span>
    </button>
    <span class="z-werkzeug">
      <button type="button" data-tun="hoch" aria-label="Nach oben">▲</button>
      <button type="button" data-tun="runter" aria-label="Nach unten">▼</button>
      <button type="button" data-tun="weg" class="weg" aria-label="${esc(e.name)} entfernen">✕</button>
    </span>
  </li>`;
}

function listeZeichnen() {
  const ul = $('#watchlist');
  ul.innerHTML = daten.watchlist.map(zeileHtml).join('');
  ul.classList.toggle('bearbeiten', ui.bearbeiten);
  $('#liste-leer').hidden = daten.watchlist.length > 0;
  $('#liste-zahl').textContent = daten.watchlist.length ? `${daten.watchlist.length} ${daten.watchlist.length === 1 ? 'Papier' : 'Papiere'}` : '';
  $('#bearbeiten').hidden = !daten.watchlist.length;
  daten.watchlist.forEach((e) => zeileAktualisieren(e.symbol, false));
}

function zeileAktualisieren(symbol, blitzen = true) {
  const li = document.querySelector(`.zeile[data-symbol="${CSS.escape(symbol)}"]`);
  if (!li) return;
  const k = zentrale.kurse.get(symbol);
  const e = eintrag(symbol);
  const preisEl = li.querySelector('.z-preis');
  const pill = li.querySelector('.pill');

  if (!k || !Number.isFinite(k.preis)) {
    const quelle = zentrale.quelleFuer(symbol);
    preisEl.textContent = k?.fehler ? '!' : quelle ? '…' : '–';
    pill.textContent = k?.fehler ? 'Fehler' : quelle ? 'lädt' : 'Proxy nötig';
    pill.className = 'pill flat' + (k?.fehler || !quelle ? ' warn' : '');
    li.title = k?.fehler || (!quelle ? 'Für dieses Papier brauchst du den Proxy (Einstellungen).' : '');
    return;
  }
  li.title = k.fehler ? 'Letzte Abfrage fehlgeschlagen: ' + k.fehler : '';
  const waehrung = k.waehrung || e?.waehrung;
  const alt = preisEl.dataset.wert ? Number(preisEl.dataset.wert) : null;
  preisEl.textContent = fmtPreis(k.preis, waehrung);
  preisEl.dataset.wert = k.preis;
  const pct = k.vortag ? ((k.preis - k.vortag) / k.vortag) * 100 : null;
  pill.textContent = fmtProzent(pct);
  pill.className = 'pill ' + richtung(pct);

  if (blitzen && alt != null && alt !== k.preis) {
    preisEl.classList.remove('blitz-up', 'blitz-down');
    void preisEl.offsetWidth;
    preisEl.classList.add(k.preis > alt ? 'blitz-up' : 'blitz-down');
  }

  // Name/Währung aus der ersten echten Antwort übernehmen
  if (e && k.waehrung && e.waehrung !== k.waehrung) { e.waehrung = k.waehrung; speichernBald(); }
  if (e && k.boerse && k.quelle !== 'demo' && e.boerse !== k.boerse) {
    e.boerse = k.boerse;
    li.querySelector('.z-meta').textContent = `${e.symbol} · ${e.boerse}${e.typ === 'ETF' ? ' · ETF' : ''}`;
    speichernBald();
  }

  const jetzt = Date.now();
  if (!blitzen || jetzt - (ui.sparkZeit.get(symbol) || 0) > 5000) {
    ui.sparkZeit.set(symbol, jetzt);
    li.querySelector('.z-spark').innerHTML = sparkline(zentrale.intraday.get(symbol), k.vortag);
  }
}

const speichernBald = entprellen(speichern, 1000);

function kursAktualisiert(symbol, neuerPreis = false) {
  zeileAktualisieren(symbol);
  const k = zentrale.kurse.get(symbol);
  const e = eintrag(symbol);
  // Alarme nur mit frischen, echten Kursen prüfen (nicht im Demo-Modus, nicht nach Fehlern)
  const ausgeloest = neuerPreis && k?.quelle !== 'demo' ? pruefen(symbol, k, e?.name) : [];
  if (ausgeloest.length) {
    ausgeloest.forEach((a) => toast(`🔔 ${e?.name || symbol}: ${a.richtung === 'ueber' ? 'über' : 'unter'} ${fmtPreis(a.preis, k.waehrung)}`, 6000));
    alarmeZeichnen();
  }
  if (ui.detail === symbol) detailKursZeigen();
}

function hinzufuegen(t) {
  if (eintrag(t.symbol)) {
    toast(`${t.name} ist schon in deiner Watchlist`);
  } else {
    daten.watchlist.push({ symbol: t.symbol, name: t.name, typ: t.typ, boerse: t.boerse || '' });
    speichern();
    listeZeichnen();
    zentrale.setzeSymbole(daten.watchlist.map((x) => x.symbol));
    hinweisZeigen();
    toast(`${t.name} hinzugefügt`);
    if (!zentrale.quelleFuer(t.symbol)) toast('Für dieses Papier brauchst du den Proxy (Einstellungen).', 5000);
  }
  $('#suche-feld').value = '';
  $('#treffer').hidden = true;
}

function entfernen(symbol) {
  daten.watchlist = daten.watchlist.filter((e) => e.symbol !== symbol);
  speichern();
  listeZeichnen();
  zentrale.setzeSymbole(daten.watchlist.map((e) => e.symbol));
  hinweisZeigen();
}

$('#watchlist').addEventListener('click', (ev) => {
  const li = ev.target.closest('.zeile');
  if (!li) return;
  const symbol = li.dataset.symbol;
  const tun = ev.target.closest('[data-tun]')?.dataset.tun;
  const i = daten.watchlist.findIndex((e) => e.symbol === symbol);
  if (tun === 'weg') return entfernen(symbol);
  if (tun === 'hoch' || tun === 'runter') {
    const j = tun === 'hoch' ? i - 1 : i + 1;
    if (j < 0 || j >= daten.watchlist.length) return;
    [daten.watchlist[i], daten.watchlist[j]] = [daten.watchlist[j], daten.watchlist[i]];
    speichern();
    listeZeichnen();
    return;
  }
  if (!ui.bearbeiten) detailOeffnen(symbol);
});

$('#bearbeiten').addEventListener('click', () => {
  ui.bearbeiten = !ui.bearbeiten;
  $('#bearbeiten').textContent = ui.bearbeiten ? 'Fertig' : 'Bearbeiten';
  $('#watchlist').classList.toggle('bearbeiten', ui.bearbeiten);
});

// ---------------- Suche ----------------
let sucheNr = 0;
let letzteTreffer = [];

async function suchen(q) {
  const ul = $('#treffer');
  q = q.trim();
  if (q.length < 1) { ul.hidden = true; return; }
  const nr = ++sucheNr;
  ul.hidden = false;
  ul.innerHTML = '<li class="treffer-info">Suche…</li>';
  let liste = [];
  let fehler = '';
  try { liste = await zentrale.suche(q); } catch (e) { fehler = e.message; }
  if (nr !== sucheNr) return;
  letzteTreffer = liste;
  const direkt = /^[A-Za-z0-9.^\-]{1,15}$/.test(q) && (liste.length === 0 || q.includes('.')) && !liste.some((t) => t.symbol.toUpperCase() === q.toUpperCase());
  let html = liste.map((t, i) => `<li><button type="button" data-i="${i}">
      <span class="t-name"><strong>${esc(t.name)}</strong><span>${esc(t.symbol)}${t.boerse ? ' · ' + esc(t.boerse) : ''} · ${esc(t.typ)}</span></span>
      <span class="t-plus" aria-hidden="true">+</span></button></li>`).join('');
  if (direkt && !demoAktiv()) {
    html += `<li><button type="button" data-direkt="${esc(q.toUpperCase())}"><span class="t-name"><strong>Kürzel „${esc(q.toUpperCase())}“ direkt hinzufügen</strong><span>Falls die Suche es nicht findet</span></span><span class="t-plus" aria-hidden="true">+</span></button></li>`;
  }
  if (!html) html = `<li class="treffer-info">${fehler ? 'Suche fehlgeschlagen: ' + esc(fehler) : 'Nichts gefunden.'}</li>`;
  else if (!daten.einstellungen.proxyUrl && !demoAktiv()) html += '<li class="treffer-info">Ohne Proxy sucht Boersenwatch nur über Finnhub. ISIN-Suche und deutsche Börsen gibt es mit Proxy.</li>';
  ul.innerHTML = html;
}

const suchenBald = entprellen(suchen, 300);
$('#suche-feld').addEventListener('input', (e) => suchenBald(e.target.value));
$('#suche').addEventListener('submit', (e) => {
  e.preventDefault();
  if (letzteTreffer[0]) hinzufuegen(letzteTreffer[0]);
});
$('#treffer').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.direkt) {
    const s = b.dataset.direkt;
    hinzufuegen({ symbol: s, name: s, typ: 'Aktie', boerse: boerseAusSymbol(s) });
  } else {
    hinzufuegen(letzteTreffer[Number(b.dataset.i)]);
  }
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('#suche, #treffer')) $('#treffer').hidden = true;
});

// ---------------- Detail ----------------
function detailOeffnen(symbol, mitVerlauf = true) {
  const e = eintrag(symbol);
  if (!e) return;
  ui.detail = symbol;
  ui.zeitraum = '1T';
  $('#d-name').textContent = e.name;
  $('#d-meta').textContent = `${e.symbol} · ${e.boerse || boerseAusSymbol(e.symbol)}${e.typ ? ' · ' + e.typ : ''}`;
  document.querySelectorAll('.zeitraeume button').forEach((b) => b.setAttribute('aria-selected', b.dataset.z === '1T'));
  const k = zentrale.kurse.get(symbol);
  $('#alarm-preis').value = k?.preis ? String(Number(k.preis.toFixed(2))).replace('.', ',') : '';
  $('#detail').hidden = false;
  document.body.classList.add('detail-offen');
  hintergrundSperren(true);
  if (mitVerlauf) history.pushState({ detail: symbol }, '', '#' + encodeURIComponent(symbol));
  detailKursZeigen();
  chartLaden();
  detailAlarmeZeichnen();
  $('#d-zurueck').focus();
}

function detailSchliessen(zurueck = true) {
  if (!ui.detail) return;
  const symbol = ui.detail;
  ui.detail = null;
  $('#detail').hidden = true;
  document.body.classList.remove('detail-offen');
  hintergrundSperren(false);
  if (zurueck && history.state?.detail) history.back();
  document.querySelector(`.zeile[data-symbol="${CSS.escape(symbol)}"] .zeile-haupt`)?.focus();
}

// Solange das Detail offen ist, bleibt der Rest der Seite für Tastatur und Screenreader gesperrt
function hintergrundSperren(an) {
  document.querySelectorAll('.kopf, main, .unten').forEach((el) => { el.inert = an; });
}

window.addEventListener('popstate', () => {
  const s = decodeURIComponent(location.hash.slice(1));
  if (s && eintrag(s)) detailOeffnen(s, false);
  else detailSchliessen(false);
});
$('#d-zurueck').addEventListener('click', () => detailSchliessen());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.detail) detailSchliessen(); });

let scrubAktiv = false;

function detailKursZeigen() {
  const s = ui.detail;
  const k = zentrale.kurse.get(s);
  const e = eintrag(s);
  const w = k?.waehrung || e?.waehrung;
  if (!scrubAktiv) {
    $('#d-preis').textContent = k && Number.isFinite(k.preis) ? fmtPreis(k.preis, w) : '–';
    const diff = k?.vortag ? k.preis - k.vortag : null;
    const pct = k?.vortag ? (diff / k.vortag) * 100 : null;
    const ae = $('#d-aenderung');
    if (ui.zeitraum !== '1T' && ui.zeitraumAenderung) {
      ae.textContent = ui.zeitraumAenderung.text;
      ae.className = 'd-aenderung ' + richtung(ui.zeitraumAenderung.wert);
    } else {
      ae.textContent = diff != null ? `${fmtDiff(diff, w)}  (${fmtProzent(pct)}) heute` : '';
      ae.className = 'd-aenderung ' + richtung(pct);
    }
  }
  const quelle = { finnhub: 'Finnhub, Echtzeit', yahoo: 'Yahoo über Proxy, ggf. verzögert', demo: 'Demo, simuliert' }[k?.quelle || zentrale.quelleFuer(s)] || 'keine Quelle';
  $('#d-stand').textContent = k?.fehler ? `Fehler: ${k.fehler}` : `Stand ${fmtZeit(k?.zeit)} · ${quelle}`;

  const zeilen = [
    ['Vortag', k?.vortag], ['Eröffnung', k?.eroeffnung], ['Tageshoch', k?.hoch], ['Tagestief', k?.tief],
    ['52W-Hoch', k?.hoch52], ['52W-Tief', k?.tief52]
  ].filter(([, v]) => Number.isFinite(v));
  $('#d-kennzahlen').innerHTML = zeilen.map(([n, v]) => `<div><dt>${n}</dt><dd>${fmtPreis(v, w)}</dd></div>`).join('');

  // 1T-Chart mit neuem Live-Kurs nachziehen (höchstens alle 10 s)
  if (ui.zeitraum === '1T' && Date.now() - (ui.chartZeit || 0) > 10000 && ui.chartDaten) {
    const pkt = zentrale.intraday.get(s);
    const letzter = pkt?.[pkt.length - 1];
    if (letzter && letzter.t > (ui.chartDaten.punkte.at(-1)?.t || 0)) {
      ui.chartDaten.punkte = [...ui.chartDaten.punkte.filter((p) => p.t < letzter.t - 30000), letzter];
      chartMalen();
    }
  }
}

let chartNr = 0;
async function chartLaden() {
  const s = ui.detail;
  const z = ui.zeitraum;
  const nr = ++chartNr;
  const box = $('#d-chart');
  box.innerHTML = '<div class="chart-laden"></div>';
  $('#d-chart-hinweis').textContent = '';
  ui.chartDaten = null;
  ui.zeitraumAenderung = null;
  try {
    const v = await zentrale.verlauf(s, z);
    if (nr !== chartNr) return;
    ui.chartDaten = v;
    chartMalen();
    if (v.nurMitgeschrieben) $('#d-chart-hinweis').textContent = 'Ohne Proxy zeigt der Chart nur die Kurse, die Boersenwatch heute mitgeschrieben hat.';
  } catch (e) {
    if (nr !== chartNr) return;
    box.innerHTML = `<p class="chart-leer">${esc(e.message)}</p>`;
  }
}

function chartMalen() {
  if (!ui.chartDaten || !ui.detail) return;
  ui.chartZeit = Date.now();
  const k = zentrale.kurse.get(ui.detail);
  const w = ui.chartDaten.waehrung || k?.waehrung || eintrag(ui.detail)?.waehrung;
  const r = zeichneChart($('#d-chart'), {
    ...ui.chartDaten,
    vortag: ui.chartDaten.vortag ?? k?.vortag,
    waehrung: w,
    zeitraum: ui.zeitraum,
    beiZeigen: (info) => {
      scrubAktiv = !!info;
      if (!info) return detailKursZeigen();
      $('#d-preis').textContent = fmtPreis(info.preis, w);
      $('#d-aenderung').textContent = `${fmtProzent(info.aenderung)} · ${info.zeit}`;
      $('#d-aenderung').className = 'd-aenderung ' + richtung(info.aenderung);
      if (info.tastatur) $('#chart-ansage').textContent = `${info.zeit}: ${fmtPreis(info.preis, w)}, ${fmtProzent(info.aenderung)}`;
    }
  });
  // Bei längeren Zeiträumen zeigt die Zeile unter dem Preis die Änderung im Zeitraum
  ui.zeitraumAenderung = r && ui.zeitraum !== '1T'
    ? { text: `${r.text} in ${{ '1W': '1 Woche', '1M': '1 Monat', '6M': '6 Monaten', '1J': '1 Jahr', '5J': '5 Jahren' }[ui.zeitraum]}`, wert: r.aenderung }
    : null;
  if (!scrubAktiv) detailKursZeigen();
}

document.querySelector('.zeitraeume').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-z]');
  if (!b) return;
  ui.zeitraum = b.dataset.z;
  document.querySelectorAll('.zeitraeume button').forEach((x) => x.setAttribute('aria-selected', x === b));
  detailKursZeigen();
  chartLaden();
});

new ResizeObserver(entprellen(() => { if (ui.detail) chartMalen(); }, 150)).observe($('#d-chart'));

$('#d-entfernen').addEventListener('click', () => {
  const s = ui.detail;
  const e = eintrag(s);
  if (!confirm(`${e?.name || s} aus der Watchlist entfernen?`)) return;
  detailSchliessen();
  entfernen(s);
});

// ---------------- Alarme ----------------
function alarmHtml(a, mitName) {
  const e = eintrag(a.symbol);
  const w = zentrale.kurse.get(a.symbol)?.waehrung || e?.waehrung;
  const zustand = a.aktiv ? 'aktiv' : a.ausgeloest ? `ausgelöst ${fmtZeit(a.ausgeloest)}${a.ausloesePreis ? ' bei ' + fmtPreis(a.ausloesePreis, w) : ''}` : 'pausiert';
  return `<li class="alarm ${a.aktiv ? '' : 'inaktiv'}" data-id="${a.id}">
    <span class="a-text">${mitName ? `<strong>${esc(e?.name || a.symbol)}</strong>` : ''}
      <span>${a.richtung === 'ueber' ? '↑ steigt über' : '↓ fällt unter'} <b>${fmtPreis(a.preis, w)}</b></span>
      <small>${zustand}</small></span>
    <button type="button" class="knopf-klein" data-a="umschalten">${a.aktiv ? 'Pause' : 'Scharf'}</button>
    <button type="button" class="knopf-klein weg" data-a="loeschen" aria-label="Alarm löschen">✕</button>
  </li>`;
}

function alarmeZeichnen() {
  $('#alarmliste').innerHTML = daten.alarme.map((a) => alarmHtml(a, true)).join('');
  $('#alarme-leer').hidden = daten.alarme.length > 0;
  const aktiv = daten.alarme.filter((a) => a.aktiv).length;
  const z = $('#alarm-zaehler');
  z.hidden = !aktiv;
  z.textContent = aktiv;
  erlaubnisZeigen();
  if (ui.detail) detailAlarmeZeichnen();
}

function detailAlarmeZeichnen() {
  $('#d-alarme').innerHTML = alarmeFuer(ui.detail).map((a) => alarmHtml(a, false)).join('');
}

function erlaubnisZeigen() {
  const st = erlaubnisStatus();
  const box = $('#erlaubnis');
  if (demoAktiv()) {
    box.innerHTML = '<p class="banner demo">Im Demo-Modus lösen Alarme nicht aus, weil die Kurse nur simuliert sind.</p>';
    return;
  }
  if (st === 'granted') box.innerHTML = '<p class="banner ok">Benachrichtigungen sind an.</p>';
  else if (st === 'denied') box.innerHTML = '<p class="banner">Benachrichtigungen sind im Browser blockiert. Alarme erscheinen dann nur als Hinweis in der App. Freigeben kannst du sie in den Website-Einstellungen deines Browsers.</p>';
  else if (st === 'nicht-unterstuetzt') box.innerHTML = '<p class="banner">Dein Browser kann keine Benachrichtigungen. Auf dem iPhone geht das nur, wenn du Boersenwatch zum Home-Bildschirm hinzufügst.</p>';
  else box.innerHTML = '<div class="banner">Damit Alarme dich auch erreichen, wenn du gerade woanders bist: <button type="button" class="knopf" id="erlaubnis-knopf">Benachrichtigungen erlauben</button></div>';
}

document.addEventListener('click', async (e) => {
  if (e.target.id === 'erlaubnis-knopf') {
    await erlaubnisAnfragen();
    erlaubnisZeigen();
    return;
  }
  const b = e.target.closest('[data-a]');
  if (!b) return;
  const id = b.closest('.alarm').dataset.id;
  if (b.dataset.a === 'loeschen') alarmLoeschen(id);
  else alarmUmschalten(id);
  alarmeZeichnen();
});

$('#alarm-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const preis = Number($('#alarm-preis').value.replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(preis) || preis <= 0) { toast('Bitte einen gültigen Kurs eingeben, z. B. 123,45'); return; }
  const richtungWert = $('#alarm-richtung').value;
  const k = zentrale.kurse.get(ui.detail);
  if (k?.preis && ((richtungWert === 'ueber' && k.preis >= preis) || (richtungWert === 'unter' && k.preis <= preis))) {
    if (!confirm('Der aktuelle Kurs erfüllt die Bedingung schon, der Alarm würde sofort auslösen. Trotzdem anlegen?')) return;
  }
  neuerAlarm(ui.detail, richtungWert, preis);
  alarmeZeichnen();
  toast('Alarm angelegt');
  if (erlaubnisStatus() === 'default') await erlaubnisAnfragen();
  if (k && !k.fehler) kursAktualisiert(ui.detail, true); // löst sofort aus, falls die Bedingung schon erfüllt ist
  alarmeZeichnen();
});

// ---------------- Einstellungen ----------------
function einstellungenFuellen() {
  $('#finnhub-key').value = daten.einstellungen.finnhubKey || '';
  $('#proxy-url').value = daten.einstellungen.proxyUrl || '';
  $('#demo-schalter').checked = daten.einstellungen.demo === true;
}

function meldung(id, text, ok) {
  const el = $(id);
  el.textContent = text;
  el.className = 'meldung ' + (ok ? 'ok' : 'fehler');
}

$('#finnhub-zeigen').addEventListener('click', () => {
  const f = $('#finnhub-key');
  f.type = f.type === 'password' ? 'text' : 'password';
});

$('#finnhub-speichern').addEventListener('click', () => {
  daten.einstellungen.finnhubKey = $('#finnhub-key').value.trim();
  if (daten.einstellungen.demo === null || daten.einstellungen.finnhubKey) daten.einstellungen.demo = null;
  speichern();
  einstellungenFuellen();
  einrichten();
  listeZeichnen();
  meldung('#finnhub-meldung', daten.einstellungen.finnhubKey ? 'Gespeichert. US-Kurse laufen jetzt über Finnhub.' : 'Schlüssel entfernt.', true);
});

$('#finnhub-testen').addEventListener('click', async () => {
  const key = $('#finnhub-key').value.trim();
  if (!key) return meldung('#finnhub-meldung', 'Bitte zuerst einen Schlüssel eintragen.', false);
  meldung('#finnhub-meldung', 'Teste…', true);
  try { meldung('#finnhub-meldung', await zentrale.finnhubTesten(key), true); }
  catch (e) { meldung('#finnhub-meldung', e.message, false); }
});

function proxyNormalisieren(url) {
  url = url.trim().replace(/\/+$/, '');
  if (url && !/^https?:\/\//.test(url)) url = 'https://' + url;
  return url;
}

$('#proxy-speichern').addEventListener('click', () => {
  daten.einstellungen.proxyUrl = proxyNormalisieren($('#proxy-url').value);
  speichern();
  einstellungenFuellen();
  einrichten();
  listeZeichnen();
  meldung('#proxy-meldung', daten.einstellungen.proxyUrl ? 'Gespeichert.' : 'Proxy entfernt.', true);
});

$('#proxy-testen').addEventListener('click', async () => {
  const url = proxyNormalisieren($('#proxy-url').value);
  if (!url) return meldung('#proxy-meldung', 'Bitte zuerst die Adresse eintragen.', false);
  meldung('#proxy-meldung', 'Teste…', true);
  try { meldung('#proxy-meldung', await zentrale.proxyTesten(url), true); }
  catch (e) { meldung('#proxy-meldung', 'Klappt nicht: ' + e.message, false); }
});

$('#demo-schalter').addEventListener('change', (e) => {
  daten.einstellungen.demo = e.target.checked ? true : null;
  speichern();
  einrichten();
  listeZeichnen();
});

$('#export').addEventListener('click', () => {
  const blob = new Blob([exportieren()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `boersenwatch-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$('#import').addEventListener('change', async (e) => {
  const datei = e.target.files[0];
  if (!datei) return;
  try {
    importieren(await datei.text());
    einstellungenFuellen();
    einrichten();
    listeZeichnen();
    alarmeZeichnen();
    toast('Import erfolgreich');
  } catch (err) {
    toast('Import fehlgeschlagen: ' + err.message, 5000);
  }
  e.target.value = '';
});

$('#reset').addEventListener('click', () => {
  if (confirm('Watchlist, Alarme und Schlüssel in diesem Browser löschen?')) zuruecksetzen();
});

// ---------------- Navigation ----------------
function ansicht(name) {
  document.querySelectorAll('.ansicht').forEach((s) => { s.hidden = s.id !== 'ansicht-' + name; });
  document.querySelectorAll('.unten button').forEach((b) => {
    if (b.dataset.ansicht === name) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  if (name === 'alarme') alarmeZeichnen();
  if (name === 'einstellungen') einstellungenFuellen();
  window.scrollTo(0, 0);
}

document.querySelector('.unten').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-ansicht]');
  if (b) ansicht(b.dataset.ansicht);
});
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-geh]');
  if (a) { e.preventDefault(); ansicht(a.dataset.geh); }
});
$('#status').addEventListener('click', () => ansicht('einstellungen'));

// ---------------- Toast ----------------
let toastTimer;
function toast(text, ms = 2600) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  t.classList.add('zeigen');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('zeigen'); setTimeout(() => { t.hidden = true; }, 250); }, ms);
}

// ---------------- Start ----------------
einrichten();
listeZeichnen();
alarmeZeichnen();
statusZeigen();

// Direkt auf ein Papier verlinkt (…/#SAP.DE)?
const start = decodeURIComponent(location.hash.slice(1));
if (start && eintrag(start)) {
  history.replaceState(null, '', location.pathname);
  detailOeffnen(start);
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.symbol && eintrag(e.data.symbol)) detailOeffnen(e.data.symbol);
  });
}
