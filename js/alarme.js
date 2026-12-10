// Preisalarme: "über" oder "unter" einem Kurs. Ein Alarm löst einmal aus und ist dann
// erledigt, bis du ihn wieder scharf schaltest.
// Wichtig: Geprüft wird nur, solange Boersenwatch geöffnet ist (auch im Hintergrund-Tab
// bzw. als installierte App im Hintergrund, solange das System sie nicht schlafen legt).
// Für Alarme bei geschlossener App bräuchte es einen eigenen Server.

import { daten, speichern } from './speicher.js';
import { fmtPreis } from './util.js';

export function neuerAlarm(symbol, richtung, preis) {
  daten.alarme.push({ id: crypto.randomUUID(), symbol, richtung, preis, aktiv: true, ausgeloest: null, erstellt: Date.now() });
  speichern();
}

export function alarmLoeschen(id) {
  daten.alarme = daten.alarme.filter((a) => a.id !== id);
  speichern();
}

export function alarmUmschalten(id) {
  const a = daten.alarme.find((x) => x.id === id);
  if (!a) return;
  a.aktiv = !a.aktiv;
  if (a.aktiv) a.ausgeloest = null;
  speichern();
}

export function alarmeFuer(symbol) {
  return daten.alarme.filter((a) => a.symbol === symbol);
}

export function erlaubnisStatus() {
  if (!('Notification' in window)) return 'nicht-unterstuetzt';
  return Notification.permission; // granted | denied | default
}

export async function erlaubnisAnfragen() {
  if (!('Notification' in window)) return 'nicht-unterstuetzt';
  return Notification.requestPermission();
}

// Wird bei jedem neuen Kurs aufgerufen. Gibt die ausgelösten Alarme zurück.
export function pruefen(symbol, kurs, name) {
  if (!kurs || !Number.isFinite(kurs.preis)) return [];
  const ausgeloest = [];
  for (const a of daten.alarme) {
    if (a.symbol !== symbol || !a.aktiv) continue;
    const treffer = a.richtung === 'ueber' ? kurs.preis >= a.preis : kurs.preis <= a.preis;
    if (!treffer) continue;
    a.aktiv = false;
    a.ausgeloest = Date.now();
    a.ausloesePreis = kurs.preis;
    ausgeloest.push(a);
    melden(a, kurs, name);
  }
  if (ausgeloest.length) speichern();
  return ausgeloest;
}

async function melden(a, kurs, name) {
  const titel = `${name || a.symbol} ${a.richtung === 'ueber' ? 'über' : 'unter'} ${fmtPreis(a.preis, kurs.waehrung)}`;
  const text = `Aktueller Kurs: ${fmtPreis(kurs.preis, kurs.waehrung)} (${a.symbol})`;
  if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
  if (erlaubnisStatus() !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const opts = { body: text, tag: 'alarm-' + a.id, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { symbol: a.symbol } };
    if (reg) await reg.showNotification(titel, opts);
    else new Notification(titel, opts);
  } catch {
    // Manche Browser (z. B. Android ohne Service Worker) erlauben nur den Weg über den Service Worker
  }
}
