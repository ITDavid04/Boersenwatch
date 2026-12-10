# Proxy einrichten (Cloudflare Worker, gratis, ca. 5 Minuten)

## Wozu?

Finnhub liefert im Gratistarif nur US-Kurse. Für **Xetra, Tradegate & Co.**, für **Charts** und für die **ISIN-Suche** holt Boersenwatch die Daten von Yahoo Finance. Yahoo erlaubt aber keinen direkten Abruf aus dem Browser. Der Proxy ist ein kleines Programm, das die Anfrage stellvertretend weiterreicht. Öffentliche Gratis-Proxys sind inzwischen alle abgeschaltet oder kostenpflichtig, deshalb bekommst du deinen eigenen.

Der Worker leitet nur zwei Arten von Yahoo-Abfragen weiter (Kurs/Chart und Suche) und lehnt alles andere ab.

## Schritte

1. Auf **https://dash.cloudflare.com/sign-up** ein kostenloses Konto anlegen (E-Mail und Passwort, keine Kreditkarte).
2. Im Dashboard links **Compute (Workers)** → **Workers & Pages** öffnen.
3. **Create** → **Start with Hello World!** (bzw. „Create Worker“) wählen.
4. Als Namen `boersenwatch` eintragen und auf **Deploy** klicken.
5. Danach **Edit code** öffnen, den kompletten Beispielcode löschen und den Inhalt von [`worker.js`](worker.js) hineinkopieren.
6. Oben rechts **Deploy** klicken.
7. Die Adresse des Workers kopieren. Sie sieht so aus: `https://boersenwatch.DEINNAME.workers.dev`
8. In Boersenwatch unter **Einstellungen → Proxy-Adresse** einfügen, **Testen**, dann **Speichern**.

Fertig. Der Gratistarif erlaubt 100.000 Abrufe am Tag. Boersenwatch fragt jedes Papier etwa alle 20 Sekunden ab, solange die App offen ist. Bei 10 Papieren und 8 Stunden am Tag sind das rund 15.000 Abrufe.

## Optional: nur deine Seite zulassen

Damit niemand anders deinen Worker benutzt:
Worker → **Settings** → **Variables and Secrets** → **Add**:

| Name | Wert |
|---|---|
| `ERLAUBTE_HERKUNFT` | `https://itdavid04.github.io` |

Mehrere Adressen trennst du mit Komma, z. B. für lokale Tests zusätzlich `http://localhost:8421`.

Danach beantwortet der Worker nur noch Anfragen von deiner Seite, ein direkter Aufruf im Browser-Adressfeld geht dann nicht mehr. Wer es ganz dicht will, legt zusätzlich unter **Security → WAF → Rate limiting rules** eine Regel an (z. B. höchstens 60 Anfragen pro Minute und IP-Adresse), denn den Herkunfts-Header kann ein Skript fälschen.

## Lokal testen ohne Cloudflare

```bash
npm run proxy
```

Dann in Boersenwatch `http://localhost:8787` als Proxy eintragen. Das klappt nur, solange der Rechner läuft, und nur für Boersenwatch auf demselben Rechner.

## Hinweis zu den Daten

Yahoo Finance ist keine offizielle Schnittstelle. Die Kurse sind je nach Börse bis zu 15 Minuten verzögert, und Yahoo kann die Abfrage jederzeit ändern. Dann muss `worker.js` angepasst werden.
