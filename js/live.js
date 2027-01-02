/* Course guidée avec le téléphone seul : étapes, GPS, voix et bips. Rien ne quitte l'appareil. */
(function (root) {
  'use strict';
  const rad = d => d * Math.PI / 180;
  function meters(a, b) {
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(h));
  }
  const clock = v => { v = Math.max(0, Math.floor(v)); const h = Math.floor(v / 3600), m = Math.floor(v % 3600 / 60), s = String(v % 60).padStart(2, '0'); return h ? h + ':' + String(m).padStart(2, '0') + ':' + s : m + ':' + s; };
  const pace = sec => { sec = Math.round(sec); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
  const spoken = sec => { sec = Math.round(sec); const m = Math.floor(sec / 60), s = sec % 60; return m + ' minute' + (m > 1 ? 's' : '') + (s ? ' ' + s : ''); };

  /* Déroulé : répétitions dépliées, numérotées. */
  function flatten(steps, out = [], lap = '') {
    steps.forEach(s => {
      if (s.repeat) for (let i = 0; i < s.repeat; i++) flatten(s.steps, out, (i + 1) + ' sur ' + s.repeat);
      else out.push(lap ? Object.assign({ lap }, s) : s);
    });
    return out;
  }

  /* ---------- Mesures (sans écran, testables) ---------- */
  function create(steps) {
    return { steps, i: 0, spent: 0, elapsed: 0, dist: 0, from: 0, testM: 0, up: 0, ref: null, anchor: null, window: [], track: [], lastAlert: 0, done: false };
  }
  /* Avance le chrono ; renvoie le nombre d'étapes franchies. Un écran resté éteint est rattrapé. */
  function advance(run, dt) {
    let crossed = 0;
    if (run.done) return crossed;
    run.elapsed += dt; run.spent += dt;
    while (!run.done && run.steps[run.i].sec && run.spent >= run.steps[run.i].sec) {
      const over = run.spent - run.steps[run.i].sec;
      next(run); run.spent = run.done ? 0 : over; crossed++;
    }
    return crossed;
  }
  function next(run, delta = 1) {
    const i = Math.max(0, run.i + delta);
    if (delta > 0 && run.steps[run.i].test) run.testM = Math.round(run.dist - run.from);
    run.from = run.dist;
    if (i >= run.steps.length) run.done = true; else run.i = i;
    run.spent = 0; run.lastAlert = 0;
  }
  /* fix : { lat, lon, acc, alt, altAcc, t (s) } */
  function locate(run, fix) {
    if (!(fix.acc <= 35)) return false;
    if (Number.isFinite(fix.alt) && !(fix.altAcc > 20)) {
      if (run.ref === null) run.ref = fix.alt;
      else if (fix.alt - run.ref >= 5) { run.up += fix.alt - run.ref; run.ref = fix.alt; }
      else if (run.ref - fix.alt >= 5) run.ref = fix.alt;
    }
    const from = run.anchor;
    if (!from) { run.anchor = fix; run.track.push([fix.lat, fix.lon]); run.window = [[fix.t, run.dist]]; return true; }
    const d = meters(from, fix), dt = fix.t - from.t;
    if (d >= 4 && dt > 0) {
      if (d / dt <= 9) { run.dist += d; run.track.push([fix.lat, fix.lon]); } // au-delà : saut GPS, on ne compte pas
      run.anchor = fix;
    }
    run.window.push([fix.t, run.dist]);
    while (run.window.length > 2 && fix.t - run.window[0][0] > 20) run.window.shift();
    return true;
  }
  /* Allure des 20 dernières secondes, en s/km. Null à l'arrêt ou sans assez de mesures. */
  function currentPace(run, now) {
    const w = run.window;
    if (w.length < 2) return null;
    const first = w[0], last = w[w.length - 1];
    if (now !== undefined && now - last[0] > 8) return null;
    const t = last[0] - first[0], d = last[1] - first[1];
    if (t < 8 || d < 10) return null;
    const p = t / d * 1000;
    return p <= 900 ? p : null;
  }
  /* 'vite', 'lent' ou null : au plus une alerte toutes les 20 s, après 20 s d'étape. */
  function alertFor(run, now) {
    const s = run.steps[run.i], p = currentPace(run, now);
    if (!s.range || !p || run.spent < 20 || (run.lastAlert && now - run.lastAlert < 20)) return null;
    const side = p < s.range[0] - 3 ? 'vite' : p > s.range[1] + 3 ? 'lent' : null;
    if (side) run.lastAlert = now;
    return side;
  }
  /* Vrai quand l'étape vient de passer une minute entière, sauf dans ses 10 dernières secondes. */
  function paceDue(run, before) {
    const s = run.steps[run.i];
    return before >= 0 && Math.floor(run.spent / 60) > Math.floor(before / 60) && (!s.sec || s.sec - run.spent > 10);
  }
  /* Cadran : le tiers du milieu est la fourchette visée, lent à gauche, vite à droite. */
  function gauge(p, band) {
    const [fast, slow] = band;
    const pos = Math.min(1, Math.max(0, 1 / 3 + (slow - p) / (slow - fast) / 3));
    return { pos, side: p < fast - 3 ? 'vite' : p > slow + 3 ? 'lent' : 'ok' };
  }
  function summary(run) {
    const step = Math.max(1, Math.ceil(run.track.length / 300));
    return {
      ...(run.testM > 0 && { testM: run.testM }),
      min: Math.max(1, Math.round(run.elapsed / 60)), km: Math.round(run.dist / 10) / 100, dplus: Math.round(run.up),
      track: run.track.filter((p, i) => i % step === 0 || i === run.track.length - 1).map(p => [Number(p[0].toFixed(5)), Number(p[1].toFixed(5))])
    };
  }

  const api = { flatten, create, advance, next, locate, currentPace, alertFor, paceDue, gauge, summary, meters };
  if (typeof module !== 'undefined') { module.exports = api; return; }

  /* ---------- Écran ---------- */
  const DIAL = '<div class="dial3"><svg viewBox="0 0 200 112" aria-hidden="true">' +
    [['#3b82f6', 0], ['#2fe08a', 1], ['#ff5a2f', 2]].map(([c, i]) => '<path d="M14 100a86 86 0 01172 0" fill="none" stroke="' + c + '" stroke-width="16" pathLength="300" stroke-dasharray="0 ' + (i * 100 + 1) + ' 98 400"/>').join('') +
    '<g class="needle"><path d="M97 100L100 26L103 100Z" fill="#fff"/><circle cx="100" cy="100" r="7" fill="#fff"/></g></svg>' +
    '<div class="scale3"><span>Lent</span><b class="verdict"></b><span>Vite</span></div></div>';
  const WORDS = { lent: 'Accélère', ok: 'Parfait', vite: 'Ralentis' };
  /* La fourchette des bips si l'étape en a une, sinon 3 % autour de l'allure visée. */
  const bandOf = s => s.range || (s.goal ? [s.goal * 0.97, s.goal * 1.03] : null);
  function paint(host, s, p) {
    const dial = host.querySelector('.dial3'), band = bandOf(s);
    if (!dial) return;
    dial.hidden = !band;
    if (!band) return;
    const g = p ? gauge(p, band) : null;
    dial.querySelector('.needle').style.transform = 'rotate(' + ((g ? g.pos : 0) - 0.5) * 180 + 'deg)';
    dial.classList.toggle('idle', !g);
    const word = dial.querySelector('.verdict');
    word.textContent = g ? WORDS[g.side] : '';
    word.className = 'verdict ' + (g ? g.side : '');
  }
  let live = null, audio = null;
  const now = () => Date.now() / 1000;

  function beep(freq, times = 1) {
    try {
      audio = audio || new AudioContext();
      if (audio.state !== 'running') audio.resume();
      for (let i = 0; i < times; i++) {
        const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + i * 0.25;
        o.frequency.value = freq; g.gain.value = 0.3; o.connect(g).connect(audio.destination);
        o.start(at); o.stop(at + 0.18);
      }
    } catch (err) { /* pas de son : l'écran continue */ }
  }
  function say(text) {
    if (!live || !live.voice || !root.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'fr-FR';
      speechSynthesis.speak(u);
    } catch (err) { /* pas de voix */ }
  }
  const announce = s => say([s.lap && s.type === 'interval' ? 'Répétition ' + s.lap : '', s.name, s.sec ? (s.sec < 60 ? s.sec + ' secondes' : spoken(s.sec)) : '',
    s.goal ? 'à ' + spoken(s.goal) + ' au kilomètre' : s.feel].filter(Boolean).join(', '));

  function lockScreen() {
    if (!live || !navigator.wakeLock) return;
    navigator.wakeLock.request('screen').then(l => { if (live) live.lock = l; else l.release(); }).catch(() => {});
  }
  const onShow = () => { if (document.visibilityState === 'visible') lockScreen(); };

  /* Mode poche : écran noir, appuis ignorés. L'écran reste allumé pour garder le GPS et la voix. */
  function pocket() {
    if (!live || live.shade) return;
    const el = document.createElement('div');
    el.className = 'pocket';
    el.innerHTML = DIAL + '<small>Ton allure</small><b></b><i></i><em></em><span>Mode poche<br>Maintiens le doigt 4 secondes pour revenir</span>';
    let hold = null;
    const release = () => { clearTimeout(hold); el.classList.remove('holding'); };
    el.addEventListener('pointerdown', () => {
      release(); el.classList.add('holding');
      hold = setTimeout(() => { el.remove(); if (live) live.shade = null; }, 2000);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => el.addEventListener(n, release));
    el.addEventListener('contextmenu', ev => ev.preventDefault());
    live.shade = el;
    live.box.appendChild(el);
    draw();
  }

  function stop() {
    if (!live) return;
    clearInterval(live.handle);
    if (live.watch !== null) navigator.geolocation.clearWatch(live.watch);
    if (live.lock) live.lock.release().catch(() => {});
    document.removeEventListener('visibilitychange', onShow);
    if (root.speechSynthesis) speechSynthesis.cancel();
    live = null;
  }

  /* Prépare l'écran et cherche le GPS. Le chrono part au premier « Démarrer ». */
  function open(box, steps, done) {
    stop();
    live = { box, run: create(flatten(steps)), done, state: 'ready', gps: 'wait', voice: true, watch: null, last: now(), armed: 0 };
    if (navigator.geolocation) live.watch = navigator.geolocation.watchPosition(onFix, onError, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
    else live.gps = 'none';
    live.handle = setInterval(tick, 500);
    document.addEventListener('visibilitychange', onShow);
    draw();
  }
  function onFix(p) {
    if (!live) return;
    const c = p.coords, fix = { lat: c.latitude, lon: c.longitude, acc: c.accuracy, alt: c.altitude === null ? NaN : c.altitude, altAcc: c.altitudeAccuracy, t: p.timestamp / 1000 };
    live.gps = fix.acc <= 35 ? 'ok' : 'weak';
    if (live.state === 'running') locate(live.run, fix);
    draw();
  }
  function onError(err) {
    if (!live) return;
    live.gps = err.code === 1 ? 'denied' : 'weak';
    draw();
  }
  function tick() {
    if (!live) return;
    const t = now(), dt = t - live.last;
    live.last = t;
    if (live.state !== 'running') return;
    const run = live.run, s = run.steps[run.i];
    const before = s.sec ? Math.ceil(s.sec - run.spent) : 0;
    if (advance(run, dt)) {
      if (run.done) { beep(1200, 3); say('Séance terminée, bravo.'); live.state = 'over'; }
      else { beep(880, 2); vibrate(); announce(run.steps[run.i]); }
    } else {
      const left = s.sec ? Math.ceil(s.sec - run.spent) : 0;
      if (left !== before && left > 0 && left <= 3) beep(520);
      const side = alertFor(run, t), p = currentPace(run, t);
      const minute = paceDue(run, run.spent - dt);
      if (side) { beep(side === 'vite' ? 1000 : 440, 2); vibrate(); say((p ? 'Allure ' + spoken(p) + '. ' : '') + (side === 'vite' ? 'Un peu trop vite, ralentis.' : 'Un peu trop lent, accélère.')); }
      else if (minute && p) say('Allure ' + spoken(p) + ' au kilomètre.');
    }
    draw();
  }
  const vibrate = () => { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); };

  function toggle() {
    if (!live || live.state === 'over') return;
    if (live.state === 'running') { live.state = 'paused'; live.run.anchor = null; live.run.window = []; }
    else {
      const first = live.state === 'ready';
      live.state = 'running'; live.last = now();
      beep(880);
      if (first) { lockScreen(); announce(live.run.steps[0]); }
    }
    draw();
  }
  function skip(delta) {
    if (!live || live.state === 'ready' || live.state === 'over') return;
    next(live.run, delta);
    if (live.run.done) { live.state = 'over'; beep(1200, 3); } else { beep(880, 2); announce(live.run.steps[live.run.i]); }
    draw();
  }
  function mute() { if (!live) return; live.voice = !live.voice; if (!live.voice && root.speechSynthesis) speechSynthesis.cancel(); draw(); }
  /* Deux appuis pour terminer, pour ne pas couper la séance dans la poche. */
  function finish() {
    if (!live) return;
    if (live.state !== 'over' && Date.now() - live.armed > 4000) { live.armed = Date.now(); return draw(); }
    const { run, done } = live, result = summary(run), started = run.elapsed >= 60;
    stop();
    done(started ? result : null);
  }

  const GPS = { wait: 'Recherche du GPS…', ok: 'GPS prêt', weak: 'GPS faible', denied: 'GPS refusé : autorise la localisation', none: 'Pas de GPS sur cet appareil' };
  function draw() {
    const { box, run, state, gps } = live, s = run.steps[run.i], nxt = run.steps[run.i + 1];
    const armed = Date.now() - live.armed <= 4000;
    const key = [run.i, state, live.voice, armed].join('|');
    if (box.dataset.key !== key) { // les boutons ne sont recréés qu'au changement d'étape ou d'état
      box.dataset.key = key;
      const over = state === 'over';
      box.innerHTML = '<div class="inner"><div class="bar"><span id="lGps"></span><button class="chip" data-act="liveVoice">' + (live.voice ? 'Voix activée' : 'Voix coupée') + '</button></div>' +
        '<div class="segments">' + run.steps.map((_, n) => '<i class="' + (over || n < run.i ? 'done' : n === run.i ? 'now' : '') + '"></i>').join('') + '</div>' +
        '<h3>' + (over ? 'Séance terminée' : s.name) + '</h3><p class="note">' + (over ? 'Beau travail.' : (s.lap ? 'Répétition ' + s.lap + '. ' : '') + (s.note || s.feel || '')) + '</p>' +
        '<div class="liveclock"><b id="lLeft"></b><small>' + (over ? 'temps total' : s.sec ? 'restant sur cette étape' : 'sur cette étape') + '</small></div>' +
        (over ? '' : DIAL) +
        '<div class="livepace"><div><small>Ton allure</small><b id="lPace"></b></div><div><small>' + (over || !s.goal ? 'Effort' : 'Allure visée') + '</small><b>' + (over ? '—' : s.goal ? pace(s.goal) : s.feel) + '</b></div></div>' +
        '<div class="livestats"><div><small>Distance</small><b id="lDist"></b></div><div><small>Temps</small><b id="lTime"></b></div><div><small>Montée</small><b id="lUp"></b></div></div>' +
        '<p class="livehint">' + (state === 'ready' ? 'Ne verrouille pas le téléphone : le GPS et la voix s\'arrêteraient. Pour le ranger, utilise le mode poche.' : over ? '' : nxt ? 'Ensuite : ' + nxt.name : 'Dernière étape') + '</p>' +
        '<div class="livectl">' + (over ? '<button class="btn primary block" data-act="liveFinish">Enregistrer ma séance</button>' :
          state === 'ready' ? '<button class="btn primary block" data-act="liveToggle">Démarrer</button><button class="btn block" data-act="close">Annuler</button>' :
          '<div class="liverow"><button class="btn" data-act="livePrev">Précédente</button><button class="btn primary" data-act="liveToggle">' + (state === 'paused' ? 'Reprendre' : 'Pause') + '</button><button class="btn" data-act="liveSkip">Suivante</button></div>' +
          '<button class="btn block" data-act="livePocket">Mode poche (écran noir)</button>' +
          '<button class="btn block' + (armed ? ' red' : '') + '" data-act="liveFinish">' + (armed ? 'Appuie encore pour terminer' : 'Terminer la séance') + '</button>') + '</div></div>';
      if (live.shade) { if (over) { live.shade.remove(); live.shade = null; } else box.appendChild(live.shade); }
    }
    const p = currentPace(run, now());
    if (live.shade) {
      const q = sel => live.shade.querySelector(sel);
      const now3 = state === 'running' ? p : null, around = bandOf(s);
      q(':scope > b').textContent = now3 ? pace(now3) : '–:––';
      q(':scope > b').className = now3 && around ? gauge(now3, around).side : '';
      paint(live.shade, s, now3);
      q(':scope > i').textContent = (s.goal ? 'Visée ' + pace(s.goal) : s.feel || '') + (state === 'paused' ? ' · en pause' : '');
      q(':scope > em').textContent = clock(run.elapsed) + ' · ' + (run.dist / 1000).toFixed(2).replace('.', ',') + ' km';
    }
    box.querySelector('#lGps').textContent = GPS[gps];
    box.querySelector('#lLeft').textContent = clock(state === 'over' ? run.elapsed : s.sec ? Math.ceil(s.sec - run.spent) : run.spent);
    const shown = state === 'running' ? p : null, band = bandOf(s);
    box.querySelector('#lPace').textContent = shown ? pace(shown) : '–:––';
    box.querySelector('#lPace').className = shown && band ? gauge(shown, band).side : '';
    paint(box.querySelector('.inner'), s, shown);
    box.querySelector('#lDist').textContent = (run.dist / 1000).toFixed(2).replace('.', ',') + ' km';
    box.querySelector('#lTime').textContent = clock(run.elapsed);
    box.querySelector('#lUp').textContent = Math.round(run.up) + ' m';
  }

  root.TrailLive = Object.assign(api, { open, stop, toggle, skip, mute, finish, pocket });
})(this);
