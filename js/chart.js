// Linienchart als SVG, ohne Fremdbibliothek. Mit Finger oder Maus über den Chart fahren
// zeigt Kurs und Zeitpunkt an dieser Stelle.

import { fmtPreis, fmtProzent } from './util.js';

const NS = 'http://www.w3.org/2000/svg';

function svg(tag, attrs = {}) {
  const e = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  return e;
}

function zeitText(t, zeitraum) {
  const d = new Date(t);
  if (zeitraum === '1T') return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  if (zeitraum === '1W' || zeitraum === '1M') return d.toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

let zaehler = 0;

export function zeichneChart(box, { punkte, vortag, waehrung, zeitraum, beiZeigen }) {
  box.innerHTML = '';
  if (!punkte || punkte.length < 2) {
    box.innerHTML = '<p class="chart-leer">Noch zu wenig Kurse für einen Chart. Lass die App offen, dann wächst er mit.</p>';
    return;
  }

  const breite = Math.max(box.clientWidth, 280);
  const hoehe = Math.max(box.clientHeight, 200);
  const rand = { o: 16, u: 22, l: 0, r: 0 };

  const preise = punkte.map((p) => p.p);
  const basis = zeitraum === '1T' && Number.isFinite(vortag) ? vortag : punkte[0].p;
  let min = Math.min(...preise, ...(zeitraum === '1T' && Number.isFinite(vortag) ? [vortag] : []));
  let max = Math.max(...preise, ...(zeitraum === '1T' && Number.isFinite(vortag) ? [vortag] : []));
  if (max === min) { max += 1; min -= 1; }
  const puffer = (max - min) * 0.08;
  min -= puffer; max += puffer;

  // Die x-Achse läuft über den Index, nicht über die Zeit: so entstehen keine
  // leeren Flächen für Nächte und Wochenenden.
  const x = (i) => rand.l + (i / (punkte.length - 1)) * (breite - rand.l - rand.r);
  const y = (p) => rand.o + (1 - (p - min) / (max - min)) * (hoehe - rand.o - rand.u);

  const letzter = preise[preise.length - 1];
  const farbe = letzter >= basis ? 'var(--up)' : 'var(--down)';
  const id = 'verlauf' + (++zaehler);

  const s = svg('svg', {
    width: breite, height: hoehe, viewBox: `0 0 ${breite} ${hoehe}`, class: 'chart-svg', role: 'img', tabindex: 0,
    'aria-label': `Kursverlauf von ${fmtPreis(punkte[0].p, waehrung)} am ${zeitText(punkte[0].t, zeitraum)} bis ${fmtPreis(letzter, waehrung)} am ${zeitText(punkte[punkte.length - 1].t, zeitraum)}. Mit den Pfeiltasten durch die Kurse gehen.`
  });
  const defs = svg('defs');
  const grad = svg('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
  grad.append(svg('stop', { offset: '0%', 'stop-color': farbe, 'stop-opacity': 0.28 }), svg('stop', { offset: '100%', 'stop-color': farbe, 'stop-opacity': 0 }));
  defs.append(grad);
  s.append(defs);

  // Vortageslinie
  if (zeitraum === '1T' && Number.isFinite(vortag)) {
    const yv = y(vortag);
    s.append(svg('line', { x1: 0, x2: breite, y1: yv, y2: yv, class: 'chart-vortag' }));
    const t = svg('text', { x: breite - 4, y: yv - 5, 'text-anchor': 'end', class: 'chart-label' });
    t.textContent = 'Vortag ' + fmtPreis(vortag, waehrung);
    s.append(t);
  }

  let d = '';
  punkte.forEach((p, i) => { d += (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.p).toFixed(1); });
  const flaeche = d + `L${x(punkte.length - 1).toFixed(1)} ${hoehe - rand.u}L${x(0)} ${hoehe - rand.u}Z`;
  s.append(svg('path', { d: flaeche, fill: `url(#${id})` }));
  s.append(svg('path', { d, fill: 'none', stroke: farbe, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', class: 'chart-linie' }));

  // Zeitachse: Anfang und Ende
  const ta = svg('text', { x: 2, y: hoehe - 6, class: 'chart-label' });
  ta.textContent = zeitText(punkte[0].t, zeitraum);
  const te = svg('text', { x: breite - 2, y: hoehe - 6, 'text-anchor': 'end', class: 'chart-label' });
  te.textContent = zeitText(punkte[punkte.length - 1].t, zeitraum);
  s.append(ta, te);

  // Endpunkt
  s.append(svg('circle', { cx: x(punkte.length - 1), cy: y(letzter), r: 3.5, fill: farbe, class: 'chart-punkt' }));

  // Fadenkreuz
  const kreuz = svg('g', { class: 'chart-kreuz', visibility: 'hidden' });
  const kl = svg('line', { y1: rand.o, y2: hoehe - rand.u });
  const kp = svg('circle', { r: 5, fill: farbe });
  kreuz.append(kl, kp);
  s.append(kreuz);
  box.append(s);

  let aktiv = punkte.length - 1;
  const zeigeIndex = (i, tastatur = false) => {
    aktiv = i;
    const p = punkte[i];
    kreuz.setAttribute('visibility', 'visible');
    kl.setAttribute('x1', x(i)); kl.setAttribute('x2', x(i));
    kp.setAttribute('cx', x(i)); kp.setAttribute('cy', y(p.p));
    beiZeigen?.({ preis: p.p, zeit: zeitText(p.t, zeitraum), aenderung: ((p.p - basis) / basis) * 100, tastatur });
  };
  const zeigen = (clientX) => {
    const r = s.getBoundingClientRect();
    const rel = Math.min(Math.max(clientX - r.left, 0), r.width);
    zeigeIndex(Math.round((rel / r.width) * (punkte.length - 1)));
  };
  const verstecken = () => { kreuz.setAttribute('visibility', 'hidden'); beiZeigen?.(null); };

  s.addEventListener('pointerdown', (e) => { s.setPointerCapture(e.pointerId); zeigen(e.clientX); });
  s.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) zeigen(e.clientX); });
  s.addEventListener('pointerup', verstecken);
  s.addEventListener('pointercancel', verstecken);
  s.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') verstecken(); });

  // Tastatur: Pfeile springen je einen Punkt, Bild auf/ab je ein Zehntel, Pos1/Ende an den Rand
  const schritt = Math.max(1, Math.round(punkte.length / 10));
  s.addEventListener('keydown', (e) => {
    const ziele = { ArrowLeft: aktiv - 1, ArrowRight: aktiv + 1, PageUp: aktiv - schritt, PageDown: aktiv + schritt, Home: 0, End: punkte.length - 1 };
    if (e.key === 'Escape') return verstecken();
    if (!(e.key in ziele)) return;
    e.preventDefault();
    zeigeIndex(Math.min(Math.max(ziele[e.key], 0), punkte.length - 1), true);
  });
  s.addEventListener('blur', verstecken);

  return { basis, aenderung: ((letzter - basis) / basis) * 100, text: fmtProzent(((letzter - basis) / basis) * 100) };
}

// Mini-Chart für die Watchlist
export function sparkline(punkte, vortag) {
  if (!punkte || punkte.length < 2) return '<svg class="spark" viewBox="0 0 64 28" aria-hidden="true"></svg>';
  const w = 64, h = 28;
  const ps = punkte.length > 80 ? punkte.filter((_, i) => i % Math.ceil(punkte.length / 80) === 0 || i === punkte.length - 1) : punkte;
  const werte = ps.map((p) => p.p);
  const basis = Number.isFinite(vortag) ? vortag : werte[0];
  const min = Math.min(...werte, basis), max = Math.max(...werte, basis);
  const sp = max - min || 1;
  const x = (i) => (i / (ps.length - 1)) * w;
  const y = (v) => 2 + (1 - (v - min) / sp) * (h - 4);
  const d = ps.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.p).toFixed(1)).join('');
  const klasse = werte[werte.length - 1] >= basis ? 'up' : 'down';
  return `<svg class="spark ${klasse}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="${w}" y1="${y(basis).toFixed(1)}" y2="${y(basis).toFixed(1)}" class="spark-basis"/><path d="${d}"/></svg>`;
}
