/* Le secret du chaudron : billet à gratter.
   Le contenu du médaillon, le décor d'après et ses couleurs sont chiffrés (AES-GCM) ;
   la clé vit dans le fragment de l'adresse (#...), qui n'est jamais envoyé au serveur. */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const mqReduit = matchMedia('(prefers-reduced-motion: reduce)');
  let reduit = mqReduit.matches;
  if (mqReduit.addEventListener) mqReduit.addEventListener('change', (e) => { reduit = e.matches; });

  // ------------------------------------------------------------ géométrie de la scène (repère 1920x1080 du moteur)
  const SW = 1920, SH = 1080;
  const S1 = SW / 1672;
  const CX = 833 * S1, RIMY = 437 * S1, HW = 215 * S1;
  const MX = 832.5 * S1, MY = 657.5 * S1, MR = 145 * S1;   // médaillon (anneau doré compris)
  const MRC = 162;                                          // couche à gratter : disque crème + bord glissé sous l'anneau
  const FLOOR = 975;
  const DROITE = [[833, 397], [946, 400], [1016, 407], [1066, 418], [1098, 440], [1102, 470], [1102, 560], [1122, 575],
    [1152, 592], [1158, 620], [1152, 660], [1144, 700], [1132, 740], [1100, 780], [1080, 815], [1094, 850],
    [1094, 886], [1000, 899], [833, 899]];
  const SILHOUETTE = DROITE.concat(DROITE.slice().reverse().map(([x, y]) => [1666 - x, y])).map(([x, y]) => [x * S1, y * S1]);
  const POIGNEES = [[1090, 428, 1200, 580], [466, 428, 576, 580]].map((b) => b.map((v) => v * S1));
  // téléphone étroit en portrait : largeur de scène montrée (chaudron, poignées et cristaux),
  // bandes coupées en haut et en bas (cadre doré du décor), effacées dans un ciel et un sol prolongés
  const VISW = 1080, C1 = 105, C2 = 1048, F1 = 170, F2 = 62, PIED = 1022;
  const OR = [238, 178, 60];
  const BLANC = [255, 255, 245];

  const el = {
    scene: $('scene'), decorFin: $('decorFin'), vAmb: $('vAmb'), vFin: $('vFin'), fx: $('fx'), fx2: $('fx2'),
    haut: $('haut'), titre: $('titre'), consigne: $('consigne'), med: $('medaillon'), reponse: $('reponse'),
    feuille: $('feuille'), neutre: $('neutre'), eclair: $('eclair'), revoir: $('revoir'), son: $('son'), voile: $('voile'),
    clavier: $('clavier'), annonce: $('annonce'), cadre: $('cadre'), decor: $('decor'),
    ext: $('ext'), extHaut: $('extHaut'), extBas: $('extBas'),
  };
  const finsExt = Array.from(document.querySelectorAll('#ext .eb'));
  const sonde = document.createElement('div');   // lit la marge de sécurité (encoche) du téléphone
  sonde.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)';
  document.body.appendChild(sonde);
  const cfx = el.fx.getContext('2d');
  const cfx2 = el.fx2.getContext('2d');

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const dens = (a) => 0.92 * (1 - Math.exp(-1.6 * Math.max(0, a)));   // même loi d'opacité que le moteur

  // ------------------------------------------------------------ mise en page : la scène couvre l'écran, médaillon au centre
  const L = { s: 1, ox: 0, oy: 0, vw: 1, vh: 1, dpr: 1, titre: { x0: 0, y0: 0, x1: 0, y1: 0 } };
  let allege = false;             // passe à vrai si le téléphone peine (images trop lentes) : canvas en 1x, moins d'étoiles
  let ema = 0, tPrec = 0, tDer = 0, lentes = 0;
  // teintes du ciel (haut du décor) et du sol (bas du décor), colonne par colonne, médiane : ornements et étincelles écartés
  function teintes(img, y0, y1) {
    const n = 96, h = 16, nb = 16, cv = document.createElement('canvas');
    cv.width = n; cv.height = h;
    const x = cv.getContext('2d', { willReadFrequently: true });
    const k = img.naturalHeight / SH;
    x.drawImage(img, 0, y0 * k, img.naturalWidth, (y1 - y0) * k, 0, 0, n, h);
    const d = x.getImageData(0, 0, n, h).data, arr = [], w = n / nb;
    for (let b = 0; b < nb; b++) {   // 16 bandes de 120 px de scène : médiane par bande, puis lissage léger
      const col = [[], [], []];
      for (let i = b * w; i < (b + 1) * w; i++) for (let j = 0; j < h; j++) for (let c = 0; c < 3; c++) col[c].push(d[(j * n + i) * 4 + c]);
      arr.push(col.map((v) => v.sort((p, q) => p - q)[v.length >> 1]));
    }
    const at = (i) => arr[clamp(i, 0, nb - 1)];
    const lisse = arr.map((c, i) => c.map((v, j) => Math.round((at(i - 2)[j] + 2 * at(i - 1)[j] + 3 * v + 2 * at(i + 1)[j] + at(i + 2)[j]) / 9)));
    return `linear-gradient(to right, ${lisse.map((c, i) => `rgb(${c.join(',')}) ${((i + 0.5) / nb * 100).toFixed(1)}%`).join(', ')})`;
  }
  function poseMasque(n, g) { n.style.webkitMaskImage = n.style.maskImage = g; }
  function peindreExt(img, cls) {
    try {
      el.extHaut.querySelector(cls).style.background = teintes(img, C1 + F1 * 0.45, C1 + F1);
      el.extBas.querySelector(cls).style.background = teintes(img, 1004, 1040);
    } catch (e) { /* image illisible : le fond uni de la page reste */ }
  }
  function miseEnPage() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const portrait = vh >= vw;
    const etroit = portrait && vw < 600;
    const sat = parseFloat(getComputedStyle(sonde).paddingTop) || 0;
    const sab = parseFloat(getComputedStyle(sonde).paddingBottom) || 0;
    let hc = el.consigne.offsetHeight + 6;
    const ratio = (el.titre.naturalHeight && el.titre.naturalWidth) ? el.titre.naturalHeight / el.titre.naturalWidth
      : (+el.titre.getAttribute('height') || 286) / 1100;   // proportions propres de l'image du titre
    let s, ox, oy;
    if (etroit) {
      // scène moins zoomée : chaudron entier et cristaux ; le chaudron descend vers le bas de l'écran
      s = vw / VISW;
      ox = vw / 2 - MX * s;
      const bas = clamp(vh * 0.085, 58, 84) + sab;
      oy = Math.min(vh - bas - C2 * s, vh * 0.75 - MY * s);
    } else {
      const d = portrait ? Math.min(vw * 0.64, vh * 0.4) : Math.min(vw * 0.7, vh * 0.36);
      s = Math.max(d / (2 * MR), vw / SW, vh / SH);
      ox = clamp(vw / 2 - MX * s, vw - SW * s, 0);
      oy = clamp(vh * (portrait ? 0.6 : 0.62) - MY * s, vh - SH * s, 0);
      if (portrait) {
        // place pour le titre et la consigne : on descend le chaudron juste ce qu'il faut (bas du cadre doré coupé)
        const top0 = Math.max(8 + sat, oy + 34 * s);
        const besoin = top0 + Math.min(vw * 0.92, 960 * s) * ratio + hc - (oy + 440 * s - 10);
        if (besoin > 0) oy = Math.min(0, Math.max(oy, Math.min(oy + besoin, vh - PIED * s)));
      }
    }
    document.documentElement.classList.toggle('etroit', etroit);
    Object.assign(L, { s, ox, oy, vw, vh, etroit, dpr: allege ? 1 : Math.min(window.devicePixelRatio || 1, 2) });
    el.scene.style.width = SW + 'px';
    el.scene.style.height = SH + 'px';
    el.scene.style.transform = `translate(${ox}px,${oy}px) scale(${s})`;

    // ciel et sol prolongés, seulement sur téléphone étroit
    el.ext.hidden = !etroit;
    if (etroit) {
      // fondu haut et bas ; petit ornement du cadre sous le chaudron (étoile) effacé
      const g = `linear-gradient(to bottom, transparent ${C1}px, #000 ${C1 + F1}px, #000 ${C2 - F2}px, rgba(0,0,0,.82) ${C2 - 34}px, transparent ${C2}px)`;
      const trou = `radial-gradient(circle 58px at ${CX}px ${C2 - 6}px, transparent 55%, #000 100%)`;
      el.cadre.style.webkitMaskImage = el.cadre.style.maskImage = `${g}, ${trou}`;
      el.cadre.style.webkitMaskComposite = 'source-in';
      el.cadre.style.maskComposite = 'intersect';
      el.cadre.style.clipPath = `inset(${C1 + 2}px 0 ${SH - C2 + 2}px 0)`;   // rien n'est peint hors du fondu (bord d'image)
      const hs = el.extHaut.style, bs = el.extBas.style;
      hs.left = bs.left = ox + 'px';
      hs.width = bs.width = SW * s + 'px';
      hs.top = '0px';
      hs.height = Math.max(0, oy + (C1 + F1) * s + 2) + 'px';   // jusqu'où la scène redevient opaque
      const yb = Math.floor(oy + (C2 - F2) * s - 2);
      bs.top = yb + 'px';
      bs.height = Math.max(0, vh - yb) + 'px';
    } else {
      poseMasque(el.cadre, 'none');
      el.cadre.style.webkitMaskComposite = el.cadre.style.maskComposite = '';
      el.cadre.style.clipPath = '';
    }

    // médaillon : boîte 420x400 de la scène (images 840x800 des vidéos, à l'échelle 4K)
    const mb = el.med.style;
    mb.left = ox + (MX - 210) * s + 'px';
    mb.top = oy + (MY - 200) * s + 'px';
    mb.width = 420 * s + 'px';
    mb.height = 400 * s + 'px';
    const f = el.feuille.style;
    f.left = (210 - MRC) * s + 'px';
    f.top = (200 - MRC) * s + 'px';
    f.width = f.height = 2 * MRC * s + 'px';
    el.med.style.setProperty('--neutre-fs', Math.max(13, Math.round(2 * MRC * s * 0.115)) + 'px');

    // titre doré au-dessus du chaudron, consigne dessous, sans mordre sur le bord du chaudron.
    // Paysage bas (téléphone couché) : titre et consigne dans le ciel libre à gauche du chaudron.
    const colonne = ox + 500 * s - 10;
    const cote = !portrait && vh < 520 && colonne >= 150;
    document.documentElement.classList.toggle('cote', cote);
    el.haut.style.width = cote ? colonne + 'px' : '';
    if (cote) hc = el.consigne.offsetHeight + 6;
    let top = etroit || cote ? 10 + sat : Math.max(8 + sat, oy + 34 * s);
    const bord = cote ? oy + 760 * s - 8 : oy + 440 * s - 10;  // cristaux (côté) ou haut du bord et des poignées, avec une marge
    let w = cote ? colonne * 0.94 : Math.min(vw * 0.92, 960 * s);
    if (top + w * ratio + hc > bord) w = Math.max(150, (bord - hc - top) / ratio);
    if (etroit) top += Math.max(0, (bord - top - w * ratio - hc) * 0.5);   // bloc posé au milieu du ciel
    el.haut.style.top = top + 'px';
    el.titre.style.width = w + 'px';
    const r = el.titre.getBoundingClientRect();
    L.titre = { x0: (r.left - ox) / s, y0: (r.top - oy) / s, x1: (r.right - ox) / s, y1: (r.bottom - oy) / s };

    majVoile();
    for (const c of [el.fx, el.fx2]) {
      c.width = Math.round(vw * L.dpr);
      c.height = Math.round(vh * L.dpr);
    }
    redimFeuille();
  }

  // voile du ciel après la révélation (render_revelation.py : « les feux d'artifice ressortent »),
  // posé sur la partie du ciel réellement visible à l'écran
  function majVoile() {
    if (!H) return;
    const c = H.c.ph, rim = L.oy + (RIMY - 40) * L.s, t = Math.max(0, L.titre.y1 * L.s + L.oy);
    const p1 = clamp(t * 0.6 / Math.max(1, rim) * 100, 0, 40), p2 = clamp(t / Math.max(1, rim) * 100, p1 + 10, 70);
    el.voile.style.height = Math.max(0, rim) + 'px';
    el.voile.style.background = `linear-gradient(to bottom, ${rgb(c, 0.7)} 0%, ${rgb(c, 0.58)} ${p1.toFixed(1)}%, ${rgb(c, 0.4)} ${p2.toFixed(1)}%, ${rgb(c, 0)} 100%)`;
  }
  function enScene(ctx) { ctx.setTransform(L.dpr * L.s, 0, 0, L.dpr * L.s, L.dpr * L.ox, L.dpr * L.oy); }
  function visible() {
    const x0 = -L.ox / L.s, y0 = -L.oy / L.s;
    return { x0, y0, x1: x0 + L.vw / L.s, y1: y0 + L.vh / L.s };
  }

  // ------------------------------------------------------------ sprites du moteur (doux, étoile), colorés et mis en cache
  const SPR = new Map();
  function forme(kind) {
    const n = 64, c = (n - 1) / 2, cv = document.createElement('canvas');
    cv.width = cv.height = n;
    const x2 = cv.getContext('2d'), im = x2.createImageData(n, n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        let a;
        if (kind === 'doux') {
          const r = Math.hypot(i - c, j - c);
          a = Math.exp(-(r * r) / (2 * (n * 0.17) ** 2)) * clamp(1 - r / c, 0, 1);
        } else {
          const x = Math.abs(i - c) / c, y = Math.abs(j - c) / c;
          const bras = clamp(1 - (x * 5 + y), 0, 1) ** 1.5 + clamp(1 - (y * 5 + x), 0, 1) ** 1.5;
          a = Math.min(1, bras + Math.exp(-(x * x + y * y) / 0.02) + Math.exp(-(x * x + y * y) / 0.15) * 0.35);
        }
        const k = (j * n + i) * 4;
        im.data[k] = im.data[k + 1] = im.data[k + 2] = 255;
        im.data[k + 3] = Math.round(a * 255);
      }
    }
    x2.putImageData(im, 0, 0);
    return cv;
  }
  const BASE = {};
  function sprite(kind, col) {
    const key = kind + col.join(',');
    let s = SPR.get(key);
    if (s) return s;
    if (!BASE[kind]) BASE[kind] = forme(kind);
    s = document.createElement('canvas');
    s.width = s.height = 64;
    const x2 = s.getContext('2d');
    x2.drawImage(BASE[kind], 0, 0);
    x2.globalCompositeOperation = 'source-in';
    x2.fillStyle = rgb(col);
    x2.fillRect(0, 0, 64, 64);
    SPR.set(key, s);
    return s;
  }
  // tête d'étoile de feu d'artifice : halo + cœur coloré + point blanc (3 tampons du moteur fusionnés)
  function tete(col) {
    const key = 'tete' + col.join(',');
    let s = SPR.get(key);
    if (s) return s;
    s = document.createElement('canvas');
    s.width = s.height = 64;
    const x2 = s.getContext('2d');
    x2.globalAlpha = dens(0.35); x2.drawImage(sprite('doux', col), 0, 0, 64, 64);
    x2.globalAlpha = dens(1.6); x2.drawImage(sprite('doux', col), 32 - 17, 32 - 17, 34, 34);
    x2.globalAlpha = dens(1.6); x2.drawImage(sprite('doux', [255, 252, 240]), 32 - 7.3, 32 - 7.3, 14.6, 14.6);
    SPR.set(key, s);
    return s;
  }
  function tampon(ctx, spr, x, y, d, a) {
    if (a <= 0.004) return;
    ctx.globalAlpha = Math.min(1, a);
    ctx.drawImage(spr, x - d / 2, y - d / 2, d, d);
  }

  // ------------------------------------------------------------ chiffrement
  const enc = new TextEncoder();
  function b64(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const b = atob(s), u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return u;
  }
  async function lireCle() {
    const h = location.hash.slice(1);
    if (!/^[A-Za-z0-9_-]{43}$/.test(h) || !window.crypto || !crypto.subtle) return null;
    try { return await crypto.subtle.importKey('raw', b64(h), { name: 'AES-GCM' }, false, ['decrypt']); } catch (e) { return null; }
  }
  async function ouvrir(cle, iv, ct, aad) {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, cle, ct));
  }
  async function paquet(cle, nom) {
    const r = await fetch(nom, { cache: 'force-cache' });
    if (!r.ok) throw new Error('fetch ' + nom);
    const b = new Uint8Array(await r.arrayBuffer());
    const p = await ouvrir(cle, b.subarray(0, 12), b.subarray(12), nom);
    const n = p[0] | (p[1] << 8) | (p[2] << 16) | (p[3] << 24);
    const idx = JSON.parse(new TextDecoder().decode(p.subarray(4, 4 + n)));
    const out = {};
    for (const e of idx) out[e.n] = URL.createObjectURL(new Blob([p.subarray(4 + n + e.o, 4 + n + e.o + e.l)], { type: e.t }));
    return out;
  }
  const chargeImg = (img, url) => new Promise((ok, ko) => { img.onload = () => ok(img); img.onerror = ko; img.src = url; });

  // ------------------------------------------------------------ son synthétisé (WebAudio, après un geste)
  let son = true;
  try { son = localStorage.getItem('chaudron-son') !== '0'; } catch (e) { /* stockage indisponible */ }
  const A = { ctx: null, maitre: null, bruit: null, grat: null };
  function audio() {
    if (!A.ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      const ctx = new C();
      A.ctx = ctx;
      A.maitre = ctx.createGain();
      A.maitre.gain.value = son ? 0.6 : 0;
      A.maitre.connect(ctx.destination);
      const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      A.bruit = buf;
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 2900; bp.Q.value = 0.8;
      A.grat = ctx.createGain(); A.grat.gain.value = 0;
      src.connect(bp).connect(A.grat).connect(A.maitre);
      src.start();
    }
    if (A.ctx.state === 'suspended') A.ctx.resume().catch(() => {});
    return A.ctx;
  }
  function sonGrattage(v) {
    if (!A.ctx) return;
    A.grat.gain.setTargetAtTime(Math.min(0.3, v * 0.012), A.ctx.currentTime, 0.035);
  }
  function bouffeeBruit(t, dur, f0, f1, vol, type = 'lowpass') {
    const ctx = A.ctx, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = A.bruit;
    f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(A.maitre);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  function note(t, freq, dur, vol, type = 'triangle') {
    const ctx = A.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(A.maitre); o.start(t); o.stop(t + dur + 0.05);
  }
  function sonRevelation() {
    if (!A.ctx || !son) return;
    const t = A.ctx.currentTime + 0.02;
    bouffeeBruit(t, 0.9, 260, 5200, 0.22, 'bandpass');
    [1046.5, 1318.5, 1568, 2093, 2637].forEach((f, i) => { note(t + 0.18 + i * 0.09, f, 1.6, 0.09); note(t + 0.18 + i * 0.09, f * 2, 0.6, 0.02, 'sine'); });
  }
  function sonFeu(gros, crepite) {
    if (!A.ctx || !son) return;
    const t = A.ctx.currentTime + 0.01;
    bouffeeBruit(t, gros ? 0.9 : 0.6, 1400, 90, gros ? 0.34 : 0.22);
    note(t, 58, 0.35, gros ? 0.16 : 0.1, 'sine');
    if (crepite) for (let i = 0; i < 14; i++) bouffeeBruit(t + 0.7 + Math.random() * 0.9, 0.04, 5000, 2500, 0.05, 'highpass');
  }
  function sonFusee() {
    if (!A.ctx || !son) return;
    bouffeeBruit(A.ctx.currentTime + 0.01, 0.5, 900, 3200, 0.03, 'bandpass');
  }
  function majSon() {
    el.son.setAttribute('aria-pressed', String(son));
    el.son.setAttribute('aria-label', son ? 'Couper le son' : 'Remettre le son');
    if (A.ctx) A.maitre.gain.setTargetAtTime(son ? 0.6 : 0, A.ctx.currentTime, 0.05);
  }
  el.son.addEventListener('click', () => {
    son = !son;
    try { localStorage.setItem('chaudron-son', son ? '1' : '0'); } catch (e) { /* rien */ }
    audio();
    majSon();
  });

  // ------------------------------------------------------------ couche à gratter
  const LIBELLE = 'Médaillon doré à gratter : grattez avec le doigt pour découvrir le secret du chaudron';
  let etat = 'attente';          // attente | gratte | revele | neutre
  let H = null;                   // en-tête déchiffré (textes, couleurs)
  let imgQ = null;
  const fctx = el.feuille.getContext('2d', { willReadFrequently: true });
  let fTaille = 0;

  function graine(n) { let s = n; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  function dessineFeuille() {
    const n = fTaille, c = n / 2, x = fctx;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalCompositeOperation = 'source-over';
    x.globalAlpha = 1;
    x.clearRect(0, 0, n, n);
    x.save();
    x.beginPath(); x.arc(c, c, c, 0, Math.PI * 2); x.clip();
    const g = x.createLinearGradient(0, 0, n * 0.25, n);       // dégradé doré du titre et des chiffres des vidéos
    g.addColorStop(0, 'rgb(255,236,170)'); g.addColorStop(0.45, 'rgb(226,170,66)');
    g.addColorStop(0.62, 'rgb(178,118,36)'); g.addColorStop(1, 'rgb(232,184,92)');
    x.fillStyle = g; x.fillRect(0, 0, n, n);
    const r = graine(7);
    x.lineWidth = Math.max(1, n / 420);
    for (let k = 2; k < c; k += Math.max(1.4, n / 300)) {        // métal brossé circulaire
      x.strokeStyle = r() < 0.5 ? 'rgba(255,248,215,0.10)' : 'rgba(90,52,10,0.08)';
      x.beginPath(); x.arc(c, c, k, 0, Math.PI * 2); x.stroke();
    }
    for (let i = 0; i < n * 3; i++) {                            // paillettes
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * c;
      x.fillStyle = r() < 0.55 ? `rgba(255,250,225,${0.25 + r() * 0.5})` : `rgba(110,64,12,${0.12 + r() * 0.25})`;
      const z = n / 380 * (0.6 + r());
      x.fillRect(c + Math.cos(a) * d, c + Math.sin(a) * d, z, z);
    }
    const h = x.createRadialGradient(c * 0.72, c * 0.5, 0, c * 0.72, c * 0.5, c * 1.25);
    h.addColorStop(0, 'rgba(255,252,230,0.55)'); h.addColorStop(0.45, 'rgba(255,240,200,0.06)'); h.addColorStop(1, 'rgba(80,44,8,0.30)');
    x.fillStyle = h; x.fillRect(0, 0, n, n);
    x.restore();
    x.lineWidth = n * 0.012;
    x.strokeStyle = 'rgba(96,58,16,0.55)';
    x.beginPath(); x.arc(c, c, c - x.lineWidth / 2, 0, Math.PI * 2); x.stroke();
    if (imgQ) {   // question du médaillon des vidéos (840x800 à l'échelle 4K ; disque crème = 4*MRC px)
      const k = n / (4 * MRC);
      x.drawImage(imgQ, c - 420 * k, c - 400 * k, 840 * k, 800 * k);
    }
  }
  function redimFeuille() {
    const n = Math.max(64, Math.round(2 * MRC * L.s * Math.min(window.devicePixelRatio || 1, 2.5)));
    if (n === fTaille) return;
    let old = null;
    if (fTaille && etat === 'gratte') {
      old = document.createElement('canvas'); old.width = old.height = fTaille;
      old.getContext('2d').drawImage(el.feuille, 0, 0);
    }
    el.feuille.width = el.feuille.height = fTaille = n;
    if (old) { fctx.clearRect(0, 0, n, n); fctx.drawImage(old, 0, 0, n, n); } else dessineFeuille();
  }

  const TRAIT = 0.11, SEUIL = 0.73, SEUIL_AIDE = 0.62;   // largeur du trait (part du diamètre), part à gratter
  let effort = 0;                                         // ms de grattage actif cumulées
  const doigts = new Map();
  let dernierCalcul = 0;
  function pos(e) {
    const r = el.feuille.getBoundingClientRect();
    return [(e.clientX - r.left) * fTaille / r.width, (e.clientY - r.top) * fTaille / r.height];
  }
  function trait(a, b) {
    const x = fctx;
    x.globalCompositeOperation = 'destination-out';
    x.globalAlpha = 1;
    x.lineCap = x.lineJoin = 'round';
    x.lineWidth = fTaille * TRAIT;
    x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0] + 0.01, b[1]); x.stroke();
  }
  function poussiere(cx, cy, nb) {   // paillettes d'or arrachées
    if (reduit) return;
    for (let i = 0; i < nb; i++) {
      const a = rnd(0, Math.PI * 2), v = rnd(30, 140);
      parts.push({ t0: maintenant(), L: rnd(0.5, 1.1), x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, d: rnd(6, 13), col: OR });
    }
    lancerBoucle();
  }
  function versScene(px, py) {   // pixels de la feuille -> scène
    const k = (2 * MRC) / fTaille;
    return [MX - MRC + px * k, MY - MRC + py * k];
  }
  el.feuille.addEventListener('pointerdown', (e) => {
    if (etat !== 'gratte') return;
    e.preventDefault();
    audio();
    jouer(el.vAmb);
    try { el.feuille.setPointerCapture(e.pointerId); } catch (er) { /* rien */ }
    const p = pos(e);
    doigts.set(e.pointerId, { p, t: performance.now() });
    trait(p, p);
  });
  el.feuille.addEventListener('pointermove', (e) => {
    const d = doigts.get(e.pointerId);
    if (!d || etat !== 'gratte') return;
    e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    let dist = 0;
    for (const ev of (evs.length ? evs : [e])) {
      const p = pos(ev);
      dist += Math.hypot(p[0] - d.p[0], p[1] - d.p[1]);
      trait(d.p, p);
      d.p = p;
    }
    const now = performance.now();
    if (dist > 0) effort += Math.min(120, now - d.t);
    const v = dist / Math.max(8, now - d.t) * 16 * (400 / fTaille);
    d.t = now;
    sonGrattage(v);
    if (Math.random() < 0.35) { const s = versScene(d.p[0], d.p[1]); poussiere(s[0], s[1], 2); }
    if (now - dernierCalcul > 110) { dernierCalcul = now; verifier(); }
  });
  const fin = (e) => {
    if (!doigts.has(e.pointerId)) return;
    doigts.delete(e.pointerId);
    audio();
    if (!doigts.size) sonGrattage(0);
    if (etat === 'gratte') verifier();
  };
  el.feuille.addEventListener('pointerup', fin);
  el.feuille.addEventListener('pointercancel', fin);
  el.feuille.addEventListener('lostpointercapture', fin);
  // iOS ancien : aucun défilement ni zoom pendant qu'on gratte
  for (const t of ['touchstart', 'touchmove']) el.feuille.addEventListener(t, (e) => { if (etat === 'gratte') e.preventDefault(); }, { passive: false });
  el.feuille.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  function gratte() {   // part grattée du disque
    const n = fTaille, c = n / 2, d = fctx.getImageData(0, 0, n, n).data;
    const pas = Math.max(2, Math.round(n / 160));
    let tot = 0, vu = 0;
    for (let j = 0; j < n; j += pas) {
      for (let i = 0; i < n; i += pas) {
        if ((i - c) ** 2 + (j - c) ** 2 > (c * 0.97) ** 2) continue;
        tot++;
        if (d[(j * n + i) * 4 + 3] < 128) vu++;
      }
    }
    return tot ? vu / tot : 0;
  }
  function verifier() {
    if (etat !== 'gratte') return;
    const p = gratte();
    window.__gratte = p;
    // aide : après un long grattage actif, les trois quarts presque atteints suffisent (tremblement, petit écran)
    if (p >= SEUIL || (p >= SEUIL_AIDE && effort > 20000)) reveler();
  }

  // ------------------------------------------------------------ vidéos
  function jouer(v) {
    if (reduit || !v.src) return;
    const p = v.play();
    if (p && p.catch) p.catch(() => {});
  }
  el.vAmb.addEventListener('playing', () => { if (reduit) { el.vAmb.pause(); return; } el.vAmb.classList.add('joue'); });
  el.vFin.addEventListener('playing', () => { if (etat === 'revele') el.vFin.style.opacity = '1'; });

  // ------------------------------------------------------------ révélation
  let T0 = 0;
  let p2 = null;
  let fin2 = null;
  const maintenant = () => performance.now() / 1000;

  async function reveler() {
    if (etat !== 'gratte') return;
    etat = 'revele';
    doigts.clear();
    sonGrattage(0);
    el.clavier.hidden = true;
    el.feuille.classList.add('fond');
    el.consigne.classList.add('cache');
    for (let i = 0; i < 16; i++) { const a = rnd(0, 6.283), r = rnd(0, MRC); poussiere(MX + Math.cos(a) * r, MY + Math.sin(a) * r, 2); }
    try { fin2 = await p2; } catch (e) { fin2 = null; }
    if (etat !== 'revele') return;
    const C = H.c;
    el.annonce.textContent = H.a;
    el.feuille.setAttribute('aria-label', H.a);
    T0 = maintenant() + 0.25;
    if (fin2) {
      // ciel et sol prolongés : suivent la vague (fondu décalé selon la distance à la potion)
      const tempo = [[0.45, 1.0], [0.55, 0.7]];
      finsExt.forEach((n, i) => {
        n.style.transition = reduit ? 'opacity .6s ease' : `opacity ${tempo[i][1]}s ease ${tempo[i][0]}s`;
        n.style.opacity = '1';
      });
      el.decorFin.style.opacity = '1';
      if (reduit) {
        el.decorFin.style.transition = 'opacity .6s ease';
        masque(el.decorFin, null);
        el.vAmb.pause();
        el.vAmb.classList.remove('joue');
        dessinerFeuxFixes();
      } else {
        el.decorFin.style.transition = 'none';
        masque(el.decorFin, 0);
        masque(el.vFin, 0);
        jouer(el.vFin);
      }
    }
    el.eclair.style.background = rgb(C.pg);
    majVoile();
    el.voile.style.transition = reduit ? 'opacity .6s ease' : 'opacity 2.4s ease .25s';
    el.voile.style.opacity = '1';
    if (!reduit) {
      el.reponse.classList.remove('pulse');
      void el.reponse.offsetWidth;
      setTimeout(() => el.reponse.classList.add('pulse'), 750);
      preparerRevelation();
      lancerBoucle();
    }
    sonRevelation();
    setTimeout(() => { if (etat === 'revele') el.revoir.hidden = false; }, reduit ? 400 : 2600);
  }

  function masque(n, rr) {   // vague : disque qui part de la potion (repère propre à chaque élément)
    if (rr === null) { n.style.webkitMaskImage = n.style.maskImage = ''; return; }   // retour au masque de la feuille de style (bords fondus)
    const dx = n === el.vFin ? 640 : 0;
    const g = `radial-gradient(circle at ${CX - dx}px ${RIMY}px, #000 ${Math.max(0, rr - 240)}px, transparent ${Math.max(1, rr)}px)`;
    n.style.webkitMaskImage = g;
    n.style.maskImage = g;
  }

  // ---------- particules : feux d'artifice (repris de render_revelation.py), éclair, vague, gerbes
  let gerbes = [], etoiles = [], panaches = [], front = [], parts = [], prochain = 0, nGerbe = 0, boucle = 0;

  function dansSilhouette(x, y) {
    let d = false;
    for (let i = 0, j = SILHOUETTE.length - 1; i < SILHOUETTE.length; j = i++) {
      const [xi, yi] = SILHOUETTE[i], [xj, yj] = SILHOUETTE[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) d = !d;
    }
    return d;
  }
  // centre d'une gerbe : dans le ciel visible, loin du médaillon, hors du chaudron. Le titre doré reste au-dessus du canvas :
  // en portrait le ciel est étroit, on y tolère donc des gerbes derrière le titre (son halo le garde lisible).
  function libre(x, y, marge, titre) {
    if (Math.hypot(x - MX, y - MY) < MR * 1.45 + marge) return false;
    const t = L.titre;
    if (titre && x > t.x0 && x < t.x1 && y > t.y0 && y < t.y1) return false;
    for (const [dx, dy] of [[0, 0], [marge * 0.25, 0], [-marge * 0.25, 0], [0, marge * 0.3]]) if (dansSilhouette(x + dx, y + dy)) return false;
    return true;
  }
  function echelle() { const v = visible(); return clamp((v.x1 - v.x0) / 1300, 0.62, 1); }

  function gerbe(t0, src, dst, tl, kind, rad) {
    const C = H.c, n = Math.round(rnd(70, 105) * (allege ? 0.6 : 1));
    const fz = echelle();
    const g = { t0, tl, src, dst, kind, rad, fz, n, ang: [], sp: [], col: [], life: [], tw: [], d: [], boom: false };
    g.ctrl = [(src[0] + dst[0]) / 2, Math.min(src[1], dst[1]) - 110 * fz];
    const a0 = rnd(0, 6.283);
    const ext = kind === 'o' ? C.pb : C.pa;
    for (let q = 0; q < n; q++) {
      const z = rnd(-1, 1);
      let sp = Math.sqrt(1 - z * z) * rnd(0.92, 1);
      const coeur = kind === 'm' && Math.random() < 0.35;
      if (coeur) sp *= 0.45;
      g.ang.push(a0 + (q / n) * 6.283 + (Math.random() - 0.5) * 0.06);
      g.sp.push(sp);
      g.col.push(coeur ? C.pb[(Math.random() * 3) | 0] : ext[(Math.random() * 3) | 0]);
      g.life.push(rnd(1.9, 2.5));
      g.tw.push(rnd(0, 6.283));
      g.d.push(Math.round(rnd(16, 30)));
    }
    g.glow = kind !== 'o' ? C.pa[0] : C.pb[2];
    gerbes.push(g);
    return g;
  }
  function lancerGerbe(t) {
    const fz = echelle(), v = visible();
    const petite = Math.random() < 0.25;
    const rad = (petite ? rnd(130, 165) : rnd(175, 245)) * fz;
    const cote = nGerbe % 2;
    let best = null;
    for (let i = 0; i < 40 && !best; i++) {
      const x = rnd(v.x0 + rad * 0.55, v.x1 - rad * 0.55);
      const y = rnd(v.y0 + rad * 0.55, Math.min(v.y1, FLOOR) - rad * 0.4);
      if ((x < CX) !== (cote === 0) && i < 20) continue;
      if (libre(x, y, rad * 0.62, L.vw > L.vh)) best = [x, y];
    }
    if (!best) best = [cote ? Math.min(v.x1 - 60, CX + 330) : Math.max(v.x0 + 60, CX - 330), Math.max(v.y0 + 120, L.titre.y1 + rad * 0.7)];
    const kinds = ['p', 'o', 'm'];
    gerbe(t, [best[0] + rnd(-70, 70) * fz, v.y1 + 20], best, rnd(0.85, 1.1), kinds[(Math.random() * 3) | 0], rad);
    nGerbe++;
  }

  function preparerRevelation() {
    const C = H.c, fz = echelle();
    gerbes = []; etoiles = []; panaches = []; front = []; nGerbe = 0;
    // salve d'ouverture tirée depuis la potion (6 gerbes, comme la vidéo), points choisis dans la partie visible
    const kinds = ['p', 'o', 'o', 'p', 'm', 'm'];
    for (let k = 0; k < 6; k++) {
      nGerbe = k;
      const rad = rnd(190, 240) * fz;
      const v = visible();
      let best = null;
      for (let i = 0; i < 50 && !best; i++) {
        const x = rnd(v.x0 + rad * 0.5, v.x1 - rad * 0.5), y = rnd(v.y0 + rad * 0.5, Math.min(v.y1, FLOOR) - rad * 0.5);
        if ((x < CX) !== (k % 2 === 0) && i < 25) continue;
        if (libre(x, y, rad * 0.6, L.vw > L.vh)) best = [x, y];
      }
      if (!best) best = [CX + (k % 2 ? 1 : -1) * rnd(120, 300) * fz, Math.max(v.y0 + 100, L.titre.y1 + 80)];
      gerbe(T0 + 0.15 + 0.13 * k, [CX + (best[0] < CX ? -50 : 50), RIMY - 10], best, 0.8, kinds[k], rad);
    }
    nGerbe = 6;
    prochain = T0 + 2.3;
    for (let i = 0; i < 150; i++) {   // étoiles qui jaillissent de la potion
      const cote = i % 2 ? -1 : 1;
      etoiles.push({ b: T0 + 0.1 + rnd(0, 1.0), x0: CX + rnd(-0.8, 0.8) * HW, vy: rnd(220, 420), vx: cote * rnd(30, 260),
        L: rnd(1.8, 3.2), d: rnd(20, 60), ph: rnd(0, 6.283), col: i % 3 ? OR : C.pa[1] });
    }
    for (let i = 0; i < 90; i++) {    // bouffée de la révélation
      const cote = i % 2 ? -1 : 1;
      panaches.push({ b: T0 + rnd(0, 0.7), x0: CX + cote * rnd(0, 0.8) * HW, L: rnd(4.5, 7), vy: rnd(220, 330), curl: rnd(18, 34) * cote,
        amp: rnd(8, 18), w: rnd(0.8, 1.5), ph: rnd(0, 6.283), g: rnd(24, 34), a: rnd(0.16, 0.24), col: C.pc[(Math.random() * 3) | 0] });
    }
    for (let i = 0; i < 84; i++) front.push({ a: (i / 84) * 6.283, j: rnd(0.85, 1.05), d: rnd(24, 56), c: i % 3 ? C.pe : OR });
  }

  function lancerBoucle() { if (!boucle) boucle = requestAnimationFrame(image); }

  function image() {
    boucle = 0;
    const t = maintenant();
    const tr = t - T0;
    // cadence mesurée par secondes pleines ; trois secondes de suite sous 34 images/s -> version allégée
    if (!tPrec || t - tDer > 0.5) { tPrec = t; ema = 0; }   // reprise après une pause : nouvelle fenêtre
    tDer = t;
    ema++;
    if (t - tPrec >= 1) {
      lentes = ema / (t - tPrec) < 34 ? lentes + 1 : 0;
      tPrec = t; ema = 0;
      if (!allege && etat === 'revele' && tr > 1.5 && lentes >= 3) { allege = true; miseEnPage(); }
    }
    let actif = false;

    // fx2 : poussière d'or, éclair, front de la vague, bouffée (au-dessus du médaillon, sans masque)
    cfx2.setTransform(1, 0, 0, 1, 0, 0);
    cfx2.clearRect(0, 0, el.fx2.width, el.fx2.height);
    enScene(cfx2);
    parts = parts.filter((p) => t - p.t0 < p.L);
    for (const p of parts) {
      const a = t - p.t0, k = 1 - a / p.L;
      tampon(cfx2, sprite('etoile', p.col), p.x + p.vx * a, p.y + p.vy * a + 90 * a * a, p.d, 1.3 * k);
    }
    if (parts.length) actif = true;

    if (etat === 'revele' && H && !reduit && T0) {
      const C = H.c;
      actif = true;
      // vague
      const rr = tr <= 0 ? -1 : 1400 * Math.pow(Math.min(tr / 2.2, 1.5), 0.7);
      if (fin2) {
        if (tr > 2.4) {
          if (el.decorFin.style.maskImage || el.decorFin.style.webkitMaskImage) {
            masque(el.decorFin, null); masque(el.vFin, null);
            el.vAmb.pause(); el.vAmb.classList.remove('joue');
          }
        } else { masque(el.decorFin, Math.max(0, rr)); masque(el.vFin, Math.max(0, rr)); }
      }
      // éclair au-dessus de la potion + gerbe de rayons
      const fl = Math.exp(-(((tr - 0.1) / 0.3) ** 2));
      if (fl > 0.01) {
        cfx2.globalCompositeOperation = 'source-over';
        tampon(cfx2, sprite('doux', C.pd), CX, RIMY - 12, 600, dens(1.6 * fl));
        cfx2.save(); cfx2.translate(CX, RIMY - 12); cfx2.scale(1, 210 / 600);
        tampon(cfx2, sprite('doux', C.pd), 0, 0, 640, dens(1.2 * fl));
        cfx2.restore();
        tampon(cfx2, sprite('doux', [255, 250, 235]), CX, RIMY - 25, 360, dens(2.4 * fl));
        const fr = 0.9 * Math.exp(-(((tr - 0.12) / 0.3) ** 2));
        for (let i = 0; i < 13; i++) {
          const th = -1.25 + (2.5 * i) / 12;
          const gr = cfx2.createRadialGradient(CX, RIMY, 0, CX, RIMY, 1300);
          gr.addColorStop(0, rgb(C.pf, Math.min(0.9, fr)));
          gr.addColorStop(0.4, rgb(C.pf, Math.min(0.9, fr) * 0.25));
          gr.addColorStop(1, rgb(C.pf, 0));
          cfx2.fillStyle = gr;
          cfx2.globalAlpha = 1;
          cfx2.beginPath();
          cfx2.moveTo(CX, RIMY);
          cfx2.lineTo(CX + Math.sin(th - 0.035) * 1400, RIMY - Math.cos(th - 0.035) * 1400);
          cfx2.lineTo(CX + Math.sin(th + 0.035) * 1400, RIMY - Math.cos(th + 0.035) * 1400);
          cfx2.closePath(); cfx2.fill();
        }
      }
      // éclair global bref (8 %)
      el.eclair.style.opacity = String(0.08 * Math.exp(-(((tr - 0.1) / 0.14) ** 2)));
      // anneau lumineux et étincelles portés par le front de la vague
      if (rr > 0 && rr < 1400) {
        const kr = 0.42 * (1 - smooth(900, 1350, rr));
        const gr = cfx2.createRadialGradient(CX, RIMY, Math.max(0, rr - 230), CX, RIMY, rr + 90);
        gr.addColorStop(0, rgb(C.pf, 0)); gr.addColorStop(0.62, rgb(C.pf, kr)); gr.addColorStop(1, rgb(C.pf, 0));
        cfx2.globalAlpha = 1; cfx2.fillStyle = gr;
        cfx2.beginPath(); cfx2.arc(CX, RIMY, rr + 90, 0, 6.2832); cfx2.fill();
        const kf = 1.6 * (1 - smooth(950, 1400, rr)) * smooth(0, 0.15, tr);
        for (const f of front) {
          const x = CX + rr * f.j * Math.cos(f.a), y = RIMY + rr * f.j * Math.sin(f.a);
          if (!libre(x, y, 0, true)) continue;
          tampon(cfx2, sprite('etoile', f.c), x, y, f.d, dens(kf));
          tampon(cfx2, sprite('etoile', BLANC), x, y, Math.max(5, f.d / 2), dens(kf * 0.8));
        }
      }
      // bouffée qui monte de la potion
      for (const p of panaches) {
        const a = t - p.b;
        if (a < 0 || a >= p.L) continue;
        const env = smooth(0, 0.1, a) * (1 - smooth(p.L * 0.35, p.L, a));
        const y = RIMY + 4 - p.vy * a + 3.2 * a * a;
        const x = p.x0 + p.curl * a * a + p.amp * (0.3 + 0.35 * a) * Math.sin(p.w * a + p.ph);
        tampon(cfx2, sprite('doux', p.col), x, y, 2 * (18 + p.g * a), dens(p.a * env));
      }

      // fx : feux d'artifice en continu, derrière le chaudron et hors du médaillon
      cfx.setTransform(1, 0, 0, 1, 0, 0);
      cfx.clearRect(0, 0, el.fx.width, el.fx.height);
      enScene(cfx);
      while (t > prochain) {
        lancerGerbe(prochain);
        prochain += L.vh > L.vw ? rnd(0.26, 0.46) : rnd(0.36, 0.62);
        if (nGerbe % 12 === 11) { lancerGerbe(prochain); lancerGerbe(prochain); prochain += 0.5; }
      }
      gerbes = gerbes.filter((g) => t - g.t0 < g.tl + 2.7);
      for (const g of gerbes) dessinerGerbe(cfx, g, t);
      for (const s of etoiles) {
        const a = t - s.b;
        if (a < 0 || a >= s.L) continue;
        const x = s.x0 + s.vx * a, y = RIMY - 10 - s.vy * a + 60 * a * a;
        const k = 2.4 * (0.6 + 0.4 * Math.sin(9 * a + s.ph)) * smooth(0, 0.15, a) * (1 - smooth(s.L * 0.6, s.L, a));
        tampon(cfx, sprite('etoile', s.col), x, y, s.d, dens(k));
        tampon(cfx, sprite('etoile', BLANC), x, y, Math.max(5, s.d / 2), dens(k * 0.9));
      }
      cacher(cfx);
    }
    cfx2.globalAlpha = 1;
    if (actif) lancerBoucle();
  }

  function dessinerGerbe(ctx, g, t) {
    const a = t - g.t0;
    if (a < 0) return;
    const fz = g.fz, G = 46 * fz, k = 1.7;
    ctx.globalCompositeOperation = 'source-over';
    if (a < g.tl) {   // fusée qui monte, traînée dorée
      if (!g.siffle) { g.siffle = true; sonFusee(); }
      for (let j = 6; j >= 0; j--) {
        let u = (a - j * 0.025) / g.tl;
        if (u < 0) continue;
        u = 1 - (1 - u) ** 2;
        const x = (1 - u) ** 2 * g.src[0] + 2 * u * (1 - u) * g.ctrl[0] + u * u * g.dst[0];
        const y = (1 - u) ** 2 * g.src[1] + 2 * u * (1 - u) * g.ctrl[1] + u * u * g.dst[1];
        if (j === 0) {
          tampon(ctx, sprite('etoile', [255, 230, 160]), x, y, 22, dens(1.6));
          tampon(ctx, sprite('etoile', BLANC), x, y, 10, dens(1.4));
        } else tampon(ctx, sprite('doux', OR), x, y, 2 * (7 - 0.6 * j), dens(0.55 * (1 - j / 7)));
      }
      return;
    }
    const ab = a - g.tl;
    if (!g.boom) { g.boom = true; sonFeu(g.rad > 170 * fz, g.kind !== 'p'); }
    const [bx, by] = g.dst;
    tampon(ctx, sprite('doux', g.glow), bx, by + 0.25 * G * ab * ab, 350 * fz,
      dens(0.6 * Math.exp(-ab / 0.22) + 0.16 * Math.max(0, 1 - ab / 2.2)));
    if (ab < 0.12) tampon(ctx, sprite('etoile', [255, 255, 250]), bx, by, 80 * fz, dens(1.4 * (1 - ab / 0.12)));
    const norm = 1 - Math.exp(-k * 1.6);
    const posA = (q, aj) => {
      const r = g.rad * g.sp[q] * (1 - Math.exp(-k * aj)) / norm;
      return [bx + Math.cos(g.ang[q]) * r, by + Math.sin(g.ang[q]) * r + 0.5 * G * aj * aj];
    };
    // traînées : 3 segments par étoile, regroupés par couleur
    const SPAN = 0.32, seg = allege ? [0.66, 0.34] : [0.62, 0.36, 0.16];
    ctx.lineCap = 'round';
    ctx.lineWidth = g.kind === 'o' ? 3.4 : 4.4;
    const parCouleur = new Map();
    for (let q = 0; q < g.n; q++) {
      const f = Math.max(0, 1 - ab / g.life[q]) ** 1.4;
      if (f <= 0.01) continue;
      const key = g.col[q];
      if (!parCouleur.has(key)) parCouleur.set(key, []);
      parCouleur.get(key).push(q);
    }
    const fMoy = Math.max(0, 1 - ab / 2.2) ** 1.4;
    for (const [col, qs] of parCouleur) {
      ctx.strokeStyle = rgb(col);
      for (let s = 0; s < seg.length; s++) {
        const a1 = ab - (SPAN * s) / 3, a2 = ab - (SPAN * (s + 1)) / 3;
        if (a1 <= 0) break;
        ctx.globalAlpha = seg[s] * fMoy;
        ctx.beginPath();
        for (const q of qs) {
          const p1 = posA(q, a1), p2 = posA(q, Math.max(0, a2));
          ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]);
        }
        ctx.stroke();
      }
    }
    for (let q = 0; q < g.n; q++) {
      const L2 = g.life[q];
      let f = Math.max(0, 1 - ab / L2) ** 1.4;
      const tard = ab > L2 * 0.55;
      if (tard) f *= 0.55 + 0.45 * Math.sin(23 * ab + g.tw[q]);
      if (f <= 0.01) continue;
      const [x, y] = posA(q, ab);
      if (g.kind === 'o') tampon(ctx, tete(g.col[q]), x, y, 28, f);
      else {   // palette froide sur ciel froid : tête plus grande + passe additive pour qu'elle ressorte
        tampon(ctx, tete(g.col[q]), x, y, 34, f);
        ctx.globalCompositeOperation = 'lighter';
        tampon(ctx, tete(g.col[q]), x, y, 26, 0.55 * f);
        ctx.globalCompositeOperation = 'source-over';
      }
      if (tard && g.kind !== 'p') tampon(ctx, sprite('etoile', g.col[q]), x, y, g.d[q], dens(0.9 * f));
    }
  }

  function cacher(ctx) {   // les feux passent derrière le chaudron et laissent le médaillon lisible
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    SILHOUETTE.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
    for (const b of POIGNEES) ctx.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]);
    const g = ctx.createRadialGradient(MX, MY, 0, MX, MY, MR * 1.45);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1.15 / 1.45, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(MX, MY, MR * 1.45, 0, 6.2832); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  function dessinerFeuxFixes() {   // repli sans animation : une seule image de feux, immobile
    if (!H) return;
    const C = H.c, fz = echelle(), v = visible();
    cfx.setTransform(1, 0, 0, 1, 0, 0);
    cfx.clearRect(0, 0, el.fx.width, el.fx.height);
    enScene(cfx);
    gerbes = [];
    const kinds = ['p', 'o', 'm', 'p', 'o'];
    for (let k = 0; k < 5; k++) {
      nGerbe = k;
      const rad = rnd(170, 230) * fz;
      let best = null;
      for (let i = 0; i < 60 && !best; i++) {
        const x = rnd(v.x0 + rad * 0.5, v.x1 - rad * 0.5), y = rnd(v.y0 + rad * 0.5, Math.min(v.y1, FLOOR) - rad * 0.5);
        if (libre(x, y, rad * 0.6, L.vw > L.vh)) best = [x, y];
      }
      if (best) gerbe(0, best, best, 0, kinds[k], rad);
    }
    for (const g of gerbes) { g.boom = true; dessinerGerbe(cfx, g, 0.55); }
    cacher(cfx);
    gerbes = [];
    void C;
  }

  // ------------------------------------------------------------ revoir
  function revoir() {
    etat = 'gratte';
    T0 = 0;
    gerbes = []; etoiles = []; panaches = []; front = []; parts = [];
    for (const c of [cfx, cfx2]) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height); }
    el.eclair.style.opacity = '0';
    el.voile.style.transition = 'none';
    el.voile.style.opacity = '0';
    el.decorFin.style.transition = 'none';
    el.decorFin.style.opacity = '0';
    masque(el.decorFin, null);
    el.vFin.pause();
    el.vFin.style.opacity = '0';
    try { el.vFin.currentTime = 0; } catch (e) { /* rien */ }
    jouer(el.vAmb);
    el.reponse.classList.remove('pulse');
    el.feuille.classList.remove('fond');
    el.feuille.setAttribute('aria-label', LIBELLE);
    dessineFeuille();
    el.consigne.classList.remove('cache');
    el.revoir.hidden = true;
    el.clavier.hidden = false;
    el.annonce.textContent = '';
    effort = 0;
    for (const n of finsExt) { n.style.transition = 'none'; n.style.opacity = '0'; }
    window.__gratte = 0;
  }
  el.revoir.addEventListener('click', () => { audio(); revoir(); });
  el.clavier.addEventListener('click', () => { audio(); reveler(); });

  // ------------------------------------------------------------ démarrage
  function neutre(msg) {
    etat = 'neutre';
    el.feuille.hidden = true;
    el.neutre.hidden = false;
    el.consigne.textContent = msg || 'Ce lien semble incomplet : ouvrez le lien exact reçu par message.';
    el.consigne.classList.remove('cache');
    document.documentElement.dataset.etat = 'neutre';
  }

  async function demarrer() {
    miseEnPage();
    if (el.decor.complete && el.decor.naturalWidth) peindreExt(el.decor, '.ea');
    else el.decor.addEventListener('load', () => peindreExt(el.decor, '.ea'), { once: true });
    let attente = 0;
    window.addEventListener('resize', () => { cancelAnimationFrame(attente); attente = requestAnimationFrame(() => { miseEnPage(); if (reduit && etat === 'revele') dessinerFeuxFixes(); }); });
    if (!el.titre.complete) el.titre.addEventListener('load', miseEnPage, { once: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(miseEnPage);
    majSon();
    if (reduit) { el.vAmb.removeAttribute('autoplay'); el.vAmb.pause(); el.vAmb.classList.remove('joue'); }
    jouer(el.vAmb);

    const cle = await lireCle();
    if (!cle) return neutre();
    try {
      const D = JSON.parse(document.getElementById('donnees').textContent);
      H = JSON.parse(new TextDecoder().decode(await ouvrir(cle, b64(D.iv), b64(D.ct), 'en-tete')));
    } catch (e) { H = null; return neutre(); }

    p2 = paquet(cle, 'p2.bin').then((u) => {
      el.decorFin.src = u.fin;
      el.decorFin.decode().then(() => peindreExt(el.decorFin, '.eb')).catch(() => {});
      el.vFin.src = u.vid;
      el.vFin.load();
      return u;
    });
    p2.catch(() => {});
    try {
      const u = await paquet(cle, 'p1.bin');
      imgQ = await chargeImg(new Image(), u.q);
      await chargeImg(el.reponse, u.r);
    } catch (e) {
      return neutre('Le chaudron n’a pas pu s’ouvrir. Rechargez la page.');
    }
    el.reponse.classList.add('pret');
    etat = 'gratte';
    fTaille = 0;
    redimFeuille();
    el.feuille.hidden = false;
    el.clavier.hidden = false;
    const c1 = document.createElement('span'), c2 = document.createElement('span');
    c1.className = 'c1'; c1.textContent = 'Grattez-moi';
    c2.className = 'c2'; c2.textContent = 'Grattez avec le doigt pour découvrir le secret du chaudron';
    el.consigne.replaceChildren(c1, c2);
    miseEnPage();
    document.documentElement.dataset.etat = 'pret';
  }

  window.__chaudron = { etat: () => etat, gratte: () => window.__gratte || 0, gerbes: () => gerbes.length, allege: () => allege, seuil: SEUIL, trait: TRAIT };
  demarrer();
})();
