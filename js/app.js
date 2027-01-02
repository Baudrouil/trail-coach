/* Interface et persistance. */
(function () {
  'use strict';
  const E = window.TrailEngine, X = window.TrailExport, A = window.TrailArt, C = window.TrailCoach, P = window.TrailPlayer, L = window.TrailLive, num = E.num, icon = A.icon;
  const Account = window.TrailAccount;
  const KEY = 'trail-coach-v1', PHOTOS = 'trail-coach-photos';
  const $ = s => document.querySelector(s);
  const app = $('#app'), dialog = $('#dialog');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let storageOk = true;
  const Cloud = window.TrailCloud;
  let state = load();
  let photos = loadPhotos();
  let tab = 'week';
  let weekOffset = 0;
  let current = null; // semaine affichée
  let wizard = null;  // accueil au premier lancement
  let debriefCtx = null;

  /* ---------- Persistance ---------- */
  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || raw.version !== 1 || !raw.profile) throw new Error('Format non reconnu');
    const s = Object.assign(E.defaultState(new Date()), raw);
    s.profile = Object.assign(E.defaultState(new Date()).profile, raw.profile);
    if (!Array.isArray(s.profile.days)) s.profile.days = [1, 3, 6];
    s.mode = Object.assign({ type: 'entretien', raceDate: '', raceKm: '', raceDplus: '' }, raw.mode);
    s.weeks = raw.weeks && typeof raw.weeks === 'object' ? raw.weeks : {};
    s.journal = Array.isArray(raw.journal) ? raw.journal.filter(e => e && /^\d{4}-\d{2}-\d{2}$/.test(e.date)) : [];
    s.chat = Array.isArray(raw.chat) ? raw.chat.filter(m => m && typeof m.text === 'string').slice(-60) : [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.cycleStart)) s.cycleStart = E.toISO(E.mondayOf(new Date()));
    return s;
  }
  function load() {
    let text = null;
    try { text = localStorage.getItem(KEY); } catch (err) { storageOk = false; }
    if (text) {
      try { return normalize(JSON.parse(text)); }
      catch (err) {
        try { localStorage.setItem(KEY + '-illisible', text); } catch (e2) { storageOk = false; }
      }
    }
    return Object.assign(E.defaultState(new Date()), { chat: [] });
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); storageOk = true; }
    catch (err) { storageOk = false; toast('Sauvegarde impossible : exporte tes données en JSON.'); }
    Cloud.push();
    Account.push();
  }
  function loadPhotos() {
    try { return JSON.parse(localStorage.getItem(PHOTOS) || '[]').filter(p => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p)); }
    catch (err) { return []; }
  }
  function savePhotos() {
    try { localStorage.setItem(PHOTOS, JSON.stringify(photos)); return true; }
    catch (err) { toast('Plus de place pour les photos.'); return false; }
  }
  async function shrink(file) {
    const img = await createImageBitmap(file);
    const ratio = Math.min(1, 900 / img.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * ratio); canvas.height = Math.round(img.height * ratio);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.72);
  }

  /* ---------- Utilitaires ---------- */
  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3000);
  }
  /* Les boîtes de dialogue du navigateur sont bloquées en ligne : la question se pose dans la page. */
  function confirmBox(message, yes) {
    return new Promise(resolve => {
      const d = document.createElement('dialog');
      d.className = 'sheet ask';
      d.innerHTML = '<p></p><button class="btn red block" data-v="1">' + yes + '</button><button class="btn block" data-v="">Annuler</button>';
      d.querySelector('p').textContent = message;
      d.addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) { ev.stopPropagation(); d.close(); resolve(!!b.dataset.v); d.remove(); } });
      d.addEventListener('cancel', () => { resolve(false); d.remove(); });
      document.body.appendChild(d); d.showModal();
    });
  }
  function download(name, data, type) {
    if (Cloud.hosted) {
      /* La page en ligne ne sait pas remettre un .fit seul : il part dans un .zip. */
      if (name.endsWith('.fit')) { data = X.zip([{ name, data }]); name = name.replace(/\.fit$/, '.zip'); }
      Cloud.download(name, data).catch(err => { if (err.code !== 'declined') toast('Téléchargement impossible ici : ouvre la page dans un navigateur.'); });
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copié.'); }
    catch (err) { toast('Copie bloquée : sélectionne le texte à la main.'); }
  }
  function openDialog(html, kind) {
    P.stop(); L.stop();
    dialog.className = kind || 'sheet';
    dialog.innerHTML = html;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  const closeDialog = () => { P.stop(); L.stop(); wizard = null; if (dialog.open) dialog.close(); };
  const todayISO = () => E.toISO(new Date());
  const fmtDate = d => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const longDate = d => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const fmtMin = m => m >= 60 ? Math.floor(m / 60) + 'h' + String(Math.round(m % 60)).padStart(2, '0') : Math.round(m) + 'min';
  const dayDate = s => E.addDays(s.monday || current.monday, s.day);
  const dateOf = s => E.toISO(dayDate(s));
  const opt = (v, label, sel) => '<option value="' + esc(v) + '"' + (String(v) === String(sel) ? ' selected' : '') + '>' + esc(label) + '</option>';
  const field = (name, label, value, attrs) => '<div><label for="f-' + name + '">' + label + '</label><input id="f-' + name + '" name="' + name + '" value="' + esc(value) + '" ' + (attrs || '') + '></div>';
  const select = (name, label, options, sel) => '<div><label for="f-' + name + '">' + label + '</label><select id="f-' + name + '" name="' + name + '">' + options.map(o => opt(o[0], o[1], sel)).join('') + '</select></div>';
  const head = (title, sub, right) => '<div class="head"><div><h2 class="mono">' + title + '</h2>' + (sub ? '<div class="sub">' + sub + '</div>' : '') + '</div>' + (right || '') + '</div>';
  const closeBtn = '<button class="round" data-act="close" aria-label="Fermer">' + icon('close') + '</button>';
  const bar = title => '<div class="top"><h3 class="brand">' + title + '</h3>' + closeBtn + '</div>';
  const metrics = list => '<div class="metrics">' + list.filter(Boolean).map(([k, v]) => '<span><small>' + k + '</small><b>' + v + '</b></span>').join('') + '</div>';

  const entryFor = id => state.journal.find(e => e.sessionId === id);
  const find = id => current.sessions.find(s => s.id === id);
  const currentBump = () => num(state.weeks[current.key]?.mods?.intensity);
  const weekData = () => state.weeks[current.key] || (state.weeks[current.key] = {});
  const coachCtx = () => ({ week: current, state, today: todayISO(), entryFor, alerts: E.alerts(state, new Date()) });

  const STYLE = {
    test: ['bolt', 'var(--red)'],
    long: ['mountain', 'var(--blue)'], hillsShort: ['mountain', 'var(--red)'], hillsLong: ['mountain', 'var(--red)'], hike: ['mountain', 'var(--orange)'],
    vma: ['bolt', 'var(--red)'], threshold: ['bolt', 'var(--orange)'], fartlek: ['bolt', 'var(--orange)'], easy: ['run', 'var(--green)'],
    flat: ['run', 'var(--green)'], recovery: ['run', 'var(--green)'], cross: ['bike', 'var(--green)'], strength: ['dumbbell', 'var(--yellow)'], rest: ['rest', 'var(--muted)']
  };
  const look = s => STYLE[s.kind] || STYLE.easy;
  const isKey = s => s.sport === 'run' && (s.hard || s.kind === 'long');
  const EFFORT_LEVEL = { recover: 0.22, easy: 0.38, drill: 0.45, steady: 0.55, hike: 0.68, threshold: 0.78, vma: 0.93, max: 1 };

  function photo(s, variant) {
    if (photos.length && s.sport !== 'strength') return photos[A.hash(s.id) % photos.length];
    return A.photoFor(s.kind, variant === undefined ? s.id : s.id + variant);
  }

  /* Profil d'intensité réel de la séance : largeur = durée, hauteur = effort. */
  function profile(s, cls) {
    const flat = [];
    const walk = list => list.forEach(x => { if (x.repeat) for (let i = 0; i < x.repeat; i++) walk(x.steps); else flat.push(x); });
    walk(s.steps);
    const total = flat.reduce((a, x) => a + x.sec, 0);
    if (!total) return '';
    let at = 0;
    return '<svg class="' + cls + '" viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden="true">' + flat.map(x => {
      const w = x.sec / total * 300, h = EFFORT_LEVEL[x.effort] * 40;
      const rect = '<rect x="' + at.toFixed(2) + '" y="' + (40 - h).toFixed(1) + '" width="' + Math.max(0.8, w - 0.8).toFixed(2) + '" height="' + h.toFixed(1) + '" fill="' + E.FEEL[x.effort][3] + '"/>';
      at += w;
      return rect;
    }).join('') + '</svg>';
  }

  const coachBubble = m => coachCard(m.who, m.text, m.action ? '<button class="link" data-act="' + m.action.act + '"' + (m.action.id ? ' data-id="' + esc(m.action.id) + '"' : '') + '>' + m.action.label + ' →</button>' : '', 'home');

  /* ---------- Forme (calculée uniquement à partir du journal) ---------- */
  function forme() {
    const now = new Date(), iso = n => E.toISO(E.addDays(now, -n));
    const since = n => state.journal.filter(e => e.date > iso(n) && e.date <= E.toISO(now)).sort((a, b) => a.date.localeCompare(b.date));
    const load7 = list => list.reduce((a, e) => a + num(e.min) * (num(e.rpe) || 5), 0);
    const month = since(28), week = since(7);
    const old = state.journal.some(e => e.date <= iso(21));
    const acwr = old && load7(month) ? load7(week) / (load7(month) / 4) : null;
    const last = month.slice(-3);
    const rpe = last.length ? last.reduce((a, e) => a + num(e.rpe), 0) / last.length : null;
    const pain = week.length ? Math.max(...week.map(e => num(e.pain))) : 0;
    let score = null;
    if (month.length >= 3) {
      const d = month.map(E.drift).filter(v => v !== null).pop() || 0;
      score = 100 - Math.max(0, (acwr || 1) - 1.3) * 60 - Math.max(0, rpe - 6) * 10 - pain * 6 - Math.max(0, d - 5) * 3;
      score = Math.round(Math.min(100, Math.max(30, score)));
    }
    const label = score === null ? 'À découvrir' : score >= 80 ? 'Au top' : score >= 60 ? 'Correct' : 'Lève le pied';
    const text = score === null ? 'Saisis 3 séances et je te dirai chaque matin où tu en es.' : score >= 80 ? 'Belle journée pour t\'entraîner.' : score >= 60 ? 'Ça va, sans forcer plus que prévu.' : 'Ton corps demande du calme.';
    return { score, label, text, acwr, rpe, pain, weekMin: week.reduce((a, e) => a + num(e.min), 0) };
  }
  const fr = (v, d) => v === null ? '–' : v.toFixed(d).replace('.', ',');

  function ring(label, value, frac, color) {
    const c = 2 * Math.PI * 10;
    return '<div class="ring"><svg viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="10" fill="none" stroke="#ffffff22" stroke-width="3.500"/>' +
      '<circle cx="13" cy="13" r="10" fill="none" stroke="' + color + '" stroke-width="3.500" stroke-linecap="round" stroke-dasharray="' + (Math.max(0.02, Math.min(1, frac)) * c) + ' ' + c + '"/></svg>' +
      '<div><small>' + label + '</small><b>' + value + '</b></div></div>';
  }
  function formeCard() {
    const f = forme();
    return '<button class="forme" data-act="goto" data-tab="progress"><div class="score"><span>Forme du jour</span><b>' + (f.score ?? '–') + '</b><strong>' + f.label + '</strong></div><div class="rings">' +
      ring('Charge 7 j', f.weekMin ? fmtMin(f.weekMin) : '–', f.weekMin / Math.max(1, current.totals.min), '#2fe08a') +
      ring('Vs habitude', fr(f.acwr, 2), (f.acwr || 0) / 2, f.acwr > 1.4 ? '#ff3148' : '#2fe08a') +
      ring('Effort récent', fr(f.rpe, 1), (f.rpe || 0) / 10, f.rpe >= 7.5 ? '#ff3148' : '#f0a020') +
      ring('Douleur', state.journal.length ? f.pain + '/10' : '–', f.pain / 10, '#ff3148') + '</div></button>';
  }

  /* Semaines d'affilée avec au moins une séance. */
  function streak() {
    let n = 0, monday = E.mondayOf(new Date());
    if (!E.weekStats(state.journal, monday).count) monday = E.addDays(monday, -7);
    while (E.weekStats(state.journal, monday).count) { n++; monday = E.addDays(monday, -7); }
    return n;
  }

  /* ---------- Courir ---------- */
  /* Projection locale des traces, cadrée dans un rectangle. */
  function tracePaths(tracks, w, h, pad) {
    const all = tracks.flat();
    if (!all.length) return [];
    const k = Math.cos(num(all[0][0]) * Math.PI / 180);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    all.forEach(p => { const x = num(p[1]) * k, y = -num(p[0]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
    const s = Math.min((w - 2 * pad) / Math.max(x1 - x0, 1e-6), (h - 2 * pad) / Math.max(y1 - y0, 1e-6));
    const ox = (w - (x1 - x0) * s) / 2, oy = (h - (y1 - y0) * s) / 2;
    return tracks.map(t => t.map((p, i) => (i ? 'L' : 'M') + (ox + (num(p[1]) * k - x0) * s).toFixed(1) + ' ' + (oy + (-num(p[0]) - y0) * s).toFixed(1)).join(''));
  }

  const dayName = d => d.toLocaleDateString('fr-FR', { weekday: 'long' }) + ' ' + d.getDate();
  const statsRow = list => '<div class="stats">' + list.filter(Boolean).map(([k, v]) => '<span><small>' + k + '</small><b>' + v + '</b></span>').join('') + '</div>';
  const km1 = v => String(Math.round(v * 10) / 10).replace('.', ',');

  /* ---------- Replanifier : les 7 jours, une séance se glisse d'un jour à l'autre ---------- */
  function openReorder() {
    const today = todayISO();
    const rows = E.DAY_NAMES.map((name, i) => {
      const date = E.addDays(current.monday, i), iso = E.toISO(date);
      const cards = current.sessions.filter(s => s.day === i && s.sport !== 'rest').map(s => {
        const done = !!entryFor(s.id);
        return '<div class="rs' + (done ? ' done' : '') + '" data-id="' + esc(s.id) + '"' + (done ? '' : ' tabindex="0" aria-label="' + esc(title(s)) + ', flèches haut et bas pour déplacer"') + '>' +
          '<span class="badge hex" style="--c:' + look(s)[1] + '">' + icon(look(s)[0]) + '</span>' + (done ? '<i class="tick">' + icon('check') + '</i>' : '') +
          '<div><b>' + esc(title(s)) + '</b><small>' + fmtMin(s.min) + (s.km ? ' – ' + km1(s.km) + ' km' : '') + '</small></div>' + (done ? '' : '<span class="grip" aria-hidden="true"></span>') + '</div>';
      }).join('');
      return '<div class="rrow' + (iso < today ? ' past' : iso === today ? ' now' : '') + '" data-day="' + i + '"><div class="rday"><small>' + name + '.</small><b>' + date.getDate() + '</b></div><div class="rslot">' + cards + '</div></div>';
    }).join('');
    openDialog('<div class="replan"><div class="rhead"><h2>Replanifier</h2><button class="round" data-act="close" aria-label="Fermer">' + icon('close') + '</button></div>' +
      '<p class="rhint"><span aria-hidden="true">↑↓</span>Appuie et maintiens un entraînement, puis fais-le glisser pour le repositionner.</p>' + rows +
      '<div class="rsave"><button class="btn red block" data-act="saveOrder">Enregistrer</button></div></div>', 'full flush');
  }

  function saveOrder() {
    const days = Object.assign({}, weekData().days);
    dialog.querySelectorAll('.rrow').forEach(row => row.querySelectorAll('.rs:not(.done)').forEach(el => { days[el.dataset.id] = Number(row.dataset.day); }));
    weekData().days = days;
    save(); closeDialog(); render(); toast('Semaine réorganisée.');
  }

  /* Glisser-déposer au doigt ou à la souris. La poignée réagit tout de suite, le reste après un appui maintenu. */
  let drag = null;
  const rowAt = y => [...dialog.querySelectorAll('.rrow:not(.past)')].find(r => { const b = r.getBoundingClientRect(); return y >= b.top && y < b.bottom; });
  function lift() {
    if (!drag) return;
    drag.on = true;
    drag.el.classList.add('lifted');
    if (navigator.vibrate) navigator.vibrate(15);
  }
  function drop(cancel) {
    if (!drag) return;
    clearTimeout(drag.timer);
    const row = dialog.querySelector('.rrow.over');
    if (row) row.classList.remove('over');
    if (drag.on && row && !cancel) row.querySelector('.rslot').appendChild(drag.el);
    drag.el.classList.remove('lifted');
    drag.el.style.transform = '';
    drag = null;
  }
  document.addEventListener('pointerdown', ev => {
    const el = ev.target.closest && ev.target.closest('.rs:not(.done)');
    if (!el || ev.button > 0) return;
    drag = { el, x: ev.clientX, y: ev.clientY, id: ev.pointerId, on: false, scroll: dialog.scrollTop };
    if (ev.target.closest('.grip')) lift();
    else drag.timer = setTimeout(lift, 220);
  });
  document.addEventListener('pointermove', ev => {
    if (!drag || ev.pointerId !== drag.id) return;
    if (!drag.on) { if (Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) > 8) drop(true); return; }
    if (ev.clientY > innerHeight - 110) dialog.scrollTop += 9;
    else if (ev.clientY < 90) dialog.scrollTop -= 9;
    drag.el.style.transform = 'translateY(' + (ev.clientY - drag.y + dialog.scrollTop - drag.scroll) + 'px) scale(1.02)';
    const row = rowAt(ev.clientY), old = dialog.querySelector('.rrow.over');
    if (old !== row) { if (old) old.classList.remove('over'); if (row) row.classList.add('over'); }
  });
  document.addEventListener('pointerup', () => drop(false));
  document.addEventListener('pointercancel', () => drop(true));
  document.addEventListener('touchmove', ev => { if (drag && drag.on) ev.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', ev => { if (ev.target.closest && ev.target.closest('.rs')) ev.preventDefault(); });
  document.addEventListener('keydown', ev => {
    const el = ev.target.closest && ev.target.closest('.rs:not(.done)');
    const step = ev.key === 'ArrowUp' ? -1 : ev.key === 'ArrowDown' ? 1 : 0;
    if (!el || !step) return;
    ev.preventDefault();
    const rows = [...dialog.querySelectorAll('.rrow:not(.past)')], at = rows.indexOf(el.closest('.rrow'));
    const to = rows[at < 0 ? 0 : at + step];
    if (to) { to.querySelector('.rslot').appendChild(el); el.focus(); }
  });

  function card(s) {
    const done = entryFor(s.id), date = dateOf(s), today = date === todayISO() && !done, color = look(s)[1];
    const km = done && num(done.km);
    const stats = done
      ? [['Durée', fmtMin(num(done.min))], km && ['Distance', km1(km) + ' km'], km && ['Allure', E.fmtPace(num(done.min) * 60 / km)]]
      : s.sport === 'rest' ? [] : [['Durée', fmtMin(s.min)], s.km && ['Distance', km1(s.km) + ' km'], s.dplus && ['Dénivelé', '~' + s.dplus + ' m']];
    let bg = '<img class="mapbg" alt="" loading="lazy" src="' + photo(s) + '">';
    if (done && done.track && done.track.length > 1) bg += '<svg class="route" viewBox="0 0 150 200" aria-hidden="true"><path d="' + tracePaths([done.track], 150, 200, 10)[0] + '"/></svg>';
    return '<div class="wcard' + (today ? ' today' : '') + (done ? ' done' : '') + '" role="button" tabindex="0" data-act="open" data-id="' + esc(s.id) + '">' + bg +
      '<span class="badge hex" style="--c:' + color + '">' + icon(look(s)[0]) + '</span>' + (done ? '<span class="checkmark">' + icon('check') + '</span>' : '') +
      '<div class="dateline">' + (today ? '<b class="today">Aujourd\'hui</b>' : '<b>' + dayName(dayDate(s)) + '</b>') + (isKey(s) && !today ? '<em>Séance clé</em>' : '') + '</div>' +
      '<h2><span>' + esc(title(s)) + '</span></h2>' + statsRow(stats) +
      '<div class="cardfoot"><button data-act="about" data-id="' + esc(s.id) + '" aria-label="En parler au coach">' + icon('chat') + '</button>' + (done ? '<span class="effort">' + C.rpeLabel(num(done.rpe)) + '</span>' : '') + '</div></div>';
  }

  function topBar() {
    const n = streak();
    return '<div class="topbar"><div class="top"><div class="brand">' + A.LOGO + '<span>TRAIL COACH' + (firstName() ? '<small>Le programme de ' + esc(firstName()) + '</small>' : '') + '</span></div>' +
      '<button class="round" data-act="runner" aria-label="Ma carte coureur">' + icon('radar') + '</button>' +
      '<button class="round flame" data-act="streak" aria-label="' + n + ' semaines d\'affilée">' + icon('flame') + '<b>' + n + '</b></button></div><div class="pills">' +
      '<button class="pill" data-act="manage">' + icon('clock') + 'Gérer mon plan</button>' +
      '<button class="pill" data-act="renfo">' + icon('dumbbell') + 'Fitness</button>' +
      '<button class="pill" data-act="fuelInfo">' + icon('bottle') + 'Nutrition</button>' +
      '<button class="pill" data-act="watchGuide">' + icon('watch') + 'Ma montre</button></div></div>';
  }

  /* Anneau de la semaine : avancement réel ; tant que rien n'est fait, un petit départ lumineux. */
  function weekRing(done, planned, started) {
    const ratio = planned ? Math.min(1, done / planned) : 0;
    const text = done + ' séance(s) sur ' + planned;
    if (ratio >= 1) return '<span class="wring full" role="img" aria-label="' + text + '">' + icon('check') + '</span>';
    if (!started) return '<span class="wring later" role="img" aria-label="' + text + '"></span>';
    return '<span class="wring' + (ratio ? '' : ' idle') + '" style="--p:' + Math.round((ratio || 0.14) * 100) + '" role="img" aria-label="' + text + '"><i></i></span>';
  }

  function weekChips() {
    const monday = E.mondayOf(new Date());
    const offsets = [0, 1];
    if (!offsets.includes(weekOffset)) offsets.push(weekOffset);
    return '<div class="weeks">' + offsets.sort((x, y) => x - y).map(o => {
      const m = E.addDays(monday, 7 * o), st = E.weekStats(state.journal, m);
      const label = o === 0 ? 'Ma semaine' : m.getDate() + '–' + fmtDate(E.addDays(m, 6));
      const planned = E.generateWeek(state, m).sessions.filter(s => s.sport !== 'rest').length;
      return '<button class="wchip' + (o === weekOffset ? ' on' : '') + '" data-act="jump" data-offset="' + o + '">' + weekRing(st.count, planned, o <= 0) + label + '</button>';
    }).join('') + '</div>';
  }

  function untilMonday() {
    const now = new Date(), next = E.addDays(E.mondayOf(now), 7); next.setHours(0, 0, 0, 0);
    const s = Math.max(0, Math.floor((next - now) / 1000));
    return [[Math.floor(s / 86400), 'Jours'], [Math.floor(s % 86400 / 3600), 'Hrs'], [Math.floor(s % 3600 / 60), 'Mins'], [s % 60, 'Secs']]
      .map(([v, l]) => '<span><i>' + String(v).padStart(2, '0').split('').join('</i><i>') + '</i><small>' + l + '</small></span>').join('');
  }

  const weekTitle = (w, right) => '<div class="weektitle"><div><h2>' + esc(w.testWeek ? 'Test Week' : E.THEMES[w.theme]) + '</h2><span><i></i>' + fmtMin(w.totals.min) + (w.totals.km ? ' – ' + Math.round(w.totals.km) + ' km' : '') + ' · ' + Math.round(w.totals.dplus) + ' m D+</span></div>' + (right || '') + '</div>';

  function viewWeek() {
    const w = current, mods = state.weeks[w.key]?.mods || {};
    let html = topBar() + weekChips();
    if (!storageOk) html += '<div class="notice">Le navigateur bloque la sauvegarde locale : exporte tes données avant de fermer.</div>';
    let week = weekTitle(w, '<button class="pill" data-act="reorder">' + icon('calendar') + 'Replanifier</button>');
    if (w.notes.length) week += '<div class="notice">' + w.notes.map(esc).join('<br>') + (Object.keys(mods).length ? '<button class="link" data-act="reset">Annuler les adaptations</button>' : '') + '</div>';
    const sp = weekOffset === 0 && E.suggestPace(state);
    if (sp) week += '<div class="card pacecard"><small>Nouvelle allure proposée</small><b>' + sp.pace + ' /km sur 10 km</b><p>' + esc(sp.why) +
      ' Tes footings et tes blocs rapides suivront. Les efforts très courts restent calés sur ta VMA.</p>' +
      '<button class="btn red" data-act="paceOk">Mettre à jour</button><button class="btn" data-act="paceNo">Garder la mienne</button></div>';
    const since = state.profile.since || '', monday = E.toISO(w.monday);
    week += w.sessions.map(card).join('') || '<div class="card">' + (since > monday ? (weekOffset === 0 ? 'Ton programme démarre lundi. En attendant, balaie vers la gauche et ouvre l\'aperçu des prochaines semaines.' : 'Tu n\'étais pas encore inscrit à cette période.') : 'Aucune séance cette semaine. Repose-toi, la suite reprend normalement.') + '</div>';
    const add = '<button class="addrun" data-act="free">' + icon('plus') + 'Ajouter une sortie libre</button>';
    const after = '<p class="disclaimer">Allures, FC, D+ et forme sont des estimations indicatives, à valider par un test terrain et, au besoin, un avis médical.</p>';
    if (weekOffset === 0) {
      /* La semaine suivante attend à droite : son bord reste visible pour inviter à balayer. */
      const next = E.generateWeek(state, E.addDays(new Date(), 7));
      week = '<div class="swipe" id="swipe"><section aria-label="Ma semaine">' + week + add + '</section><section aria-label="Semaine prochaine">' + weekTitle(next) +
        '<div class="nextweek"><h2>Ta prochaine semaine arrive bientôt</h2><p>Chaque lundi, je repars de ton journal pour préparer ta nouvelle semaine.</p><div class="countdown2" id="countdown">' + untilMonday() + '</div>' +
        '<button class="btn red block" data-act="planTab">Aperçu des prochaines semaines</button></div></section></div>';
    }
    return html + week + (weekOffset === 0 ? '' : add) + after;
  }

  /* La pastille active suit le panneau affiché. La hauteur reste fixe : rien ne saute pendant le balayage. */
  let pane = 0;
  function syncSwipe() {
    const box = $('#swipe');
    if (!box) { pane = 0; return; }
    const [first, second] = box.children;
    pane = box.scrollLeft > (second.offsetLeft - first.offsetLeft) / 2 ? 1 : 0;
    document.querySelectorAll('.wchip').forEach(c => c.classList.toggle('on', Number(c.dataset.offset) === pane));
  }
  function showPane(n, smooth) {
    const box = $('#swipe');
    box.scrollTo({ left: n ? box.scrollWidth : 0, behavior: smooth ? 'smooth' : 'auto' });
  }

  /* Défi : apparaît après la première séance enregistrée, disparaît à la troisième. */
  function challenge() {
    const n = state.journal.length;
    if (!n || n >= 3) return '';
    const pct = Math.round(n / 3 * 100), c = 2 * Math.PI * 20;
    return '<button class="challenge" data-act="free"><span class="pct"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20"/><circle cx="24" cy="24" r="20" class="v" stroke-dasharray="' + (pct / 100 * c) + ' ' + c + '"/></svg><b>' + pct + '%</b></span><span><b>Ta carte coureur</b><small>Encore ' + (3 - n) + ' séance(s) à enregistrer</small></span>' + icon('chevron') + '</button>';
  }

  /* ---------- Détail d'une séance ---------- */
  const dur = sec => !sec ? 'à ton rythme' : sec < 90 ? sec + ' s' : sec % 60 ? Math.floor(sec / 60) + ' min ' + (sec % 60) : sec / 60 + ' min';
  const level = (n, color) => '<span class="level" role="img" aria-label="intensité ' + n + ' sur 5">' + [1, 2, 3, 4, 5].map(i => '<i' + (i <= n ? ' style="background:' + color + '"' : '') + '></i>').join('') + '</span>';

  /* ---------- Détail d'une séance ---------- */
  const short = sec => !sec ? '' : sec < 60 ? sec + 's' : sec < 3600 ? Math.floor(sec / 60) + 'min' + (sec % 60 ? String(sec % 60).padStart(2, '0') : '') : fmtMin(sec / 60);
  const HILLS = ['hillsShort', 'hillsLong', 'hike'];
  const WORD = { hillsShort: 'Hilly Reps Run', hillsLong: 'Hilly Intervals Run', hike: 'Power Hike', vma: 'Intervals Run', threshold: 'Tempo Run', fartlek: 'Speed Play Run' };

  /* Titre court, façon affiche : « 1H10 FOOTING », « 10X1'30 CÔTES ». */
  function title(s) {
    if (s.sport !== 'run' || s.kind === 'test') return s.name;
    if (s.kind === 'long') return fmtMin(s.min) + (state.profile.terrain === 'plat' ? ' Long Run' : ' Hilly Long Run');
    if (s.kind === 'easy' || s.kind === 'flat') return fmtMin(s.min) + (s.name.startsWith('Progressive') ? ' Progressive Run' : ' Easy Run');
    if (s.kind === 'recovery') return fmtMin(s.min) + ' Recovery Run';
    const reps = s.steps.filter(x => x.repeat);
    if (reps.length === 1 && WORD[s.kind] && reps[0].steps[0].sec) {
      const sec = reps[0].steps[0].sec;
      return reps[0].repeat + 'x' + (sec < 60 ? sec + '"' : Math.floor(sec / 60) + "'" + (sec % 60 ? String(sec % 60).padStart(2, '0') : '')) + ' ' + WORD[s.kind];
    }
    return s.name;
  }

  /* Allure cible : uniquement là où elle a un sens (plat, ou endurance tranquille). */
  function targetPace(x, s) {
    if (x.test || s.sport !== 'run' || (!x.flat && E.isHilly(s)) || !(x.flat || (x.type !== 'interval' && (x.effort === 'easy' || x.effort === 'recover')))) return '';
    const r = E.paceRange(state.profile, x.effort, currentBump());
    return r ? E.fmtPace((r[0] + r[1]) / 2) + ' /km' : '';
  }
  const pills = effort => { const n = E.FEEL[effort][2]; return '<span class="pips" role="img" aria-label="' + E.FEEL[effort][0] + ', ' + n + ' sur 5">' + [1, 2, 3, 4, 5].map(i => '<i' + (i <= n ? ' class="on"' : '') + '></i>').join('') + '</span>'; };
  const STEPWORD = { warmup: 'échauffement', cooldown: 'retour au calme', recover: 'récupération' };
  const stepWord = x => STEPWORD[x.type] || x.name.toLowerCase();

  function stepLine(x, s) {
    const p = targetPace(x, s);
    return (x.sec ? short(x.sec) + ' ' : '') + esc(stepWord(x)) + (p ? ' à ' + p : s.sport === 'run' ? ' · ' + E.FEEL[x.effort][0].toLowerCase() : '');
  }

  /* Coût énergétique de la course selon la pente (Minetti, 2002) : sert à convertir une allure plat en allure en côte. */
  const SLOPE = 0.08;
  const runCost = g => 155.4 * g ** 5 - 30.4 * g ** 4 - 43.3 * g ** 3 + 46.3 * g ** 2 + 19.5 * g + 3.6;
  const CLIMBS = ['Côte explosive', 'Montée rapide'];

  /* Allure d'un effort : sur le plat, ou convertie pour une côte régulière. */
  function effortPace(x, s) {
    if (x.test || s.sport !== 'run' || x.effort === 'hike') return null;
    const r = E.paceRange(state.profile, x.effort === 'max' ? 'vma' : x.effort, currentBump());
    if (!r) return null;
    const climb = !x.flat && CLIMBS.includes(x.name);
    return { climb, text: E.fmtPace((r[0] + r[1]) / 2 * (climb ? runCost(SLOPE) / runCost(0) : 1)) + ' /km' };
  }

  /* L'étape qui compte : Durée, Allure, Intensité, Relief. */
  function stepBig(x, s) {
    const effort = x.type === 'interval' || x.effort === 'threshold';
    const pace = effort ? effortPace(x, s) : null;
    const easy = !effort && targetPace(x, s);
    const hilly = HILLS.includes(s.kind) ? '↗ Montée' : s.kind === 'long' && state.profile.terrain !== 'plat' ? '∿ Vallonné' : x.flat ? '→ Plat' : '';
    const cols = [x.sec && ['Durée', short(x.sec)], pace && [pace.climb ? 'Allure en côte' : 'Allure cible', pace.text], easy && ['Allure cible', easy],
      s.sport === 'run' && ['Intensité cible', pills(x.effort)], hilly && ['Dénivelé', hilly]];
    const note = pace && pace.climb ? 'Allure estimée pour une pente de 8 %. Plus raide : ralentis et garde le même effort.'
      : x.effort === 'hike' ? 'En marche raide, pas d\'allure à viser : garde un pas régulier et le souffle fort.'
        : pace && x.sec <= 30 ? 'Effort très court : la montre réagit avec retard, fie-toi à tes sensations.' : '';
    return '<div class="big3">' + cols.filter(Boolean).map(([k, v]) => '<span><small>' + k + '</small><b>' + v + '</b></span>').join('') + '</div>' + (note ? '<div class="pacenote">' + note + '</div>' : '');
  }

  /* L'intensité de la séance : celle de l'effort clé si elle est dure, sinon celle où l'on passe le plus de temps. */
  function mainEffort(s) {
    const rep = s.hard && s.steps.find(x => x.repeat);
    if (rep) return rep.steps[0].effort;
    const time = {};
    const add = (x, n) => x.repeat ? x.steps.forEach(y => add(y, n * x.repeat)) : (time[x.effort] = (time[x.effort] || 0) + n * (x.sec || 0));
    s.steps.filter(x => x.type !== 'warmup' && x.type !== 'cooldown').forEach(x => add(x, 1));
    return Object.keys(time).sort((a, b) => time[b] - time[a])[0];
  }

  function instructions(s) {
    const single = s.steps.length === 1;
    const effort = s.sport === 'run' && mainEffort(s);
    const headline = effort ? '<div class="mainfx"><span>Intensité de la séance</span><b>' + E.FEEL[effort][0] + '</b>' + pills(effort) + '</div>' : '';
    const hills = E.isHilly(s) ? '<p class="muted">Avec ~' + s.dplus + ' m de montée, compte environ ' + E.fmtPace(s.min * 60 / s.km) + ' /km de moyenne. Ne vise pas une allure : garde le bon effort, quitte à marcher dans les côtes.</p>' : '';
    return headline + hills + '<div class="plan-steps">' + s.steps.map(x => {
      if (x.repeat && !s.hard && x.steps[0].sec <= 30) {
        /* Petites accélérations de fin de footing : une ligne, pas le cœur de la séance. */
        return '<div class="row"><div><p>Pour finir : ' + x.repeat + ' accélérations de ' + x.steps[0].sec + ' s, relâchées<small>' + x.steps[1].sec + ' s de petit trot entre chaque. La séance reste tranquille.</small></p></div></div>';
      }
      if (x.repeat) {
        const [work, ...rest] = x.steps;
        return '<div class="row rep"><em>' + x.repeat + 'x</em><div>' + stepBig(work, s) + rest.map(r => r.effort === 'threshold' ? stepBig(r, s) : '<p>' + stepLine(r, s) + '</p>').join('') + '</div></div>';
      }
      const main = single || x.type === 'interval' || (x.type !== 'warmup' && x.type !== 'cooldown' && x.sec === Math.max(...s.steps.map(y => y.sec || 0)));
      return '<div class="row">' + (main && s.sport === 'run' ? '<div>' + stepBig(x, s) + '</div>' : '<div><p>' + stepLine(x, s) + (s.sport !== 'run' && x.note ? '<small>' + esc(x.note) + '</small>' : '') + '</p></div>') + '</div>';
    }).join('') + '</div>';
  }

  /* Glucides : repères usuels d'endurance, dépense estimée à 1 kcal par kg et par km (100 m de D+ = 1 km). */
  function nutrition(s) {
    if (s.sport !== 'run' || s.min < 60) return null;
    const perHour = s.min > 90 ? 40 : 20;
    const every = s.min > 90 ? 40 : 45;
    const gels = [];
    for (let t = every; t <= s.min - 15; t += every) gels.push({ t, km: s.km ? (s.km * t / s.min).toFixed(1).replace('.', ',') : '' });
    const kg = num(state.profile.weight);
    return { perHour, gels, kcal: kg && s.km ? Math.round(kg * (s.km + (s.dplus || 0) / 100) / 10) * 10 : 0 };
  }
  function nutritionHtml(n) {
    if (!n || !n.gels.length) return '';
    return head('Nutrition', 'Repères indicatifs, à tester à l\'entraînement') + '<div class="card fuel"><div class="two"><span><small>Dépense énergétique</small><b>' + (n.kcal ? n.kcal + '<i> kcal</i>' : '–') + '</b></span>' +
      '<span><small>Apport en glucides</small><b>' + n.perHour + '<i> g/h</i></b></span></div>' + (n.kcal ? '' : '<button class="link" data-act="settings">Ajoute ton poids pour la dépense →</button>') + '</div>' +
      '<div class="card gels">' + n.gels.map(g => '<div><span class="node"></span><span><small>' + (g.km ? '~' + g.km + ' km · ' : '') + fmtMin(g.t) + '</small><b>1 gel <i>25 g</i></b></span></div>').join('') + '</div>';
  }

  const coachCard = (who, text, extra, seed) => '<div class="coaching"><img alt="" src="photos/' + ['ridge', 'summit', 'climb'][A.hash(seed || who) % 3] + '.jpg">' +
    '<button class="who" data-act="persona" data-who="' + who + '"><b>Coaching</b><span>Par ' + C.TEAM[who].name + ', ' + C.TEAM[who].role.replace(' principal', '').toLowerCase() + '</span></button><p>' + esc(text) + '</p>' + (extra || '') + '</div>';

  function guide() {
    const rows = ['recover', 'easy', 'steady', 'threshold', 'vma'].map(k => {
      const f = E.FEEL[k], pace = E.paceRange(state.profile, k, 0), hr = E.hrRange(state.profile, k);
      return '<li style="border-left-color:' + f[3] + '"><div class="feel"><strong style="color:' + f[3] + '">' + f[0] + '</strong>' + level(f[2], f[3]) + '</div><p>' + f[1] + '</p>' +
        '<div class="muted">' + [pace && E.fmtPace(pace[0]) + ' à ' + E.fmtPace(pace[1]) + ' /km sur plat', hr && hr[0] + ' à ' + hr[1] + ' bpm'].filter(Boolean).join(' · ') + '</div></li>';
    }).join('');
    openDialog(bar('Les intensités') + '<p class="muted">Fie-toi d\'abord à ta respiration. Les allures ne valent que sur le plat.</p><ul class="steps">' + rows + '</ul>', 'full');
  }

  function openSession(id) {
    const s = find(id);
    if (!s) return;
    const done = entryFor(id), b = C.brief(s), who = s.sport === 'strength' || s.kind === 'flat' || s.kind === 'rest' ? 'lina' : 'max';
    const canLog = s.sport !== 'rest', run = s.sport === 'run', color = look(s)[1], n = nutrition(s);
    const date = dateOf(s), d = dayDate(s);
    const when = date === todayISO() ? '<b class="today">Aujourd\'hui</b>' : '<b>' + d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }) + '</b>';
    const name = String(state.profile.firstName || '').trim();
    const stats = s.sport === 'rest' ? [] : [['Durée', fmtMin(s.min)], s.km && ['Distance', String(s.km).replace('.', ',') + ' km'], s.dplus && ['Dénivelé', '~' + s.dplus + ' m']];
    const gelLine = n && n.gels.length ? '<div class="gelline">' + icon('bolt') + '<div><b>' + n.gels.length + ' gel' + (n.gels.length > 1 ? 's' : '') + '</b><span>Environ ' + n.perHour + ' g de glucides par heure sur cette séance</span></div></div>' : '';
    openDialog('<div class="session"><img class="sessionphoto" alt="" src="' + photo(s) + '">' +
      '<div class="coverbar"><button class="round" data-act="close" aria-label="Retour">' + icon('back') + '</button><button class="round" data-act="more" aria-label="Plus d\'options" aria-expanded="false">•••</button></div>' +
      '<div class="menu" id="more" hidden>' + (canLog ? '<button data-act="log" data-id="' + esc(id) + '">' + (done ? 'Mon débrief' : 'J\'ai terminé') + '</button>' : '') +
      '<button data-act="text" data-id="' + esc(id) + '">Partager le déroulé</button>' + (canLog ? '<button data-act="json" data-id="' + esc(id) + '">Exporter en JSON</button>' : '') +
      '<button data-act="guide">Les intensités</button><button data-act="watchGuide">Guide montre</button></div>' +
      '<div class="body"><span class="badge hex" style="--c:' + color + '">' + icon(look(s)[0]) + '</span>' +
      '<div class="dateline">' + when + (isKey(s) ? '<em>Séance clé</em>' : '') + (done ? '<em>Terminée</em>' : '') + '</div><h2>' + esc(title(s)) + '</h2>' +
      '<div class="stats">' + stats.filter(Boolean).map(([k, v]) => '<span><small>' + k + '</small><b>' + v + '</b></span>').join('') + '</div>' +
      (run ? '<button class="btn primary block golive" data-act="live" data-id="' + esc(id) + '">' + icon('play') + 'Courir avec mon téléphone</button><button class="watchline" data-act="fit" data-id="' + esc(id) + '">' + icon('watch') + 'Envoyer sur ma montre Garmin</button><button class="watchline" data-act="apple" data-id="' + esc(id) + '">' + icon('watch') + 'Envoyer sur mon Apple Watch</button>' : '') +
      (s.sport === 'strength' ? '<button class="btn primary block" data-act="play" data-id="' + esc(id) + '">' + icon('play') + 'Lancer la séance</button>' : '') +
      '<h3 class="section">Instructions</h3><div class="card instr"><p class="lead">' + esc(b[1] || s.goal) + '</p>' + instructions(s) +
      (run ? '<button class="link" data-act="guide">Comment sentir les intensités</button>' : '') + '</div>' +
      coachCard(who, (name ? name + ', ' + b[0].charAt(0).toLowerCase() + b[0].slice(1) : b[0]), (b[2] ? '<p class="more">' + esc(b[2]) + '</p>' : '') + gelLine, s.id) +
      nutritionHtml(n) +
      (canLog ? '<button class="btn ' + (done ? '' : 'primary ') + 'block" data-act="log" data-id="' + esc(id) + '">' + (done ? 'Mon débrief' : 'J\'ai terminé') + '</button>' : '') + '</div>' +
      '<div class="tabbar inside">' + tabRow('week') + '</div></div>', 'full flush');
  }

  /* ---------- Débrief ---------- */
  function logForm(session, entry) {
    const today = todayISO();
    const e = entry || {
      date: session && dateOf(session) < today ? dateOf(session) : today,
      name: session ? session.name : '', sport: session ? session.sport : 'run', min: session ? session.min : '',
      km: '', dplus: '', hrAvg: '', hrMax: '', hr1: '', hr2: '', rpe: session ? C.plannedRpe(session) : 4, pain: 0, comment: ''
    };
    const n = 'type="number" inputmode="decimal" min="0" step="any"';
    openDialog(bar(entry ? 'Mon débrief' : 'Bien joué !') + '<form id="logForm" data-session="' + esc(entry ? entry.sessionId || '' : session ? session.id : '') + '" data-entry="' + esc(entry ? entry.id : '') + '">' +
      '<div class="rpe"><h3>Comment était cette séance ?</h3><div class="muted">Note ton effort ressenti</div><output id="rpeValue">' + e.rpe + '</output>' +
      '<input type="range" name="rpe" id="f-rpe" min="1" max="10" step="1" value="' + esc(e.rpe) + '" aria-label="Effort ressenti de 1 à 10"><div class="scale"><span>1</span><span>5</span><span>10</span></div><strong id="rpeLabel">' + C.rpeLabel(num(e.rpe)) + '</strong></div>' +
      (session && session.kind === 'test' ? field('testM', 'Distance pendant les 6 minutes (mètres)', e.testM || '', 'type="number" inputmode="numeric" min="700" max="2500"') : '') +
      '<div class="grid">' + field('min', 'Durée (min)', e.min, n + ' required') + field('km', 'Distance (km)', e.km, n) + field('dplus', 'D+ (m)', e.dplus, n) + field('hrAvg', 'FC moyenne', e.hrAvg, n) + '</div>' +
      '<label for="f-comment">Ton ressenti</label><textarea id="f-comment" name="comment" maxlength="600" placeholder="Jambes, souffle, terrain…">' + esc(e.comment) + '</textarea>' +
      '<label for="f-pain">Douleur (0 à 10)</label><input id="f-pain" name="pain" type="number" inputmode="numeric" min="0" max="10" value="' + esc(e.pain) + '">' +
      '<details><summary>Plus de détails</summary><div class="grid">' + field('date', 'Date', e.date, 'type="date" required') + field('name', 'Intitulé', e.name, 'maxlength="80"') +
      select('sport', 'Type', [['run', 'Course / trail'], ['strength', 'Renfo'], ['cross', 'Vélo / autre']], e.sport) + field('hrMax', 'FC max', e.hrMax, n) +
      field('hr1', 'FC 1re moitié', e.hr1, n) + field('hr2', 'FC 2e moitié', e.hr2, n) + '</div></details>' +
      '<button class="btn primary block" type="submit">Voir l\'analyse</button>' +
      (entry ? '<button class="btn block" type="button" data-act="delete" data-id="' + esc(entry.id) + '">Supprimer</button>' : '') + '</form>', 'full');
  }

  function showAnalysis(session, entry) {
    const d = C.debrief(session, entry, state.profile);
    debriefCtx = { session, entry };
    openDialog(bar('Analyse') + '<div class="celebrate"><div class="medal">' + icon('check') + '</div><h2>' + esc(d.title) + '</h2><div class="muted">' + esc(entry.name || 'Sortie') + '</div></div>' +
      metrics([['Durée', fmtMin(num(entry.min))], num(entry.km) && ['Distance', num(entry.km) + 'km'], num(entry.dplus) && ['D+', num(entry.dplus) + 'm'], ['Effort', C.rpeLabel(num(entry.rpe))]]) +
      '<div class="bubble">' + A.avatar(C.TEAM[d.who]) + '<div><small>' + C.TEAM[d.who].name + '</small>' + d.lines.map(l => '<p>' + esc(l) + '</p>').join('') + '</div></div>' +
      (d.action ? '<button class="btn red block" data-act="' + d.action.act + '">' + d.action.label + '</button>' : '') +
      '<button class="btn block" data-act="shareCard">' + icon('share') + 'Créer ma carte à partager</button><button class="btn primary block" data-act="close">Terminer</button>', 'full');
  }

  /* ---------- Plan ---------- */
  function planData() {
    const race = E.raceInfo(state, E.mondayOf(new Date()));
    const cyc = E.cycleInfo(state, E.mondayOf(new Date()));
    const first = E.addDays(E.mondayOf(new Date()), -7 * cyc.index);
    const count = race ? Math.min(24, cyc.index + race.left + 1) : cyc.len * 3;
    const weeks = Array.from({ length: count }, (_, i) => {
      const monday = E.addDays(first, 7 * i);
      return { w: E.generateWeek(state, monday), offset: E.weeksBetween(new Date(), monday) };
    });
    const phaseOf = (x, i) => {
      if (x.w.race) {
        const p = x.w.race.phase;
        return p === 'Fondation' ? ['base', 'Fondation', 'var(--green)', 'Installer l\'habitude et le volume.'] : p === 'Spécifique' ? ['spec', 'Spécifique', 'var(--red)', 'Se rapprocher du profil de la course.'] :
          p === 'Pic de spécificité' ? ['pic', 'Pic', 'var(--orange)', 'La semaine la plus proche du jour J.'] : ['aff', 'Affûtage', 'var(--blue)', 'Faire du jus.'];
      }
      const block = Math.floor(i / cyc.len) % 3;
      return [['base' + Math.floor(i / cyc.len), 'Base', 'var(--green)', 'Installer l\'habitude et le volume.'], ['int' + i, 'Intensité', 'var(--orange)', 'Monter le moteur.'], ['spec' + i, 'Spécifique', 'var(--red)', 'Enchaîner côtes, descentes et durée.']][block]
        .map((v, k) => k === 0 ? 'b' + Math.floor(i / cyc.len) : v);
    };
    const phases = [];
    weeks.forEach((x, i) => {
      const [id, label, color, why] = phaseOf(x, i);
      x.color = color;
      const last = phases[phases.length - 1];
      if (last && last.id === id) last.weeks.push(x); else phases.push({ id, label, color, why, weeks: [x] });
    });
    return { weeks, phases, race, cyc };
  }

  /* ---------- Aperçu des prochaines semaines ---------- */
  function noise(seed) {
    let h = A.hash(seed);
    return () => (h = (Math.imul(h, 1664525) + 1013904223) >>> 0) / 4294967296;
  }
  /* Fonds dessinés, sans lieu réel : courbes de niveau pour le relief, rues pour le footing. */
  function topoArt(seed, color) {
    const rnd = noise(seed);
    let d = '';
    [[250 + rnd() * 180, 150 + rnd() * 90, 11], [rnd() * 140 - 40, -60 + rnd() * 40, 7]].forEach(([cx, cy, n]) => {
      const a = rnd() * 6, b = rnd() * 6, c = rnd() * 6;
      for (let k = 1; k <= n; k++) {
        const r = 22 * k + rnd() * 5;
        for (let i = 0; i <= 90; i++) {
          const t = i / 90 * 2 * Math.PI;
          const q = r * (1 + .17 * Math.sin(3 * t + a + k * .13) + .11 * Math.sin(5 * t + b - k * .09) + .05 * Math.sin(11 * t + c + k * .2));
          d += (i ? 'L' : 'M') + (cx + q * 1.35 * Math.cos(t)).toFixed(1) + ' ' + (cy + q * Math.sin(t)).toFixed(1);
        }
      }
    });
    return '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="1.100" stroke-opacity=".5"/>';
  }
  function streetArt(seed, color) {
    const rnd = noise(seed);
    let d = '';
    const line = (x0, y0, x1, y1) => {
      d += 'M' + x0.toFixed(0) + ' ' + y0.toFixed(0);
      for (let i = 1; i <= 4; i++) d += 'L' + (x0 + (x1 - x0) * i / 4 + (rnd() - .5) * 9).toFixed(0) + ' ' + (y0 + (y1 - y0) * i / 4 + (rnd() - .5) * 9).toFixed(0);
    };
    for (let y = -40; y < 290; y += 28 + rnd() * 30) { const x = rnd() < .4 ? rnd() * 200 : -60; line(x, y, x + 180 + rnd() * 320, y + (rnd() - .5) * 40); }
    for (let x = -40; x < 450; x += 34 + rnd() * 40) { const y = rnd() < .4 ? rnd() * 110 : -60; line(x, y, x + (rnd() - .5) * 70, y + 100 + rnd() * 240); }
    line(-40, 60 + rnd() * 140, 440, 40 + rnd() * 160);
    return '<g transform="rotate(' + (rnd() * 24 - 12).toFixed(1) + ' 200 115)"><path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="1.200" stroke-opacity=".22"/></g>';
  }

  const PREVIEW_TONE = { long: '#3987e5', hillsShort: '#e2544a', hillsLong: '#e2544a', hike: '#e2544a', vma: '#e2544a', threshold: '#e2544a', fartlek: '#e2544a' };
  function previewCard(s, week, offset) {
    const tone = PREVIEW_TONE[s.kind];
    const date = E.addDays(week.monday, s.day);
    const stats = [['Durée', fmtMin(s.min)], s.km && ['Distance', km1(s.km) + ' km'], s.dplus && ['Dénivelé', '~' + s.dplus + ' m']];
    return '<button class="pcard" data-act="openWeek" data-offset="' + offset + '" data-id="' + esc(s.id) + '"><svg viewBox="0 0 400 230" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
      (tone ? topoArt(s.id, tone) : streetArt(s.id, '#c3cbd6')) + '</svg>' +
      '<span class="badge hex" style="--c:' + (tone || '#b9c0ca') + '">' + icon(look(s)[0]) + '</span>' +
      '<span class="dateline"><b>' + dayName(date) + '</b>' + (isKey(s) ? '<em>Séance clé</em>' : '') + '</span>' +
      '<strong>' + esc(title(s)) + '</strong>' + statsRow(stats) + '</button>';
  }

  function openPreview() {
    const data = planData();
    const weeks = data.weeks.filter(x => x.offset >= 1);
    openDialog('<div class="preview"><div class="previewbar"><button class="round" data-act="close" aria-label="Fermer">' + icon('close') + '</button></div>' +
      '<p class="intro">' + icon('chat') + ' Voici un aperçu à ce jour de tes prochaines semaines' + (data.race ? ' jusqu\'à ton objectif' : '') + '. Je le remets à jour chaque lundi à partir de ton journal : ce que tu cours vraiment fait évoluer la suite.</p>' +
      (weeks.map(x => {
        const w = x.w;
        return '<section><h2>' + esc(w.testWeek ? 'Test Week' : E.THEMES[w.theme]) + '</h2><div class="sum">' + fmtMin(w.totals.min) + (w.totals.km ? ' – ' + Math.round(w.totals.km) + ' km' : '') + '</div>' +
          w.sessions.filter(s => s.sport === 'run').map(s => previewCard(s, w, x.offset)).join('') + '</section>';
      }).join('') || '<p class="muted">Ta course est cette semaine : rien à prévoir au-delà.</p>') + '</div>', 'full flush');
  }

  /* ---------- Progrès ---------- */
  function weeksBack(n) { return Array.from({ length: n }, (_, i) => E.addDays(E.mondayOf(new Date()), -7 * (n - 1 - i))); }

  function trend(title, values, unit, decimals, note) {
    const has = values.some(v => v > 0);
    const max = Math.max(...values, 1), min = Math.min(...values.filter(v => v > 0), max);
    const pts = values.map((v, i) => [4 + i * 132 / (values.length - 1), v > 0 ? 44 - (max === min ? 20 : (v - min) / (max - min) * 36) : 46]);
    const last = values[values.length - 1];
    return '<div class="card metric"><div><small>' + title + '</small><b>' + (has ? last.toFixed(decimals).replace('.', ',') : '–') + '<em> ' + unit + '</em></b><span class="muted">' + note + '</span></div>' +
      '<svg viewBox="0 0 140 50" role="img" aria-label="' + title + ' sur 8 semaines : ' + values.map(v => v.toFixed(decimals)).join(', ') + '">' +
      (has ? '<polyline fill="none" stroke="#fff" stroke-width="2.500" stroke-linejoin="round" points="' + pts.map(p => p.join(',')).join(' ') + '"/><circle cx="' + pts[pts.length - 1][0] + '" cy="' + pts[pts.length - 1][1] + '" r="3.500" fill="#fff"/>' : '<line x1="4" y1="44" x2="136" y2="44" stroke="#4a515d" stroke-dasharray="3 5"/>') + '</svg></div>';
  }

  function intensityChart() {
    const mondays = weeksBack(8), stats = mondays.map(m => E.weekStats(state.journal, m));
    const max = Math.max(...stats.map(s => s.easy + s.mod + s.hard), 1);
    return '<div class="card"><h3>Répartition des intensités</h3><div class="legend"><span><i style="background:var(--easy)"></i>Facile 1-4</span><span><i style="background:var(--mod)"></i>Modéré 5-6</span><span><i style="background:var(--hard)"></i>Dur 7-10</span></div><div class="stack">' +
      stats.map((s, i) => { const tip = fmtDate(mondays[i]) + ' : facile ' + Math.round(s.easy) + ' min, modéré ' + Math.round(s.mod) + ', dur ' + Math.round(s.hard);
        return '<button data-act="tip" data-tip="' + tip + '" aria-label="' + tip + '">' + [['hard', s.hard], ['mod', s.mod], ['easy', s.easy]].filter(v => v[1]).map(([k, v]) => '<i style="height:' + (v / max * 100) + '%;background:var(--' + k + ')"></i>').join('') + '<span>' + mondays[i].getDate() + '</span></button>'; }).join('') + '</div></div>';
  }

  /* Carte coureur : six axes, toi maintenant contre toi il y a quatre semaines. */
  function runnerStats(offsetDays) {
    const end = E.addDays(new Date(), -offsetDays), a = E.toISO(E.addDays(end, -27)), b = E.toISO(end);
    const list = state.journal.filter(e => e.date >= a && e.date <= b && e.sport === 'run');
    const sum = f => list.reduce((x, e) => x + num(e[f]), 0);
    const easy = list.filter(e => num(e.rpe) <= 4).reduce((x, e) => x + num(e.min), 0);
    return [
      ['Régularité', list.length / 4, 5, v => fr(v, 1) + '/sem'], ['Volume', sum('min') / 4, 300, v => Math.round(v) + ' min'],
      ['Endurance', Math.max(0, ...list.map(e => num(e.km))), 30, v => fr(v, 1) + ' km'], ['Facile', sum('min') ? easy / sum('min') * 100 : 0, 100, v => Math.round(v) + ' %'],
      ['Grimpe', sum('dplus') / 4, 1500, v => Math.round(v) + ' m'], ['Vitesse', state.profile.noPace ? 0 : Math.max(0, 420 - E.refPace(state.profile)), 240, () => state.profile.noPace ? '–' : E.fmtPace(E.refPace(state.profile))]
    ];
  }
  function radar() {
    const now = runnerStats(0), before = runnerStats(28);
    const point = (i, r) => [160 + Math.sin(i * Math.PI / 3) * r, 120 - Math.cos(i * Math.PI / 3) * r];
    const poly = (stats, color, fill) => '<polygon points="' + stats.map((s, i) => point(i, Math.max(4, Math.min(1, s[1] / s[2]) * 80)).join(',')).join(' ') + '" fill="' + fill + '" stroke="' + color + '" stroke-width="2"/>';
    let grid = '';
    [27, 54, 80].forEach(r => { grid += '<polygon points="' + [0, 1, 2, 3, 4, 5].map(i => point(i, r).join(',')).join(' ') + '" fill="none" stroke="#2c323d"/>'; });
    const labels = now.map((s, i) => { const [x, y] = point(i, 102); return '<text x="' + x + '" y="' + y + '" text-anchor="middle"><tspan>' + s[0] + '</tspan><tspan x="' + x + '" dy="13" class="val">' + s[3](s[1]) + '</tspan></text>'; }).join('');
    return '<div class="card"><h3>Carte coureur</h3><div class="legend"><span><i style="background:#2fe08a"></i>4 dernières semaines</span><span><i style="background:#3987e5"></i>Les 4 d\'avant</span></div><svg class="radar" viewBox="0 0 320 245" role="img" aria-label="' + now.map(s => s[0] + ' ' + s[3](s[1])).join(', ') + '">' + grid + poly(before, '#3987e5', '#3987e533') + poly(now, '#2fe08a', '#2fe08a40') + labels + '</svg></div>';
  }

  const DAYS2 = ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di'];
  const entriesOn = iso => state.journal.filter(e => e.date === iso);
  const METRICS = [['load', 'Charge d\'entraînement', 'Charge', e => num(e.min) * (num(e.rpe) || 5) / 10], ['min', 'Durée', 'Min', e => num(e.min)],
    ['km', 'Distance', 'Km', e => num(e.km)], ['dplus', 'Dénivelé', 'D+', e => num(e.dplus)]];
  let metric = 'load';

  function dotGrid() {
    const m = METRICS.find(x => x[0] === metric), mondays = weeksBack(3), today = todayISO();
    const values = mondays.map(mo => DAYS2.map((d, i) => { const iso = E.toISO(E.addDays(mo, i)); return { iso, v: entriesOn(iso).reduce((x, e) => x + m[3](e), 0) }; }));
    const max = Math.max(1, ...values.flat().map(x => x.v));
    return '<div class="chips">' + METRICS.map(x => '<button class="pill' + (x[0] === metric ? ' sel' : '') + '" data-act="metric" data-v="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
      '<div class="card grid9"><span>Sem.</span>' + DAYS2.map(d => '<span>' + d + '</span>').join('') + '<span class="end">' + m[2] + '</span>' +
      values.map((row, i) => '<span>' + (i + 1) + '</span>' + row.map(x => '<span>' + (x.iso > today ? '' : x.v ? '<i class="blob" style="--s:' + (14 + 20 * x.v / max).toFixed(0) + 'px" title="' + Math.round(x.v) + '"></i>' : '<i class="tiny"></i>') + '</span>').join('') +
        '<span class="end">' + Math.round(row.reduce((s, x) => s + x.v, 0)) + '</span>').join('') + '</div>';
  }

  function regularity() {
    const mondays = weeksBack(1).concat([E.addDays(E.mondayOf(new Date()), 7), E.addDays(E.mondayOf(new Date()), 14)]);
    let n = 0, done = 0;
    const rows = mondays.map((mo, w) => {
      const planned = E.generateWeek(state, mo).sessions.filter(s => s.sport !== 'rest');
      return '<span>' + (w + 1) + '</span>' + DAYS2.map((d, i) => {
        const here = planned.filter(s => s.day === i);
        const ok = entriesOn(E.toISO(E.addDays(mo, i))).length > 0;
        if (!here.length && !ok) return '<span><i class="pastille"></i></span>';
        n++; if (ok) done++;
        return '<span><i class="flamecell' + (ok ? ' lit' : '') + '">' + icon('flame') + '<b>' + n + '</b></i></span>';
      }).join('');
    }).join('');
    return '<div class="duo"><span><small>Série</small><b>' + streak() + '</b></span><span><small>Progression</small><b>' + done + '/' + n + '</b></span></div>' +
      '<div class="card grid8"><span>Sem.</span>' + DAYS2.map(d => '<span>' + d + '</span>').join('') + rows + '</div>';
  }

  /* Prévu en gris, réalisé en couleur. */
  function barChart(data, pick, color, label) {
    const rows = data.weeks.map(x => ({ plan: x.w.totals[pick], real: x.offset <= 0 ? E.weekStats(state.journal, x.w.monday)[pick] : 0, date: fmtDate(x.w.monday) }));
    const raw = Math.max(1, ...rows.map(r => Math.max(r.plan, r.real)));
    const step = [5, 10, 20, 50, 100, 200, 500, 1000, 2000].find(s => raw / s <= 4) || 5000;
    const max = Math.ceil(raw / step) * step;
    const ticks = [];
    for (let v = 0; v <= max; v += step) ticks.push(v);
    return '<div class="card chart"><div class="plot">' + ticks.map(v => '<span class="tick" style="bottom:' + (v / max * 100) + '%"><em>' + v + '</em></span>').join('') +
      '<div class="vbars">' + rows.map(r => { const tip = r.date + ' : ' + Math.round(r.real) + ' ' + label + ' sur ' + Math.round(r.plan) + ' prévus';
        return '<button data-act="tip" data-tip="' + tip + '" aria-label="' + tip + '"><i class="plan" style="height:' + (r.plan / max * 100) + '%"></i><i class="real" style="height:' + (r.real / max * 100) + '%;background:' + color + '"></i></button>'; }).join('') + '</div></div></div>';
  }

  function phaseCards(data) {
    const ICONS = { Base: 'layers', Fondation: 'layers', Intensité: 'bolt', Spécifique: 'target', Pic: 'target', Affûtage: 'battery' };
    let n = 0;
    return data.phases.map(p => {
      const from = n + 1, to = n += p.weeks.length;
      const now = p.weeks.some(x => x.offset === 0);
      const planned = p.weeks.reduce((s, x) => s + x.w.totals.min, 0);
      const real = p.weeks.reduce((s, x) => s + (x.offset <= 0 ? E.weekStats(state.journal, x.w.monday).runMin : 0), 0);
      return '<button class="card phase" data-act="planTab"><span class="phaseicon">' + icon(ICONS[p.label] || 'layers') + '</span><small>Semaines ' + from + (to > from ? ' → ' + to : '') + '</small><b>Phase ' + p.label.toLowerCase() + '</b>' +
        '<span class="pdots">' + p.weeks.map(x => '<i' + (x.offset === 0 ? ' class="now"' : x.offset < 0 ? ' class="past"' : '') + '></i>').join('') + '</span>' +
        (now ? '<span class="total"><span>Temps de course total</span><span><b>' + fmtMin(real) + '</b> / ' + fmtMin(planned) + '</span><span class="gauge"><i style="width:' + Math.min(100, real / Math.max(1, planned) * 100) + '%;background:var(--red)"></i></span></span><span class="why">' + p.why + '</span>' : '') + '</button>';
    }).join('');
  }

  /* Mes allures : une valeur par repère (le milieu de la fourchette), et la VO2max estimée en note. */
  const ZONES = [['Zone 2', 'easy'], ['Seuil', 'threshold'], ['VO2max', 'vma']];
  const onePace = effort => { const r = E.paceRange(state.profile, effort, 0); return r ? E.fmtPace((r[0] + r[1]) / 2) : '–'; };
  const pacesCard = () => '<button class="paces" data-act="goto" data-tab="plan">' +
    ZONES.map(([label, e]) => '<span><small>' + label + '</small><b>' + onePace(e) + ' /km</b></span>').join('') + '</button>';
  function vo2Note() {
    if (state.profile.noPace) return 'Tes allures et ta VO2max apparaîtront après ton test.';
    const vma = num(state.profile.vma), t = E.refPace(state.profile) / 6, v = 10000 / t;
    const race = (-4.6 + 0.182258 * v + 0.000104 * v * v) / (0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t));
    return (vma ? 'VO2max estimée : ' + Math.round(vma * 3.5) + ' ml/kg/min d\'après ta VMA, ' : 'VO2max estimée : ') + Math.round(race) + ' d\'après ton 10 km. Allures indicatives, sur le plat.';
  }

  /* Page Plan : objectif, volume, planning de la semaine, zones d'effort. */
  function viewPlan() {
    const p = state.profile, m = state.mode, w = current, race = E.raceInfo(state, w.monday);
    const line = (label, value, act, data, ic) => '<button data-act="' + act + '"' + (data || '') + '>' + (ic || '') + '<span>' + label + '</span><em>' + value + '</em>' + icon('chevron') + '</button>';
    const list = rows => '<div class="group plist">' + rows.join('') + '</div>';
    const h = t => '<h3 class="grouptitle">' + t + '</h3>';
    const to = id => ' data-to="' + id + '"';
    const days = test => [...new Set(w.sessions.filter(test).map(s => s.day))].sort().map(d => E.DAY_NAMES[d].slice(0, 2)).join(', ') || '–';
    const dot = c => '<i class="hexdot" style="--c:' + c + '"></i>';
    const isRunning = s => s.sport === 'run';
    const long = w.sessions.find(s => isRunning(s) && s.kind === 'long');
    const level = ['Très doux', 'Doux', 'Équilibré', 'Soutenu', 'Intense'][Math.max(-2, Math.min(2, currentBump())) + 2];

    const goal = '<div class="goal"><div class="goaltop"><img alt="" src="photos/ridge.jpg"><small>' + (race ? 'Course de trail' : 'Sans date de course') + '</small><b>' +
      (race ? (race.km || '?') + 'K' + (race.dplus ? ' <i>' + race.dplus + ' m</i>' : '') : esc(E.MODES[m.type] || m.type)) + '</b><span>' + icon('calendar') +
      (race ? E.fromISO(race.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Mode continu') + '</span></div>' +
      '<button class="btn block" data-act="planTab">Voir le plan complet</button>' +
      line('Objectif', race ? (race.km || '?') + ' km' : 'Ajouter', 'prefs', to('mode')) +
      (race ? line('Date', fmtDate(E.fromISO(race.date)), 'prefs', to('mode')) : '') + '</div>';

    const hrs = ['easy', 'steady', 'threshold'].map(z => E.hrRange(p, z));
    const bounds = hrs.every(Boolean) ? [hrs[0][0], hrs[1][0], hrs[2][0], hrs[2][1]] : null;
    const hrRows = bounds
      ? ['<' + bounds[0], bounds[0] + '-' + bounds[1], bounds[1] + '-' + bounds[2], bounds[2] + '-' + bounds[3], bounds[3] + '+'].map((v, k) => '<div><span>Zone ' + (k + 1) + '</span><em>' + v + '</em></div>').join('')
      : '<p class="muted">Ajoute ta FC max ou ta FC au repos pour voir tes 5 zones. L\'app ne les devine pas.</p>';
    const zoneCard = (title, body) => '<div class="zcard"><button data-act="prefs"' + to('physio') + '><b>' + title + '</b>' + icon('chevron') + '</button>' + body + '</div>';

    return '<div class="subhead"><button class="round" data-act="goto" data-tab="settings" aria-label="Retour">' + icon('back') + '</button></div>' +
      '<div class="planhead"><span>' + icon('clock') + '</span><h2>Plan</h2><p>Ton objectif. Ton plan. Tes allures.</p></div>' +
      h('Ton objectif principal') + goal +
      h('Volume') + list([line('Intensité', level, 'manage'), line('Activité hebdo', '<strong>' + p.sessions + 'x</strong>', 'prefs', to('mode'))]) +
      h('Planning hebdo') + list([
        line('Sorties longues', days(s => isRunning(s) && s.kind === 'long'), 'reorder', '', dot('#3987e5')),
        line('Entraînements de qualité', days(s => isRunning(s) && s.hard), 'reorder', '', dot('#e2544a')),
        line('Footings', days(s => isRunning(s) && !s.hard && s.kind !== 'long'), 'reorder', '', dot('#9aa0aa'))]) +
      h('Volume hebdo') + list([line('Cette semaine', w.totals.km ? Math.round(w.totals.km) + ' km' : fmtMin(w.totals.min), 'prefs', to('mode')), line('Sortie longue', long && long.km ? km1(long.km) + ' km' : '–', 'prefs', to('mode'))]) +
      h('Zones d\'effort') + zoneCard('Allures', ZONES.map(([label, e]) => '<div><span>' + label + '</span><em>' + onePace(e) + ' /km</em></div>').join('')) +
      zoneCard('Fréquences cardiaques', hrRows) + '<p class="muted">' + vo2Note() + '</p>' +
      h('Nouveau plan') + '<button class="btn block newplan" data-act="newPlan">Commencer un nouveau plan</button>';
  }

  function viewProgress() {
    const f = forme(), mondays = weeksBack(8);
    const chronic = mondays.map(m => [0, 1, 2, 3].reduce((x, k) => x + E.weekStats(state.journal, E.addDays(m, -7 * k)).load, 0) / 4);
    const eff = mondays.map(m => {
      const from = E.toISO(m), to = E.toISO(E.addDays(m, 6));
      const v = state.journal.filter(e => e.date >= from && e.date <= to && e.sport === 'run' && num(e.rpe) <= 5 && num(e.km) && num(e.hrAvg) && num(e.min)).map(e => (num(e.km) * 1000 + num(e.dplus) * 10) / num(e.min) / num(e.hrAvg));
      return v.length ? v.reduce((x, y) => x + y, 0) / v.length : 0;
    });
    const ref = E.refPace(state.profile), name = String(state.profile.firstName || '').trim();
    const gauge = (label, value, frac, color) => '<div><small>' + label + '</small><b>' + value + '</b><span class="gauge"><i style="width:' + Math.min(100, frac * 100) + '%;background:' + color + '"></i></span></div>';
    const section = t => '<h3 class="section">' + t + '</h3>';
    const data = planData();
    return '<h1 class="page-title">Progression</h1><div class="muted">Tes stats, tendances et analyses de performance.</div>' +
      section('Mes allures') + pacesCard() +
      '<div class="card ready"><div class="readyhead"><h3>Forme du jour</h3><button data-act="formeInfo" aria-label="Comment c\'est calculé">' + icon('info') + '</button></div>' +
      '<div class="big">' + (f.score ?? '––') + '</div><b>' + f.label + '</b><p>' + (name && f.score !== null ? esc(name) + ', ' + f.text.charAt(0).toLowerCase() + f.text.slice(1) : f.text) + '</p><div class="gauges">' +
      gauge('FC au repos', num(state.profile.hrRest) ? num(state.profile.hrRest) + ' bpm' : '––', num(state.profile.hrRest) ? 0.5 : 0, 'var(--green)') +
      gauge('Ratio de charge', fr(f.acwr, 2), (f.acwr || 0) / 1.5, f.acwr > 1.4 ? 'var(--red)' : 'var(--green)') +
      gauge('Effort récent', fr(f.rpe, 1), (f.rpe || 0) / 10, 'var(--orange)') + gauge('Douleur', state.journal.length ? f.pain + '/10' : '––', f.pain / 10, 'var(--red)') + '</div></div>' +
      section('Indicateurs de forme') +
      trend('Charge chronique', chronic, '', 0, chronic.some(v => v) ? 'Moyenne sur 4 semaines' : 'Pas assez de données') +
      trend('Efficacité cardiaque', eff, '', 2, eff.some(v => v) ? 'Footings faciles avec FC' : 'Pas assez de données') +
      '<div class="card metric"><div><small>Allure 10 km de référence</small><b>' + (state.profile.noPace ? '––' : E.fmtPace(ref) + '<em> /km</em>') + '</b><span class="muted">' + (state.profile.noPace ? 'À mesurer pendant la semaine de test' : 'VMA ' + esc(state.profile.vma) + ' km/h') + '</span></div></div>' +
      section('Résumé d\'entraînement') + dotGrid() +
      section('Régularité') + regularity() +
      section('Volume hebdomadaire') + barChart(data, 'km', 'var(--red)', 'km') +
      section('Dénivelé hebdomadaire') + barChart(data, 'dplus', 'var(--yellow)', 'm') +
      section('Phases d\'entraînement') + phaseCards(data) +
      head('Journal', state.journal.length + ' séance(s)', '<button class="pill" data-act="free">' + icon('plus') + 'Ajouter</button>') +
      (state.journal.slice().sort((x, y) => y.date.localeCompare(x.date)).slice(0, 30).map(e => '<button class="card entry" data-act="edit" data-id="' + esc(e.id) + '"><small>' + longDate(E.fromISO(e.date)) + '</small><h3>' + esc(e.name || 'Séance') + '</h3>' +
        metrics([['Durée', fmtMin(num(e.min))], num(e.km) && ['Distance', km1(num(e.km)) + 'km'], num(e.dplus) && ['D+', num(e.dplus) + 'm'], num(e.hrAvg) && ['BPM', num(e.hrAvg)], ['Effort', C.rpeLabel(num(e.rpe))]]) + '</button>').join('') ||
        '<div class="card muted">Aucune séance saisie pour l\'instant.</div>');
  }

  /* ---------- Carte : tes traces, sans fond de carte en ligne ---------- */
  function viewMap() {
    const list = state.journal.filter(e => Array.isArray(e.track) && e.track.length > 1).sort((x, y) => y.date.localeCompare(x.date));
    const paths = tracePaths(list.map(e => e.track), 400, 520, 24);
    return '<h1 class="page-title">Carte</h1><div class="muted">Les parcours de tes sorties. Rien n\'est envoyé en ligne.</div>' +
      '<div class="card traces"><svg viewBox="0 0 400 520" role="img" aria-label="' + list.length + ' trace(s)">' +
      Array.from({ length: 11 }, (_, i) => '<line x1="' + i * 40 + '" y1="0" x2="' + i * 40 + '" y2="520"/>').join('') + Array.from({ length: 14 }, (_, i) => '<line x1="0" y1="' + i * 40 + '" x2="400" y2="' + i * 40 + '"/>').join('') +
      paths.map((d, i) => '<path d="' + d + '" class="' + (i === 0 ? 'last' : '') + '"/>').reverse().join('') + '</svg>' +
      (list.length ? '' : '<p>Importe le GPX d\'une sortie pour voir ton parcours ici.</p>') + '</div>' +
      '<button class="btn red block" data-act="gpx">' + icon('plus') + 'Importer une sortie GPX</button><input type="file" id="gpxfile" accept=".gpx,application/gpx+xml" hidden>' +
      '<p class="muted">Dans Garmin Connect : ouvre l\'activité, roue dentée, « Exporter au format GPX ». Durée, distance, D+ et FC sont repris automatiquement.</p>' +
      list.slice(0, 20).map(e => '<button class="card entry" data-act="edit" data-id="' + esc(e.id) + '"><small>' + longDate(E.fromISO(e.date)) + '</small><h3>' + esc(e.name || 'Sortie') + '</h3>' +
        metrics([['Durée', fmtMin(num(e.min))], ['Distance', km1(num(e.km)) + 'km'], ['D+', num(e.dplus) + 'm']]) + '</button>').join('');
  }

  function importGpx(text) {
    const g = window.TrailGpx.parse(text);
    const date = E.toISO(g.start ? new Date(g.start) : new Date());
    const twin = state.journal.find(e => e.date === date && Math.abs(num(e.km) - g.km) < 0.1 && e.track);
    if (twin) { toast('Cette sortie est déjà dans ton journal.'); return; }
    const week = E.generateWeek(state, E.fromISO(date));
    const planned = week.sessions.find(s => s.sport === 'run' && !entryFor(s.id) && E.toISO(E.addDays(week.monday, s.day)) === date);
    const entry = { id: Date.now().toString(36), date, name: planned ? planned.name : g.name || 'Sortie importée', sport: 'run', min: g.min || '', km: g.km, dplus: g.dplus,
      hrAvg: g.hrAvg, hrMax: g.hrMax, hr1: '', hr2: '', rpe: planned ? C.plannedRpe(planned) : 4, pain: 0, comment: '', track: g.track };
    if (planned) {
      entry.sessionId = planned.id;
      const w = state.weeks[week.key] || (state.weeks[week.key] = {});
      w.locked = w.locked || {}; w.locked[planned.id] = planned;
    }
    state.journal.push(entry);
    save(); render(); logForm(null, entry);
    toast('Sortie importée : note ton effort.');
  }

  /* ---------- Coach (discussion) ---------- */
  const SUGGESTIONS = ['Quelle séance aujourd\'hui ?', 'Comment récupérer après une séance difficile ?', 'Que manger pendant ma sortie longue ?', 'Quelle est mon allure sur 10 km ?', 'Je suis fatigué'];
  function viewCoach() {
    const msgs = state.chat || [];
    return '<div class="chat">' + msgs.map(m => {
      if (m.me) return '<div class="mine">' + esc(m.text) + '</div>';
      const c = C.TEAM[m.who] || C.TEAM.max;
      return '<div class="reply"><small>' + c.name + '</small><p>' + esc(m.text) + '</p>' + (m.action ? '<button class="link" data-act="' + esc(m.action.act) + '"' + (m.action.id ? ' data-id="' + esc(m.action.id) + '"' : '') + '>' + esc(m.action.label) + ' →</button>' : '') + '</div>';
    }).join('') + '<div class="asks">' + SUGGESTIONS.map(q => '<button class="pill" data-act="ask" data-q="' + esc(q) + '">' + q + '</button>').join('') + '</div>' +
      (msgs.length ? '' : '<p class="disclaimer">Réponses préparées à partir de tes chiffres, pas une IA en ligne : rien ne quitte ton appareil.</p>') + '</div>';
  }
  function ask(text) {
    const q = text.trim().slice(0, 300);
    if (!q) return;
    if (weekOffset) { weekOffset = 0; render(); }
    const answer = C.reply(q, coachCtx());
    state.chat = (state.chat || []).concat({ me: true, text: q }, answer).slice(-60);
    save(); closeDialog(); tab = 'coach'; render();
    window.scrollTo(0, document.body.scrollHeight);
  }
  function persona(id) {
    const c = C.TEAM[id] || C.TEAM.max;
    openDialog(bar('') + '<div class="celebrate">' + A.avatar(c) + '<h2>' + c.name + '</h2><div class="muted">' + c.role + '</div><p>' + c.intro + '</p></div>' +
      (id === 'lina' ? '<button class="btn red block" data-act="renfo">' + icon('play') + 'Mes séances de renfo</button>' : '') +
      '<h4>Demande-moi…</h4>' + c.asks.map(q => '<button class="action" data-act="ask" data-q="' + esc(q) + '">' + icon('chat') + '<span>' + q + '</span></button>').join(''), 'full');
  }

  /* ---------- Renfo ---------- */
  function renfoHub() {
    const planned = current.sessions.filter(s => s.sport === 'strength');
    const tile = (act, id, img, title, sub, sec) => '<button class="hero small" data-act="' + act + '" data-id="' + esc(id) + '"><img alt="" src="photos/' + img + '.jpg"><div><span class="when">' + Math.round(sec / 60) + ' min</span><div class="title">' + title + '</div><div class="muted">' + sub + '</div></div></button>';
    openDialog(bar('Renfo guidé') + coachBubble({ who: 'lina', text: 'Choisis ta séance. Je lance le chrono et je t\'annonce chaque mouvement.' }) +
      (planned.length ? head('Au programme', '') + planned.map((s, i) => tile('open', s.id, i ? 'step' : 'squat', esc(s.name), E.DAY_NAMES[s.day] + (entryFor(s.id) ? ' · faite' : ''), s.min * 60)).join('') : '') +
      head('À la carte', '') + P.ROUTINES.map(r => tile('routine', r.id, r.photo, r.title, r.sub, P.seconds(r.steps))).join(''), 'full');
  }
  function play(steps, done, title) {
    openDialog('<div class="player" id="player"></div>', 'full flush');
    P.ready($('#player'), steps, done, esc(title));
  }

  /* ---------- Courir sans montre ---------- */
  function startLive(s) {
    const steps = L.flatten(s.steps).map(x => {
      const effort = x.type === 'interval' || x.effort === 'threshold';
      const climb = effort ? effortPace(x, s) : null;
      const shown = effort ? climb : targetPace(x, s);
      const r = E.paceRange(state.profile, x.effort === 'max' ? 'vma' : x.effort, currentBump());
      const alerts = state.profile.beep !== false && (x.alert || x.flat);
      return Object.assign({}, x, { feel: E.FEEL[x.effort][0], range: alerts && r ? r : null,
        goal: shown && r ? E.parsePace(String(effort ? climb.text : shown).split(' ')[0]) : 0 });
    });
    openDialog('<div class="player live" id="player"></div>', 'full flush');
    L.open($('#player'), steps, result => {
      if (!result) { openSession(s.id); return toast('Séance arrêtée avant une minute : rien d\'enregistré.'); }
      const before = entryFor(s.id);
      const entry = Object.assign({ id: before ? before.id : Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        sessionId: s.id, date: todayISO(), name: s.name, sport: 'run', hrAvg: '', hrMax: '', hr1: '', hr2: '', rpe: C.plannedRpe(s), pain: 0, comment: '', target: C.plannedRpe(s) }, result);
      const w = weekData(); w.locked = w.locked || {}; w.locked[s.id] = s;
      state.journal = state.journal.filter(e => e.id !== entry.id).concat(entry);
      save(); render(); logForm(s, entry);
    });
  }

  /* ---------- Montre ---------- */
  const CHECKLIST = [
    'Profil Trail Running : désactiver les alertes d\'allure (Paramètres de l\'activité > Alertes).',
    'Désactiver Auto Pause sur sentier technique.',
    'Écran 1 : temps, FC, distance, ascension totale.',
    'Écran 2 : temps du tour, GAP (allure ajustée à la pente) si disponible, sinon vitesse ascensionnelle.',
    'Activer ClimbPro sur les parcours avec trace chargée.',
    'Auto Lap désactivé pendant les séances structurées.',
    'Vérifier les zones FC de la montre (Réglages utilisateur) : les mêmes que dans l\'app.',
    'Fermer Garmin Express avant de brancher la montre pour copier les fichiers.'
  ];
  function watchGuide() {
    const checks = state.checks || [];
    openDialog(bar('Fenix 6X Pro') + head('Installer une séance', '') + '<div class="card"><ol>' +
      '<li>Dans une séance, touche « Envoyer à ma montre » (ou prends toute la semaine avec le bouton ci-dessous et décompresse le .zip).</li>' +
      '<li>Branche la montre en USB. Elle se présente en <b>MTP</b> : Windows l\'affiche dans l\'Explorateur ; sur Mac le Finder ne la voit pas, essaie un outil gratuit comme <b>OpenMTP</b>.</li>' +
      '<li>Copie les fichiers dans <b>GARMIN/NewFiles/</b> (à défaut <b>GARMIN/Workouts/</b>).</li>' +
      '<li>Débranche et laisse la montre traiter les fichiers.</li>' +
      '<li>Sur la montre : Course ou Trail &gt; menu (maintenir UP) &gt; Entraînement &gt; Mes entraînements.</li></ol>' +
      '<div class="muted">Traces GPX : même dossier, elles apparaissent dans Navigation &gt; Parcours.</div><button class="btn block" data-act="zip">Toute la semaine en .fit (.zip)</button></div>' +
      head('Réglages conseillés', '') + '<div class="card checklist">' + CHECKLIST.map((c, i) => '<label><input type="checkbox" data-check="' + i + '"' + (checks[i] ? ' checked' : '') + '><span>' + esc(c) + '</span></label>').join('') + '<div class="muted">Les intitulés de menus varient selon le firmware.</div></div>' +
      head('Limites', '') + '<div class="card muted">Une page web ne peut ni écrire sur la montre ni synchroniser avec Garmin Connect. Connect n\'importe ni le JSON ni les .fit de séance : le bouton de partage d\'une séance donne le texte à recopier à la main. Les données restent dans ce navigateur.</div>', 'full');
  }

  /* ---------- Réglages ---------- */
  const row = (act, ic, label, data) => '<button data-act="' + act + '"' + (data || '') + '>' + icon(ic) + '<span>' + label + '</span>' + icon('chevron') + '</button>';
  const group = (title, rows) => '<h3 class="grouptitle">' + title + '</h3><div class="group">' + rows.join('') + '</div>';
  function viewMe() {
    const to = id => ' data-to="' + id + '"';
    return '<div class="subhead"><button class="round" data-act="goto" data-tab="week" aria-label="Retour">' + icon('back') + '</button><h3>Paramètres</h3></div>' +
      '<button class="me" data-act="editProfile">' + face('', state.profile.avatar, firstName()) + '<span><b>' + esc(firstName() || 'Mon profil') + '</b><small>' +
      (state.profile.since ? 'Membre depuis ' + E.fromISO(state.profile.since).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : 'Ajoute ton prénom') + '</small></span>' + icon('chevron') + '</button>' +
      group('Ton profil', [row('prefs', 'user', 'Compte et repères', to('physio')), row('prefs', 'calendar', 'Mon entraînement', to('mode')), row('watchGuide', 'watch', 'Montre Garmin'), row('wireless', 'watch', 'Envoi sans câble'),
        row('runner', 'radar', 'Ma carte coureur'), row('prefs', 'journal', 'Mes données et sauvegarde', to('backup'))]) +
      group('Centre d\'aide', [row('faq', 'info', 'FAQ'), row('guide', 'bolt', 'Les intensités'), row('formeInfo', 'progress', 'Comment la forme est calculée')]) +
      group('Paramètres', [row('prefs', 'share', 'Photos des séances', to('photos')), row('logout', 'back', 'Se déconnecter')]) +
      '<h3 class="grouptitle">Mes allures</h3>' + pacesCard() +
      '<p class="version">Trail Coach 2.0</p>';
  }
  function viewSettings() {
    const p = state.profile, m = state.mode;
    const n = 'type="number" inputmode="numeric" min="0"';
    const zones = ['easy', 'steady', 'threshold'].map((z, i) => { const r = E.hrRange(p, z); return r ? ['Tranquille', 'Soutenu', 'Rapide'][i] + ' ' + r[0] + '-' + r[1] : ''; }).filter(Boolean).join(' · ');
    const paces = ['easy', 'threshold', 'vma'].map((z, i) => { const r = E.paceRange(p, z, 0); return r ? ['Tranquille', 'Rapide', 'Très rapide'][i] + ' ' + E.fmtPace(r[0]) + '-' + E.fmtPace(r[1]) : ''; }).filter(Boolean).join(' · ') || 'pas encore mesurés';
    return '<div class="subhead"><button class="round" data-act="goto" data-tab="settings" aria-label="Retour">' + icon('back') + '</button><h3>Réglages</h3></div><form id="settings">' +
      '<i id="s-mode"></i>' + head('Mode', '') + '<div class="card">' + select('type', 'Mode d\'entraînement', Object.entries(E.MODES), m.type) +
      '<div class="grid" id="race"' + (m.type === 'objectif' ? '' : ' hidden') + '>' + field('raceDate', 'Date de course', m.raceDate, 'type="date"') + field('raceKm', 'Distance (km)', m.raceKm, n) + field('raceDplus', 'D+ (m)', m.raceDplus, n) + '</div>' +
      select('cycleLength', 'Cycle', [[4, '3 semaines de charge + 1 allégée'], [3, '2 semaines de charge + 1 allégée']], p.cycleLength) + '</div>' +
      head('Disponibilités', '') + '<div class="card"><div class="grid">' +
      select('sessions', 'Courses / semaine', [1, 2, 3, 4, 5, 6].map(v => [v, v]), p.sessions) + select('longDay', 'Jour de la longue', E.DAY_NAMES.map((d, i) => [i, d]), p.longDay) +
      select('strength', 'Renfo / semaine', [[0, '0'], [1, '1'], [2, '2']], p.strength) + select('terrain', 'Terrain', [['vallonne', 'Collines / sentiers'], ['mixte', 'Plat et collines'], ['court', 'Côtes courtes'], ['plat', 'Plat, escaliers, tapis']], p.terrain) +
      '</div><label>Jours disponibles</label><div class="days">' + E.DAY_NAMES.map((d, i) => '<label><input type="checkbox" name="day" value="' + i + '"' + (p.days.includes(i) ? ' checked' : '') + '>' + d + '</label>').join('') + '</div></div>' +
      '<i id="s-physio"></i>' + head('Physiologie', '') + '<div class="card"><div class="grid">' + field('firstName', 'Prénom', p.firstName || '', 'maxlength="30"') + field('weight', 'Poids (kg)', p.weight || '', 'type="number" min="35" max="150"') + field('vma', 'Vitesse maxi, VMA (km/h)', p.noPace ? '' : p.vma, 'type="number" min="8" max="26" step="0.1"') + field('ref10k', 'Allure 10 km (min:s)', p.noPace ? '' : p.ref10k, 'placeholder="4:26"') +
      field('hrMax', 'FC max réelle', p.hrMax, n) + field('hrRest', 'FC repos', p.hrRest, n) + field('lthr', 'FC sur effort long et dur', p.lthr, n) + '</div>' +
      '<h4>Mettre à jour avec un chrono récent</h4>' + raceFields({}) +
      '<p class="muted">Tu as observé 179 bpm sur ta référence : ta FC max est au moins à ce niveau. L\'app ne la devine pas.</p>' +
      '<p class="muted"><b>' + esc(E.hrMethod(p)) + '</b>' + (zones ? '<br>' + zones : '') + '<br>Repères plat (min/km) : ' + paces + '</p>' +
      '<div class="checklist"><label><input type="checkbox" name="beep"' + (p.beep !== false ? ' checked' : '') + '><span>La montre bipe hors allure (Easy Run et efforts sur le plat)</span></label></div></div>' +
      head('Charge récente et douleurs', '') + '<div class="card"><div class="grid">' + field('weeklyMin', 'Course / sem. (min)', p.weeklyMin, n) + field('weeklyDplus', 'D+ / sem. (m)', p.weeklyDplus, n) + field('longMin', 'Plus longue (min)', p.longMin, n) + '</div>' +
      '<label for="f-pains">Douleurs ou antécédents (notes)</label><textarea id="f-pains" name="pains" maxlength="600">' + esc(p.pains) + '</textarea></div>' +
      '<button class="btn primary block" type="submit">Enregistrer</button></form>' +
      '<i id="s-photos"></i>' + head('Photos des séances', 'Les tiennes remplacent celles de l\'app') + '<div class="card"><div class="btns" style="margin:0"><button class="btn" data-act="addPhoto">Ajouter des photos</button>' + (photos.length ? '<button class="btn" data-act="clearPhotos">Retirer (' + photos.length + ')</button>' : '') + '</div><input type="file" id="photos" accept="image/*" multiple hidden></div>' +
      '<i id="s-backup"></i>' + head('Sauvegarde', '') + '<div class="card"><div class="btns" style="margin:0"><button class="btn" data-act="export">Exporter</button><button class="btn" data-act="import">Importer</button></div><button class="btn block" data-act="restart">Redémarrer le cycle cette semaine</button><button class="btn block" data-act="wizard">Revoir l\'accueil guidé</button><input type="file" id="file" accept=".json,application/json" hidden></div>';
  }

  function saveSettings(form) {
    const f = new FormData(form), p = state.profile;
    const pace = f.get('ref10k').trim();
    if (pace && !E.parsePace(pace)) { toast('Allure attendue au format 4:26.'); return; }
    if (racesFrom(Object.fromEntries(f.entries())) === false) { toast(BAD_TIME); return; }
    const days = f.getAll('day').map(Number);
    if (!days.length) { toast('Choisis au moins un jour.'); return; }
    ['vma', 'ref10k', 'hrMax', 'hrRest', 'lthr', 'weeklyMin', 'weeklyDplus', 'longMin', 'pains', 'terrain', 'firstName', 'weight'].forEach(k => { p[k] = f.get(k).trim(); });
    ['sessions', 'longDay', 'strength', 'cycleLength'].forEach(k => { p[k] = Number(f.get(k)); });
    const perf = racesFrom(Object.fromEntries(f.entries()));
    if (perf) Object.assign(p, perf);
    if (p.noPace && (perf || p.vma || p.ref10k)) p.noPace = false;
    p.days = days; p.beep = f.has('beep'); p.configured = true;
    state.mode = { type: f.get('type'), raceDate: f.get('raceDate'), raceKm: f.get('raceKm'), raceDplus: f.get('raceDplus') };
    save(); toast('Réglages enregistrés, plan recalculé.'); goto('week');
  }

  /* Chronos récents : on en déduit VMA et allure 10 km. */
  const RACES = [['race5', '5 km', 5, '22:30'], ['race10', '10 km', 10, '45:00'], ['raceHalf', 'Semi-marathon', 21.1, '1:40']];
  const raceFields = d => '<div class="grid">' + RACES.map(([n, label, , ex]) => field(n, label, d[n] || '', 'placeholder="' + ex + '"')).join('') +
    field('otherKm', 'Autre distance (km)', d.otherKm || '', 'type="number" step="0.1" min="1.5" max="100"') + field('otherTime', 'Temps sur cette distance', d.otherTime || '', 'placeholder="42:34"') + '</div>';
  /* Renvoie null si rien n'est saisi, false si un chrono est illisible. */
  function racesFrom(d) {
    const list = RACES.map(([n, , km]) => [d[n], km]).concat([[d.otherTime, num(d.otherKm)]]).filter(x => String(x[0] || '').trim());
    if (!list.length) return null;
    return E.fromRaces(list.map(([text, km]) => ({ km, sec: E.parseTime(text, km) }))) || false;
  }
  const BAD_TIME = 'Chrono illisible : écris-le comme 45:00 ou 1:40:00, avec sa distance.';

  /* ---------- Accueil guidé ---------- */
  function wizardStep() {
    const p = state.profile, d = wizard.data, i = wizard.i;
    const choice = (name, value, title, sub, type) => '<label class="choice"><input type="' + (type || 'radio') + '" name="' + name + '" value="' + value + '"' + ([].concat(d[name]).map(String).includes(String(value)) ? ' checked' : '') + '><span><b>' + title + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span></label>';
    const pages = [
      ['sunset', 'Ton coach trail personnel.', 'Des semaines construites pour toi, des séances guidées et ta montre prête avant chaque sortie.', ''],
      ['summit', 'Tu veux quoi ?', 'Aucune date de course obligatoire.', choice('type', 'progression', 'Progresser', 'Côtes, vitesse et longues en rotation') + choice('type', 'entretien', 'Garder la forme', 'Un volume stable, toute l\'année') + choice('type', 'dplus', 'Encaisser du D+', 'Priorité à la montagne') + choice('type', 'vitesse', 'Aller plus vite', 'Blocs rapides et fractionné')],
      ['forest', 'Quand cours-tu ?', 'Coche tes jours : une séance par jour coché, 6 au maximum.', '<div class="choices">' + E.DAY_NAMES.map((n, k) => choice('days', k, n, '', 'checkbox')).join('') + '</div>'],
      ['climb', 'Ton terrain ?', 'Coche tout ce que tu as : je fais les deux.', choice('terrain', 'vallonne', 'Collines et sentiers', 'Des montées de plus de 5 minutes', 'checkbox') + choice('terrain', 'court', 'Côtes courtes', '', 'checkbox') + choice('terrain', 'plat', 'Terrains plats', 'Routes, chemins, piste', 'checkbox')],
      ['ridge', 'Tes derniers chronos', 'Un seul suffit. Rien de récent ? Laisse vide.', raceFields(d) + '<div class="grid">' + field('hrMax', 'FC max (facultatif)', d.hrMax, 'type="number"') + field('hrRest', 'FC repos (facultatif)', d.hrRest, 'type="number"') + '</div>'],
      wizard.signup || p.noPace
        ? ['climb', 'Ta semaine de test.', 'Sans chrono, c\'est elle qui règle tes allures. Tu en as un ? Touche « Retour ».', choice('test', 'oui', 'Semaine de test', '6 minutes à fond sur le plat, le reste facile')]
        : ['climb', 'Une semaine de test ?', 'Tu n\'as saisi aucun chrono.', choice('test', 'oui', 'Oui, teste-moi', '6 minutes à fond sur le plat, le reste facile') + choice('test', 'non', 'Non', 'Je garde mes allures actuelles')]
    ];
    const steps = i === 5 ? 6 : 5;
    const [img, title, sub, body] = pages[i];
    openDialog('<form id="wizard" class="wizard"><img class="bg" alt="" src="photos/' + img + '.jpg"><div class="veil"></div><div class="inner"><div class="segments">' + pages.slice(0, steps).map((_, k) => '<i class="' + (k <= i ? 'done' : '') + '"></i>').join('') + '</div>' +
      '<div class="spacer"></div>' + (i === 0 ? '<div class="brand">' + A.LOGO + 'Trail Coach</div>' : '') + '<h2>' + title + '</h2><p>' + sub + '</p>' + body +
      '<button class="btn primary block" type="submit">' + (i === 0 ? 'Commencer' : i === pages.length - 1 ? 'Créer mon plan' : 'Continuer') + '</button>' +
      (wizard.signup && i <= 1 ? '' : '<button class="btn ghost block" type="button" data-act="' + (i ? 'wizardBack' : 'skipWizard') + '">' + (i ? 'Retour' : 'Passer') + '</button>') + '</div></form>', 'full flush');
  }
  /* ---------- Identification : le profil au premier lancement, puis « Bon retour » ---------- */
  const firstName = () => String(state.profile.firstName || '').trim();
  const avatarOk = v => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v || '') ? v : '';
  const face = (cls, src, name) => avatarOk(src) ? '<img class="face ' + cls + '" alt="" src="' + src + '">' : '<span class="face ' + cls + '" aria-hidden="true">' + esc((name || '?').charAt(0).toUpperCase()) + '</span>';
  const scene = (img, body) => '<img class="bg" alt="" src="photos/' + img + '.jpg"><div class="veil"></div><div class="inner"><div class="brand">' + A.LOGO + 'Trail Coach</div><div class="spacer"></div>' + body;
  let draftAvatar = '';
  /* Compte propre à l'appareil : rangé à part, il ne part ni dans l'export ni dans la synchro. */
  const AUTH = 'trail-coach-auth';
  const auth = () => { try { return JSON.parse(localStorage.getItem(AUTH)) || null; } catch (err) { return null; } };
  const setAuth = a => { try { localStorage.setItem(AUTH, JSON.stringify(a)); } catch (err) { toast('Impossible d\'enregistrer le compte sur cet appareil.'); } };
  const locked = () => { if (Account.online()) return !Account.session(); const a = auth(); return !a || !!a.out; };
  /* Le mot de passe n'est jamais gardé en clair. Sans HTTPS ni localhost, le navigateur ne sait pas le chiffrer : e-mail seul. */
  const canHash = !!(window.crypto && crypto.subtle);
  const hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
  async function digest(password, salt) {
    if (!canHash) return '';
    const enc = new TextEncoder(), key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 150000 }, key, 256));
  }
  const pwField = (label, mode) => canHash ? '<label for="f-pw">' + label + '</label><input id="f-pw" name="password" type="password" required minlength="6" autocomplete="' + mode + '">' : '';
  const emailField = (value, fixed) => '<label for="f-mail">Adresse e-mail</label><input id="f-mail" name="email" type="email" required autocomplete="email"' + (fixed ? ' readonly' : '') + ' value="' + esc(value || '') + '">';
  const note = () => '<p class="fine">' + (Account.online() ? 'Ton compte te suit sur tous tes appareils.' : 'Ton compte reste sur cet appareil.') + '</p>';
  const link = (act, label) => '<button class="btn link block" type="button" data-act="' + act + '">' + label + '</button>';

  function signup(edit) {
    draftAvatar = avatarOk(state.profile.avatar);
    openDialog('<form id="signup" class="wizard"' + (edit ? ' data-edit="1"' : '') + '>' + scene('summit', '<h2>' + (edit ? 'Mon profil' : 'Crée ton compte.') + '</h2><p>Ton programme, à ton nom.</p>' +
      '<label class="picker" for="avatarFile"><span id="avatarPreview">' + face('big', draftAvatar, firstName()) + '</span><small>Ajouter ma photo (facultatif)</small></label><input type="file" id="avatarFile" accept="image/*" hidden>' +
      '<label for="f-who">Ton prénom</label><input id="f-who" name="firstName" maxlength="30" required autocomplete="given-name" value="' + esc(firstName()) + '">' +
      emailField(Account.online() ? (Account.session() || {}).email : (auth() || {}).email, edit && Account.online()) + (edit ? '' : pwField('Mot de passe (6 caractères minimum)', 'new-password')) +
      '<button class="btn primary block" type="submit">' + (edit ? 'Enregistrer' : 'Créer mon compte') + '</button>' +
      (edit ? '<button class="btn link block" type="button" data-act="close">Annuler</button>' : (Account.online() ? link('backToLogin', 'J\'ai déjà un compte') : '') + note()) + '</div>') + '</form>', 'full flush');
  }
  async function saveSignup(form) {
    const f = new FormData(form), name = f.get('firstName').trim(), email = f.get('email').trim().toLowerCase(), edit = !!form.dataset.edit;
    if (!name) return toast('Écris ton prénom.');
    const p = state.profile, isNew = !p.since;
    let confirm = false;
    if (Account.online()) {
      if (!edit) {
        try { confirm = await Account.signUp(email, f.get('password')) === 'confirm'; }
        catch (err) { return toast(err.message); }
      }
    } else if (edit) setAuth(Object.assign({}, auth(), { email }));
    else {
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      setAuth({ email, salt, hash: await digest(f.get('password') || '', salt), out: false });
    }
    p.firstName = name; p.avatar = draftAvatar; p.since = p.since || E.toISO(new Date());
    save(); render(); seen();
    if (confirm) return waitConfirm(email, f.get('password'));
    if (isNew && !p.configured) { startWizard(); wizard.i = 1; wizard.signup = true; return wizardStep(); }
    closeDialog();
    if (isNew) ready();
  }
  function login(reset) {
    const cloud = Account.online();
    openDialog('<form id="login" class="wizard"' + (reset ? ' data-reset="1"' : '') + '>' + scene('sunset', '<h2>' + (reset ? 'Mot de passe oublié.' : 'Connexion') + '</h2><p>' +
      (!reset ? 'Content de te revoir.' : cloud ? 'Je t\'envoie un lien par e-mail.' : 'Écris l\'e-mail de ce compte, puis ton nouveau mot de passe.') + '</p>' +
      emailField('') + (reset && cloud ? '' : pwField(reset ? 'Nouveau mot de passe' : 'Mot de passe', reset ? 'new-password' : 'current-password')) +
      '<button class="btn primary block" type="submit">' + (!reset ? 'Se connecter' : cloud ? 'Envoyer le lien' : 'Enregistrer et entrer') + '</button>' +
      (reset ? link('backToLogin', 'Retour') : (canHash || cloud ? link('forgot', 'Mot de passe oublié ?') : '') + (cloud ? link('createAccount', 'Créer un compte') : '')) + note() + '</div>') + '</form>', 'full flush');
  }
  /* En attente du clic dans l'e-mail : les identifiants restent en mémoire, un seul bouton suffit pour entrer. */
  let pending = null;
  function waitConfirm(email, password) {
    pending = { email, password };
    openDialog('<div class="wizard">' + scene('ridge', '<h2>Vérifie tes e-mails.</h2><p>Je viens d\'écrire à <b>' + esc(email) + '</b>.</p>' +
      '<ul class="hello"><li><b>1</b><span>Ouvre l\'e-mail « Confirm your signup »</span></li><li><b>2</b><span>Touche le lien dedans</span></li><li><b>3</b><span>Reviens ici</span></li></ul>' +
      '<button class="btn primary block" data-act="confirmed">C\'est fait, entrer</button>' + link('resend', 'Renvoyer l\'e-mail') + link('createAccount', 'Changer d\'adresse') +
      '<p class="fine">Rien reçu ? Regarde dans les indésirables.</p></div>') + '</div>', 'full flush');
  }
  /* quiet : nouvel essai au retour sur l'app, sans message si l'adresse n'est pas encore confirmée. */
  async function confirmed(quiet) {
    if (!pending || Account.session()) return;
    try { await Account.signIn(pending.email, pending.password); }
    catch (err) { if (quiet !== true) toast(err.message); return; }
    pending = null;
    await enter();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) confirmed(true); });

  /* Après un lien « mot de passe oublié » reçu par e-mail. */
  function choosePassword() {
    openDialog('<form id="newpw" class="wizard">' + scene('sunset', '<h2>Nouveau mot de passe.</h2><p>Choisis-le, puis c\'est reparti.</p>' +
      pwField('Nouveau mot de passe', 'new-password') + '<button class="btn primary block" type="submit">Enregistrer</button></div>') + '</form>', 'full flush');
  }
  async function enter() {
    try { await Account.sync(); } catch (err) { toast('Synchro impossible pour l\'instant : ' + err.message); }
    closeDialog(); goto('week');
    if (!firstName()) return signup(true);
    if (!state.profile.configured) { startWizard(); wizard.i = 1; wizard.signup = true; return wizardStep(); }
    welcome();
  }
  async function doLogin(form) {
    const f = new FormData(form), email = f.get('email').trim().toLowerCase(), password = f.get('password') || '';
    if (Account.online()) {
      try {
        if (form.dataset.reset) { await Account.recover(email); login(); return toast('Si un compte existe, le lien est parti. Regarde tes e-mails.'); }
        await Account.signIn(email, password);
      } catch (err) { return toast(err.message); }
      return enter();
    }
    const a = auth();
    if (!a || email !== a.email) return toast('Aucun compte avec cette adresse sur cet appareil.');
    if (form.dataset.reset) a.hash = await digest(password, a.salt);
    else if (a.hash && await digest(password, a.salt) !== a.hash) return toast('Mot de passe incorrect.');
    a.out = false; setAuth(a); closeDialog(); goto('week'); welcome();
  }
  async function logout() {
    G.setKey('');
    if (Account.online()) await Account.signOut();
    else setAuth(Object.assign({}, auth(), { out: true }));
    try { sessionStorage.removeItem('trail-coach-hello'); } catch (err) { /* navigation privée */ }
    login();
  }
  const gate = () => {
    if (Account.online()) { if (!Account.session()) { if (Account.linked()) login(); else signup(); } }
    else if (!auth()) signup(); else if (auth().out) login();
  };
  const seen = () => { try { sessionStorage.setItem('trail-coach-hello', '1'); } catch (err) { /* navigation privée */ } };
  const wasSeen = () => { try { return !!sessionStorage.getItem('trail-coach-hello'); } catch (err) { return false; } };
  const upcoming = () => current.sessions.filter(s => s.sport !== 'rest' && dateOf(s) >= todayISO() && !entryFor(s.id));
  const sessionLine = s => '<li><b>' + esc(longDate(E.fromISO(dateOf(s)))) + '</b><span>' + esc(title(s)) + ' · ' + fmtMin(s.min) + '</span></li>';
  function ready() {
    /* Inscription en fin de semaine : on montre la première semaine complète. */
    let runs = current.sessions.filter(s => s.sport === 'run'), when = 'voici ta semaine';
    if (!runs.length) {
      const next = E.generateWeek(state, E.addDays(new Date(), 7));
      runs = next.sessions.filter(s => s.sport === 'run').map(s => Object.assign({ monday: next.monday }, s));
      when = 'ta première semaine commence lundi';
    }
    openDialog('<div class="wizard">' + scene('ridge', '<h2>Ton programme est prêt, ' + esc(firstName()) + '.</h2><p>Qualité, footing, sortie longue : ' + when + '.</p>' +
      '<ul class="hello">' + runs.map(sessionLine).join('') + '</ul>' +
      '<button class="btn primary block" data-act="close">C\'est parti</button></div>') + '</div>', 'full flush');
  }
  function welcome() {
    seen();
    const next = upcoming()[0], n = streak();
    openDialog('<div class="wizard">' + scene('sunset', face('big', state.profile.avatar, firstName()) + '<h2>Bon retour, ' + esc(firstName()) + '.</h2>' +
      '<p>' + (n > 1 ? n + ' semaines d\'affilée. On continue la série ?' : 'Une séance à la fois. La prochaine t\'attend.') + '</p>' +
      (next ? '<ul class="hello">' + sessionLine(next) + '</ul>' : '<p>Semaine bouclée, profite de la récupération.</p>') +
      '<button class="btn primary block" data-act="close">Voir ma semaine</button></div>') + '</div>', 'full flush');
  }

  function startWizard() {
    const p = state.profile;
    wizard = { i: 0, data: { type: state.mode.type === 'objectif' ? 'progression' : state.mode.type, days: p.days.slice(), terrain: p.terrain === 'mixte' ? ['vallonne', 'plat'] : [p.terrain], hrMax: p.hrMax, hrRest: p.hrRest } };
    // Premier réglage : obligatoire jusqu'au bout.
    if (!p.configured) { wizard.i = 1; wizard.signup = true; }
    wizardStep();
  }
  function wizardNext(form) {
    const f = new FormData(form), d = wizard.data;
    if (wizard.i === 2) { if (!f.getAll('days').length) return toast('Coche au moins un jour.'); d.days = f.getAll('days').map(Number); }
    else if (wizard.i === 3) { if (!f.getAll('terrain').length) return toast('Coche au moins un terrain.'); d.terrain = f.getAll('terrain'); }
    else for (const [k, v] of f.entries()) d[k] = v;
    if (wizard.i < 4) { wizard.i++; return wizardStep(); }
    // Aucun chrono : on propose la semaine de test avant de créer le plan.
    if (wizard.i === 4 && racesFrom(d) === null) { d.test = wizard.signup || state.profile.noPace ? 'oui' : d.test || 'oui'; wizard.i = 5; return wizardStep(); }
    const perf = racesFrom(d);
    if (perf === false) return toast(BAD_TIME);
    const p = state.profile;
    ['hrMax', 'hrRest'].forEach(k => { p[k] = d[k]; });
    const has = v => d.terrain.includes(v);
    p.terrain = has('vallonne') ? (has('plat') ? 'mixte' : 'vallonne') : has('court') ? 'court' : 'plat';
    if (perf) Object.assign(p, perf);
    if (perf) p.noPace = false; else if (wizard.signup) p.noPace = true; // aucune allure inventée
    p.testWeek = !perf && d.test === 'oui' ? E.toISO(E.mondayOf(new Date())) : '';
    p.days = d.days; p.sessions = Math.min(6, d.days.length); p.longDay = d.days.includes(6) ? 6 : d.days.includes(5) ? 5 : d.days[d.days.length - 1];
    p.configured = true;
    if (state.mode.type !== 'objectif') state.mode.type = d.type;
    if (wizard.fresh) state.cycleStart = E.toISO(E.mondayOf(new Date()));
    // Semaine déjà finie : le test passe à la suivante.
    if (p.testWeek && !E.generateWeek(state, new Date()).testWeek) p.testWeek = E.toISO(E.addDays(E.mondayOf(new Date()), 7));
    const fromSignup = wizard.signup;
    save(); closeDialog(); goto('week');
    if (fromSignup) ready(); else toast('Ton plan est prêt.');
  }

  /* ---------- Feuilles d'action ---------- */
  function manageSheet() {
    const ov = state.weeks[current.key] || {};
    const action = (act, ic, title, sub) => '<button class="action" data-act="' + act + '">' + icon(ic) + '<span>' + title + '<small>' + sub + '</small></span></button>';
    openDialog(bar('Gérer mon plan') + '<h4>Dominante de la semaine</h4><div class="wrap">' +
      Object.keys(E.THEMES).map(k => '<button class="pill' + ((ov.theme || 'auto') === k ? ' on' : '') + '" data-act="theme" data-v="' + k + '">' + esc(k === 'auto' ? 'Auto : ' + E.THEMES[current.autoTheme] : E.THEMES[k]) + '</button>').join('') +
      '</div><h4>Adapter</h4>' + action('pain', 'plus', 'J\'ai mal', 'Retirer l\'intensité ou la course') + action('fatigue', 'rest', 'Je suis fatigué', 'Volume -30 %') +
      action('faster', 'bolt', 'Trop lent, trop facile', 'Plus de rythme, répétitions en plus') + action('softer', 'run', 'Trop dur', 'Moins de répétitions') + action('time', 'calendar', 'Pas le temps', 'Garder l\'essentiel') +
      (ov.mods && Object.keys(ov.mods).length ? action('reset', 'back', 'Annuler les adaptations', 'Revenir au plan de départ') : ''));
  }
  function preview(text) {
    openDialog(bar('Export') + '<pre id="preview">' + esc(text) + '</pre><button class="btn primary block" data-act="copy">Copier</button>');
  }

  /* Sur téléphone, Garmin Connect ne sait pas lire un fichier .fit de séance (chargement sans fin) : on n'en propose pas l'ouverture. */
  const onPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const G = window.TrailGarmin;
  let watchId = '';
  /* Réglage unique de l'envoi sans câble ; les étapes à recopier restent en secours. */
  function watchSetup(s) {
    watchId = s ? s.id : '';
    openDialog(bar('Sans câble') + '<p>Ta séance passe par <b>Intervals.icu</b> (gratuit), qui la pousse dans Garmin Connect. À régler une seule fois.</p>' +
      '<ol><li>Crée un compte sur <a href="https://intervals.icu" target="_blank" rel="noopener">intervals.icu</a>.</li>' +
      '<li>Dans <b>Settings</b>, connecte Garmin et coche <b>Upload planned workouts</b>.</li>' +
      '<li>Toujours dans Settings, section <b>Developer Settings</b>, copie ta <b>API Key</b>.</li></ol>' +
      '<form id="icu"><label for="f-icu">Colle ta clé ici</label><input id="f-icu" name="key" type="password" autocomplete="off" required value="' + esc(G.key()) + '">' +
      '<button class="btn primary block" type="submit">' + (s ? 'Enregistrer et envoyer' : 'Enregistrer') + '</button></form>' +
      '<p class="muted">La clé reste sur cet appareil. Elle donne accès à ton compte Intervals.icu.</p>' +
      (G.key() ? '<button class="btn block" data-act="icuRemove">Retirer la clé</button>' : '') +
      (s ? '<h4>Sinon, à recopier dans Garmin Connect (Entraînements)</h4><pre id="preview">' + esc(X.toText(s, state.profile)) + '</pre><button class="btn block" data-act="copy">Copier les étapes</button>' : ''));
  }
  async function sendWatch(s) {
    toast('Envoi en cours…');
    const date = dateOf(s) < todayISO() ? todayISO() : dateOf(s);
    try { await G.send([{ session: s, date }], state.profile); }
    catch (err) { return toast(err.message); }
    openDialog(bar('Envoyée') + '<p><b>' + esc(title(s)) + '</b> est partie, pour le ' + esc(longDate(E.fromISO(date))) + '.</p>' +
      '<ol><li>Ouvre <b>Garmin Connect</b> et laisse la montre se synchroniser.</li><li>Sur la montre : Course ou Trail, maintiens <b>UP</b>, Entraînement &gt; Mes entraînements ou Calendrier.</li></ol>' +
      '<p class="muted">Compte quelques minutes la première fois.</p>');
  }
  function saveIcu(form) {
    G.setKey(new FormData(form).get('key'));
    const s = watchId && find(watchId);
    if (s) return sendWatch(s);
    closeDialog(); toast('Clé enregistrée.');
  }

  /* ---------- Actions ---------- */
  function setMods(patch) {
    const w = weekData();
    w.mods = Object.assign({}, w.mods, patch);
    save(); closeDialog(); goto(tab === 'coach' ? 'week' : tab); toast('Semaine recalculée.');
  }
  function goto(next) {
    if (next === 'week') weekOffset = 0;
    tab = next; render(); window.scrollTo(0, next === 'coach' ? document.body.scrollHeight : 0);
  }

  const actions = {
    goto: el => { closeDialog(); goto(el.dataset.tab); },
    prev: () => { weekOffset--; render(); },
    next: () => { weekOffset++; render(); },
    today: () => { weekOffset = 0; render(); },
    jump: el => {
      const offset = Number(el.dataset.offset);
      if (!el.dataset.home && $('#swipe') && (offset === 0 || offset === 1)) return showPane(offset, true);
      weekOffset = offset; pane = 0; tab = 'week'; render(); window.scrollTo(0, 0);
    },
    manage: manageSheet,
    theme: el => { weekData().theme = el.dataset.v; save(); closeDialog(); render(); toast('Semaine recalculée.'); },
    fatigue: () => setMods({ fatigue: true, intensity: Math.min(0, currentBump()) }),
    faster: () => {
      const m = state.weeks[current.key]?.mods || {};
      if (m.pain || m.fatigue) { closeDialog(); return toast('Annule d\'abord la douleur ou la fatigue déclarée.'); }
      if (currentBump() >= 2) { closeDialog(); return toast('Maximum atteint : au-delà, c\'est le cramage.'); }
      setMods({ intensity: currentBump() + 1 });
    },
    softer: () => setMods({ intensity: Math.max(-2, currentBump() - 1) }),
    reset: () => { delete weekData().mods; save(); closeDialog(); render(); toast('Adaptations annulées.'); },
    pain: () => openDialog(bar('J\'ai mal') + '<form id="painForm">' + select('area', 'Où ?', Object.entries(E.PAIN_AREAS), 'mollet') +
      field('level', 'Intensité (1-10)', 3, 'type="number" inputmode="numeric" min="1" max="10" required') +
      '<p class="muted">1-4 : course facile sur plat. 5-6 : sans impact. 7+ : repos et avis médical. Douleur soudaine, gonflement ou boiterie : consulte sans attendre.</p>' +
      '<button class="btn primary block" type="submit">Adapter ma semaine</button></form>'),
    time: () => openDialog(bar('Pas le temps') + '<form id="timeForm">' + select('sessions', 'Courses possibles', [0, 1, 2, 3, 4].map(v => [v, v]), 2) +
      field('maxMin', 'Durée max par séance (min)', 45, 'type="number" inputmode="numeric" min="20" max="300" required') + '<button class="btn primary block" type="submit">Recalculer</button></form>'),
    reorder: openReorder,
    saveOrder: saveOrder,
    renfo: renfoHub,
    routine: el => { const r = P.ROUTINES.find(x => x.id === el.dataset.id); play(r.steps, () => { logForm(null, logRoutine(r)); toast('Bravo ! Dis-moi comment c\'était.'); }, r.title); },
    beginPlayer: () => P.begin(),
    play: el => { const s = find(el.dataset.id); play(s.steps, () => { logForm(s, entryFor(s.id)); toast('Bravo ! Dis-moi comment c\'était.'); }, s.name); },
    live: el => startLive(find(el.dataset.id)),
    liveToggle: () => L.toggle(),
    liveSkip: () => L.skip(1),
    livePrev: () => L.skip(-1),
    liveVoice: () => L.mute(),
    liveFinish: () => L.finish(),
    livePocket: () => L.pocket(),
    pause: P.toggle,
    skip: () => P.go(1),
    prevStep: () => P.go(-1),
    formeInfo: () => openDialog(bar('Ta forme') + '<p class="muted">Calculée uniquement à partir de ton journal : charge des 7 jours comparée aux 4 semaines (après 3 semaines de saisie), effort ressenti des dernières séances, douleur et dérive cardiaque. Il faut au moins 3 séances sur 28 jours. Ce n\'est ni une mesure du sommeil ni de la variabilité cardiaque, et pas un avis médical.</p>'),
    streak: () => openDialog(bar('Ta série') + '<div class="celebrate"><div class="medal">' + icon('flame') + '</div><h2>' + streak() + ' semaine(s)</h2><p class="muted">Semaines d\'affilée avec au moins une séance saisie. Une semaine cool compte autant qu\'une grosse.</p></div>'),
    persona: el => persona(el.dataset.who),
    ask: el => ask(el.dataset.q),
    planTab: openPreview,
    paceOk: () => {
      const sp = E.suggestPace(state);
      if (!sp) return;
      state.profile.ref10k = sp.pace; state.paceSet = E.toISO(new Date());
      save(); render(); toast('Allure 10 km : ' + sp.pace + ' /km.');
    },
    paceNo: () => {
      const sp = E.suggestPace(state);
      if (!sp) return;
      state.paceSkip = sp.id; save(); render();
    },
    openWeek: el => { closeDialog(); weekOffset = Number(el.dataset.offset); pane = 0; tab = 'week'; render(); window.scrollTo(0, 0); openSession(el.dataset.id); },
    progress: () => { closeDialog(); goto('progress'); },
    settings: () => { closeDialog(); goto('prefs'); },
    prefs: el => { goto('prefs'); const t = $('#s-' + el.dataset.to); if (t) t.scrollIntoView(); },
    metric: el => { metric = el.dataset.v; const y = window.scrollY; render(); window.scrollTo(0, y); },
    gpx: () => $('#gpxfile').click(),
    runner: () => openDialog(bar('Carte coureur') + radar(), 'full'),
    about: el => { const s = find(el.dataset.id); ask('Explique-moi la séance « ' + s.name + ' »'); },
    fuelInfo: () => openDialog(bar('Nutrition') + '<div class="card"><h3>Avant</h3><p class="muted">Repas digeste 2 à 3 h avant, quelques gorgées d\'eau ensuite.</p><h3>Pendant</h3><p class="muted">Moins d\'une heure : de l\'eau suffit. De 1 h à 1 h 30 : environ 20 g de glucides par heure. Au-delà : 30 à 60 g par heure.</p><h3>Après</h3><p class="muted">Un repas avec protéines et glucides dans les deux heures.</p><p class="muted">Repères généraux, à tester à l\'entraînement. Un avis médical ou diététique prime.</p></div>', 'full'),
    faq: () => openDialog(bar('FAQ') + [['Comment mettre une séance sur ma montre ?', 'Ouvre la séance. Garmin : « Envoyer sur ma montre Garmin ». Apple Watch : « Envoyer sur mon Apple Watch », puis ouvre le fichier téléchargé sur ton iPhone.'], ['Mes données sont-elles envoyées quelque part ?', 'Non. Elles restent dans ce navigateur. Exporte-les pour changer d\'appareil.'], ['Le coach est-il une IA ?', 'Non, ce sont des réponses préparées à partir de tes chiffres.'], ['Pourquoi la forme reste vide ?', 'Il faut au moins 3 séances saisies sur les 28 derniers jours.']].map(q => '<div class="card"><h3>' + q[0] + '</h3><p class="muted">' + q[1] + '</p></div>').join(''), 'full'),
    watchGuide,
    nextSession: () => {
      const s = current.sessions.find(x => dateOf(x) >= todayISO() && !entryFor(x.id));
      if (s) openSession(s.id); else openPreview();
    },
    open: el => openSession(el.dataset.id),
    guide,
    more: el => { const m = $('#more'); m.hidden = !m.hidden; el.setAttribute('aria-expanded', String(!m.hidden)); },
    log: el => logForm(find(el.dataset.id), entryFor(el.dataset.id)),
    free: () => logForm(null),
    edit: el => logForm(null, state.journal.find(e => e.id === el.dataset.id)),
    delete: async el => {
      const e = state.journal.find(x => x.id === el.dataset.id);
      if (!e || !await confirmBox('Supprimer définitivement cette séance du journal ?', 'Supprimer')) return;
      state.journal = state.journal.filter(x => x !== e);
      if (e.sessionId) Object.values(state.weeks).forEach(w => w.locked && delete w.locked[e.sessionId]);
      save(); closeDialog(); render();
    },
    shareCard: async () => {
      const { session, entry } = debriefCtx;
      try {
        const blob = await P.shareCard({
          photo: session ? photo(session) : A.photoFor('easy', entry.id), date: longDate(E.fromISO(entry.date)), title: entry.name || 'Sortie trail',
          stats: [['Durée', fmtMin(num(entry.min))], num(entry.km) && ['Distance', num(entry.km) + ' km'], num(entry.dplus) && ['D+', num(entry.dplus) + ' m'], ['Effort', C.rpeLabel(num(entry.rpe))]].filter(Boolean)
        });
        const file = new File([blob], 'sortie-' + entry.date + '.jpg', { type: 'image/jpeg' });
        if (!Cloud.hosted && navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] });
        else download(file.name, blob, 'image/jpeg');
      } catch (err) { if (err.name !== 'AbortError') toast('Carte impossible. Lance l\'app via serve.command pour créer l\'image.'); }
    },
    fit: el => {
      const s = find(el.dataset.id);
      if (G.key()) return sendWatch(s);
      if (onPhone()) return watchSetup(s);
      download(X.fileName(s, dateOf(s)), X.buildFit(s, state.profile), 'application/octet-stream');
      toast(Cloud.hosted ? 'Décompresse, puis copie le .fit dans GARMIN/NewFiles/.' : 'À copier dans GARMIN/NewFiles/.');
    },
    apple: el => {
      const s = find(el.dataset.id);
      download(X.fileName(s, dateOf(s)).replace(/\.fit$/, '.workout'), X.buildWorkout(s, state.profile), 'application/octet-stream');
      openDialog(bar('Apple Watch') + '<p>Le fichier de <b>' + esc(title(s)) + '</b> est téléchargé.</p>' +
        '<ol><li>Sur ton iPhone, ouvre l\'app <b>Fichiers</b>, puis <b>Téléchargements</b>.</li>' +
        '<li>Touche le fichier qui finit par <b>.workout</b>.</li>' +
        '<li>Ajoute la séance à l\'app <b>Exercice</b> : elle arrive sur ta montre.</li></ol>' +
        '<p class="muted">Il faut au moins iOS 17 et watchOS 10. Depuis un ordinateur, envoie d\'abord le fichier à ton iPhone (AirDrop ou mail).</p>');
    },
    zip: () => {
      const files = current.sessions.filter(s => s.sport !== 'rest').map((s, i) => ({ name: X.fileName(s, dateOf(s)).replace('.fit', '_' + (i + 1) + '.fit'), data: X.buildFit(s, state.profile, new Date(Date.now() + i * 1000)) }));
      download('trail-' + current.key + '.zip', X.zip(files), 'application/zip');
    },
    text: el => preview(X.toText(find(el.dataset.id), state.profile)),
    json: el => preview(X.toJson(find(el.dataset.id), state.profile)),
    copy: () => copy($('#preview').textContent),
    close: closeDialog,
    tip: el => toast(el.dataset.tip),
    addPhoto: () => $('#photos').click(),
    clearPhotos: () => { photos = []; savePhotos(); render(); },
    export: () => download('trail-coach-' + todayISO() + '.json', JSON.stringify(state, null, 2), 'application/json'),
    import: () => $('#file').click(),
    restart: () => { state.cycleStart = E.toISO(E.mondayOf(new Date())); save(); toast('Cette semaine est la semaine 1.'); },
    wizard: startWizard,
    editProfile: () => signup(true),
    logout,
    forgot: () => login(true),
    backToLogin: () => login(),
    createAccount: () => signup(),
    wireless: () => watchSetup(),
    icuRemove: () => { G.setKey(''); closeDialog(); toast('Clé retirée de cet appareil.'); },
    confirmed: () => confirmed(),
    resend: () => pending && Account.resend(pending.email).then(() => toast('E-mail renvoyé.'), err => toast(err.message)),
    newPlan: () => { startWizard(); wizard.fresh = true; },
    wizardBack: () => { wizard.i--; wizardStep(); },
    skipWizard: () => { state.skipped = true; save(); closeDialog(); }
  };

  function logRoutine(r) {
    const entry = { id: Date.now().toString(36), date: todayISO(), name: r.title, sport: 'strength', min: Math.round(P.seconds(r.steps) / 60), rpe: 5, pain: 0, km: '', dplus: '', hrAvg: '', comment: '' };
    state.journal.push(entry);
    save(); render();
    return entry;
  }

  /* ---------- Rendu et événements ---------- */
  const TABS = [['week', 'run', 'Courir'], ['progress', 'bars', 'Progression'], ['map', 'plan', 'Carte'], ['settings', 'user', 'Moi']];
  const PARENT = { prefs: 'settings', plan: 'settings' };
  let lensAt = 0;
  function tabRow(on) {
    /* La goutte de verre glisse de l'onglet précédent vers le nouveau. */
    const i = TABS.findIndex(t => t[0] === on), from = lensAt;
    if (i >= 0) lensAt = i;
    const lens = i < 0 ? '' : '<span class="lens' + (from !== i ? ' move' : '') + '" style="--i:' + i + ';--from:' + from + '" aria-hidden="true"></span>';
    return '<div class="tabrow"><nav aria-label="Sections">' + lens + TABS.map(([id, ic, label]) =>
      '<button class="' + (on === id ? 'on' : '') + '" data-act="goto" data-tab="' + id + '"' + (on === id ? ' aria-current="page"' : '') + '>' + icon(ic) + label + '</button>').join('') +
      '</nav><button class="fab' + (on === 'coach' ? ' on' : '') + '" data-act="goto" data-tab="coach" aria-label="Parler au coach">' + icon('chat') + '</button></div>';
  }

  function render() {
    current = E.generateWeek(state, E.addDays(new Date(), weekOffset * 7));
    const days = state.weeks[current.key]?.days;
    if (days) {
      current.sessions = current.sessions.map(s => days[s.id] === undefined ? s : Object.assign({}, s, { day: days[s.id] }));
      current.sessions.sort((a, b) => a.day - b.day);
    }
    const tabs = (tab === 'week' ? challenge() : '') + tabRow(PARENT[tab] || tab);
    $('#tabbar').innerHTML = (tab === 'coach' ? '<form id="chatForm" class="chatbar"><input name="q" placeholder="Une question pour tes coachs ?" autocomplete="off" aria-label="Ta question" maxlength="300"><button aria-label="Envoyer">' + icon('send') + '</button></form>' : '') + tabs;
    app.innerHTML = { week: viewWeek, progress: viewProgress, map: viewMap, coach: viewCoach, settings: viewMe, prefs: viewSettings, plan: viewPlan }[tab]();
    const box = $('#swipe');
    if (box) {
      box.addEventListener('scroll', syncSwipe, { passive: true });
      if (pane) showPane(pane);
      syncSwipe();
    }
  }

  document.addEventListener('click', ev => {
    if (ev.target === dialog) {
      if (ev.clientY < dialog.getBoundingClientRect().top) closeDialog();
      return;
    }
    const el = ev.target.closest('[data-act]');
    if (el && actions[el.dataset.act]) actions[el.dataset.act](el);
  });
  // Tant qu'on n'est pas connecté, l'écran de connexion ne se ferme pas (touche Échap comprise).
  /* Connecté mais jamais réglé : ni chrono ni semaine de test, on n'entre pas. */
  const mustSetup = () => !locked() && !state.profile.configured;
  dialog.addEventListener('cancel', ev => { if (locked() || mustSetup()) ev.preventDefault(); });
  dialog.addEventListener('close', () => { if (!dialog.open) { P.stop(); L.stop(); if (locked()) gate(); else if (mustSetup()) startWizard(); } });

  document.addEventListener('submit', ev => {
    ev.preventDefault();
    const form = ev.target, f = new FormData(form);
    if (form.id === 'settings') return saveSettings(form);
    if (form.id === 'wizard') return wizardNext(form);
    if (form.id === 'signup') return saveSignup(form);
    if (form.id === 'login') return doLogin(form);
    if (form.id === 'icu') return saveIcu(form);
    if (form.id === 'newpw') return Account.newPassword(f.get('password')).then(enter, err => toast(err.message));
    if (form.id === 'chatForm') return ask(f.get('q'));
    if (form.id === 'painForm') return setMods({ pain: { area: f.get('area'), level: Number(f.get('level')) }, intensity: 0 });
    if (form.id === 'timeForm') return setMods({ limit: { sessions: Number(f.get('sessions')), maxMin: Number(f.get('maxMin')) } });
    if (form.id === 'logForm') {
      const entry = Object.fromEntries(f.entries());
      entry.id = form.dataset.entry || Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      let session = null;
      if (form.dataset.session) {
        entry.sessionId = form.dataset.session;
        session = find(entry.sessionId) || null;
        if (session) { const w = weekData(); w.locked = w.locked || {}; w.locked[session.id] = session; }
      }
      const before = state.journal.find(e => e.id === entry.id);
      if (before && before.track) entry.track = before.track;
      if (session) entry.target = C.plannedRpe(session);
      else if (before && before.target) entry.target = before.target;
      state.journal = state.journal.filter(e => e.id !== entry.id).concat(entry);
      const perf = session && session.kind === 'test' && E.fromTest(entry.testM);
      const measured = perf || (state.profile.noPace && E.fromRun(entry));
      if (measured) { Object.assign(state.profile, measured, { noPace: false }); state.paceSet = entry.date; toast('Allures réglées : VMA ' + String(measured.vma).replace('.', ',') + ' km/h.'); }
      save(); render(); showAnalysis(session, entry);
    }
  });

  document.addEventListener('input', ev => {
    if (ev.target.id !== 'f-rpe') return;
    $('#rpeValue').textContent = ev.target.value;
    $('#rpeLabel').textContent = C.rpeLabel(num(ev.target.value));
  });

  document.addEventListener('change', ev => {
    const t = ev.target;
    if (t.id === 'f-type' && $('#race')) $('#race').hidden = t.value !== 'objectif';
    if (t.dataset.check !== undefined) { state.checks = state.checks || []; state.checks[Number(t.dataset.check)] = t.checked; save(); }
    if (t.id === 'photos' && t.files.length) {
      Promise.all([...t.files].slice(0, 6).map(shrink)).then(list => {
        const before = photos;
        photos = before.concat(list).slice(-6);
        if (savePhotos()) { render(); toast('Photos ajoutées.'); } else photos = before;
      }).catch(() => toast('Image illisible.'));
    }
    if (t.id === 'avatarFile' && t.files[0]) {
      createImageBitmap(t.files[0]).then(img => {
        const c = document.createElement('canvas'), side = Math.min(img.width, img.height);
        c.width = c.height = 240;
        c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 240, 240);
        draftAvatar = c.toDataURL('image/jpeg', 0.8);
        $('#avatarPreview').innerHTML = face('big', draftAvatar);
      }).catch(() => toast('Image illisible.'));
    }
    if (t.id === 'gpxfile' && t.files[0]) {
      t.files[0].text().then(importGpx).catch(() => toast('GPX illisible : rien n\'a été ajouté.')).finally(() => { t.value = ''; });
    }
    if (t.id === 'file' && t.files[0]) {
      t.files[0].text().then(async text => {
        const next = normalize(JSON.parse(text));
        if (!await confirmBox('Remplacer toutes les données actuelles par ce fichier (' + next.journal.length + ' séances) ?', 'Remplacer')) return;
        state = next; save(); render(); toast('Données importées.');
      }).catch(() => toast('Fichier illisible ou non reconnu : rien n\'a été modifié.')).finally(() => { t.value = ''; });
    }
  });

  document.addEventListener('keydown', ev => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('.wcard')) { ev.preventDefault(); ev.target.click(); }
  });
  setInterval(() => { const c = $('#countdown'); if (c) c.innerHTML = untilMonday(); }, 1000);

  save();
  render();
  if (Account.online() && location.hash.includes('access_token=')) {
    const hash = location.hash;
    history.replaceState(null, '', location.pathname);
    Account.fromLink(hash).then(type => type === 'recovery' ? choosePassword() : enter(), err => { toast(err.message); gate(); });
  }
  else if (locked()) gate();
  else if (mustSetup()) startWizard();
  else if (!wasSeen()) welcome();
  const blank = () => { const s = E.defaultState(new Date()); return s; };
  const adopt = next => {
    state = normalize(next);
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (err) { storageOk = false; }
    // La synchro ramène un profil déjà réglé : le questionnaire n'a plus lieu d'être.
    if ($('#wizard') && state.profile.configured) closeDialog();
    render();
  };
  Account.start({
    get: () => state,
    apply: adopt,
    reset: () => adopt(blank()),
    expired: () => login(),
    fail: () => toast('Synchro indisponible : tes données restent sur cet appareil.')
  });
  Cloud.start({
    get: () => state,
    apply: next => {
      state = normalize(next);
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (err) { storageOk = false; }
      if (dialog.open && dialog.classList.contains('wizard') && state.profile.configured) closeDialog();
      render();
    },
    fail: () => toast('Synchro indisponible : tes données restent sur cet appareil.')
  });
  if (!Cloud.hosted && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => toast('Mode hors ligne indisponible.'));
  }
})();
