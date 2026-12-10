// Boersenwatch-Proxy als Cloudflare Worker (Gratis-Tarif reicht: 100.000 Abrufe am Tag).
// Er reicht genau zwei Yahoo-Finance-Abfragen an den Browser durch und hängt die
// CORS-Freigabe an, die Yahoo selbst nicht mitschickt:
//
//   GET /chart/<SYMBOL>?range=1d&interval=5m   -> Kurs + Verlauf
//   GET /search?q=<Suchbegriff oder ISIN>      -> Suche
//
// Alles andere wird abgelehnt, damit niemand den Worker als offenen Proxy missbraucht.
// Optional: Variable ERLAUBTE_HERKUNFT setzen (z. B. https://itdavid04.github.io),
// dann antwortet der Worker nur deiner Seite.

const ERLAUBTE_RANGES = new Set(['1d', '5d', '1mo', '3mo', '6mo', '1y', '2y', '5y', '10y', 'ytd', 'max']);
const ERLAUBTE_INTERVALLE = new Set(['1m', '2m', '5m', '15m', '30m', '60m', '90m', '1h', '1d', '5d', '1wk', '1mo']);

function cors(herkunft) {
  return {
    'Access-Control-Allow-Origin': herkunft,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

function antwort(body, status, herkunft, extra = {}) {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors(herkunft), ...extra }
  });
}

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const erlaubt = (env.ERLAUBTE_HERKUNFT || '*').split(',').map((s) => s.trim()).filter(Boolean);
    const herkunft = erlaubt.includes('*') ? '*' : (erlaubt.includes(origin) ? origin : erlaubt[0]);

    // Ist eine Herkunft festgelegt, muss jede Anfrage sie mitschicken. Das hält fremde Websites
    // fern. Gegen Skripte, die den Origin-Header fälschen, hilft das nicht: Dafür in Cloudflare
    // eine Rate-Limiting-Regel anlegen (siehe ANLEITUNG.md).
    if (!erlaubt.includes('*') && !erlaubt.includes(origin)) {
      return antwort('{"fehler":"Herkunft nicht erlaubt"}', 403, herkunft);
    }
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(herkunft) });
    if (request.method !== 'GET') return antwort('{"fehler":"Nur GET"}', 405, herkunft);

    let ziel;
    let cacheSekunden = 15;
    const chart = /^\/chart\/([A-Za-z0-9.^=\-]{1,24})$/.exec(url.pathname);

    if (chart) {
      const range = url.searchParams.get('range') || '1d';
      const interval = url.searchParams.get('interval') || '5m';
      if (!ERLAUBTE_RANGES.has(range) || !ERLAUBTE_INTERVALLE.has(interval)) {
        return antwort('{"fehler":"range oder interval ungültig"}', 400, herkunft);
      }
      ziel = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(chart[1])}?range=${range}&interval=${interval}&includePrePost=false`;
      if (range !== '1d' && range !== '5d') cacheSekunden = 600;
    } else if (url.pathname === '/search') {
      const q = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 60);
      if (!q) return antwort('{"fehler":"q fehlt"}', 400, herkunft);
      ziel = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=12&newsCount=0&listsCount=0`;
      cacheSekunden = 3600;
    } else {
      return antwort('{"fehler":"Unbekannter Pfad. Erlaubt: /chart/<SYMBOL>, /search?q="}', 404, herkunft);
    }

    try {
      const r = await fetch(ziel, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Boersenwatch/1.0)', Accept: 'application/json' },
        cf: { cacheTtl: cacheSekunden, cacheEverything: true }
      });
      const text = await r.text();
      return antwort(text, r.status, herkunft, { 'Cache-Control': `public, max-age=${cacheSekunden}` });
    } catch (e) {
      return antwort(JSON.stringify({ fehler: 'Yahoo nicht erreichbar', detail: String(e) }), 502, herkunft);
    }
  }
};
