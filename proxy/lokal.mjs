// Den Proxy ohne Cloudflare auf dem eigenen Rechner laufen lassen (zum Testen):
//   node proxy/lokal.mjs
// Danach in Boersenwatch unter Einstellungen als Proxy-Adresse eintragen:
//   http://localhost:8787

import http from 'node:http';
import worker from './worker.js';

const PORT = Number(process.env.PORT || 8787);

http.createServer(async (req, res) => {
  const request = new Request(`http://localhost:${PORT}${req.url}`, { method: req.method, headers: req.headers });
  const antwort = await worker.fetch(request, { ERLAUBTE_HERKUNFT: process.env.ERLAUBTE_HERKUNFT || '*' });
  res.writeHead(antwort.status, Object.fromEntries(antwort.headers));
  res.end(Buffer.from(await antwort.arrayBuffer()));
}).listen(PORT, () => console.log(`Boersenwatch-Proxy läuft auf http://localhost:${PORT}`));
