# Boersenwatch

Aktien und ETFs live verfolgen, gebaut fürs Handy: Watchlist, Charts und Preisalarme, dunkles Design, als App installierbar.

**App öffnen:** https://itdavid04.github.io/Boersenwatch/

## Was sie kann

- **Watchlist** mit Live-Kurs, Tagesveränderung und Mini-Chart. Suche nach Name, Kürzel oder ISIN, Reihenfolge änderbar.
- **Charts** pro Papier für 1 Tag, 1 Woche, 1 Monat, 6 Monate, 1 Jahr und 5 Jahre. Mit dem Finger über den Chart fahren zeigt Kurs und Datum.
- **Preisalarme** („steigt über“ / „fällt unter“) mit Browser-Benachrichtigung.
- **Installierbar** (PWA): Auf dem Handy im Browser-Menü „Zum Startbildschirm hinzufügen“.
- **Demo-Modus** mit simulierten Kursen, solange noch keine Datenquelle eingerichtet ist.

## Datenquellen

| Was | Quelle | Einrichtung |
|---|---|---|
| US-Aktien und US-ETFs, **Echtzeit** | [Finnhub](https://finnhub.io) per WebSocket | Gratis-Schlüssel in den Einstellungen eintragen |
| Xetra, Tradegate & andere Börsen, Charts, ISIN-Suche | Yahoo Finance über deinen eigenen Proxy | [Proxy-Anleitung](proxy/ANLEITUNG.md), ca. 5 Minuten |

Warum zwei Quellen? Finnhub liefert im Gratistarif keine deutschen Börsen und keine historischen Kurse. Yahoo hat beides, lässt sich aber nicht direkt aus dem Browser abfragen, daher der kleine Proxy (Cloudflare Worker, gratis).

Mit nur dem Finnhub-Schlüssel laufen US-Werte live. Der Tageschart zeigt dann die Kurse, die die App seit dem Öffnen mitgeschrieben hat. Mit nur dem Proxy läuft alles, US-Werte aber im 20-Sekunden-Takt statt in Echtzeit. Mit beiden gibt es das Beste aus beidem.

## Datenschutz

Watchlist, Alarme und der Finnhub-Schlüssel liegen **nur im localStorage deines Browsers**. Es gibt keinen eigenen Server und kein Konto. Der Schlüssel steht nicht im Repo, er geht nur an Finnhub selbst.

## Grenzen, ehrlich gesagt

- **Alarme** werden nur geprüft, solange die App offen ist (auch im Hintergrund). Ist sie ganz geschlossen, meldet sie nichts. Dafür bräuchte es einen Server mit Push-Diensten.
- **iPhone:** Benachrichtigungen gibt es nur, wenn Boersenwatch zum Home-Bildschirm hinzugefügt wurde (ab iOS 16.4).
- **Yahoo-Kurse** können je nach Börse bis zu 15 Minuten verzögert sein. Quelle und Uhrzeit stehen in der Detailansicht.
- Keine Anlageberatung.

## Technik

Reines HTML, CSS und JavaScript (ES-Module), ohne Build-Schritt und ohne Fremdbibliotheken. Der Chart ist selbst gezeichnetes SVG.

```
index.html            Oberfläche
css/app.css           Design (dunkel, mobile first)
js/app.js             Oberflächenlogik
js/daten.js           Datenzentrale: wählt pro Papier die Quelle, hält Kurse aktuell
js/quellen/finnhub.js Finnhub (REST + WebSocket)
js/quellen/yahoo.js   Yahoo über Proxy
js/quellen/demo.js    simulierte Kurse
js/chart.js           SVG-Chart und Sparklines
js/alarme.js          Preisalarme und Benachrichtigungen
js/speicher.js        localStorage
sw.js                 Service Worker (Offline-Start, Benachrichtigungs-Klick)
proxy/worker.js       Cloudflare Worker
proxy/lokal.mjs       derselbe Proxy lokal mit Node
```

Lokal starten:

```bash
python3 -m http.server 8421
```

Dann http://localhost:8421 öffnen. Optional den Proxy dazu: `npm run proxy` (Port 8787).

Veröffentlicht wird über GitHub Pages direkt aus `main`.
