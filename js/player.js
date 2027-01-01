/* Renfo guidé plein écran et carte de partage. */
(function () {
  'use strict';
  const A = window.TrailArt, icon = A.icon;

  const EXO = [
    [/fente|squats ou/i, 'squat'], [/step/i, 'step'], [/mollet/i, 'mobility'], [/excentrique/i, 'pistol'],
    [/gainage|planche/i, 'plank'], [/mobilit|étirement|cheville|hanche/i, 'mobility'], [/récup/i, 'sunset']
  ];
  const photoOf = name => 'photos/' + (EXO.find(([re]) => re.test(name)) || [0, 'squat'])[1] + '.jpg';

  const move = (name, sec, note) => ({ type: 'interval', name, sec, effort: 'drill', note });
  const rest = sec => ({ type: 'rest', name: 'Récup', sec, effort: 'recover', note: 'Souffle, bois une gorgée.' });
  const ROUTINES = [
    { id: 'mollets', title: 'Mollets & chevilles', sub: 'Accroche et stabilité', photo: 'mobility', steps: [{ repeat: 3, steps: [
      move('Mollets excentriques', 45, 'Monte sur deux pieds, descends lentement sur un.'), move('Équilibre sur un pied', 40, 'Change de jambe à mi-temps. Yeux fermés si c\'est facile.'),
      move('Sauts de cheville', 30, 'Petits rebonds, jambes presque tendues.'), rest(30)] }] },
    { id: 'descentes', title: 'Blindage descentes', sub: 'Quadriceps qui tiennent', photo: 'pistol', steps: [{ repeat: 3, steps: [
      move('Squat excentrique', 45, 'Quatre secondes pour descendre.'), move('Fentes arrière', 45, 'Genou avant au-dessus du pied.'),
      move('Step-down', 45, 'Descends d\'une marche en freinant, change de jambe.'), rest(45)] }] },
    { id: 'gainage', title: 'Tronc en béton', sub: 'Posture en fin de sortie', photo: 'plank', steps: [{ repeat: 3, steps: [
      move('Gainage ventral', 40, 'Bassin aligné, respire.'), move('Gainage côté droit', 30, ''), move('Gainage côté gauche', 30, ''),
      move('Pont fessier', 45, 'Serre les fessiers en haut.'), rest(30)] }] },
    { id: 'mobilite', title: 'Mobilité 8 minutes', sub: 'Le lendemain d\'une longue', photo: 'step', steps: [{ repeat: 2, steps: [
      move('Mobilité des hanches', 60, 'Grands cercles lents.'), move('Mobilité des chevilles', 60, 'Genou vers le mur, talon au sol.'),
      move('Étirement ischios', 60, 'Doux, sans à-coups.'), move('Étirement quadriceps', 60, 'Change de jambe à mi-temps.')] }] }
  ];

  const expand = (list, out) => {
    list.forEach(s => {
      if (s.repeat) for (let i = 0; i < s.repeat; i++) expand(s.steps, out);
      else out.push(s);
    });
    return out;
  };
  const clock = v => Math.floor(v / 60) + ':' + String(Math.floor(v % 60)).padStart(2, '0');
  const seconds = steps => expand(steps, []).reduce((a, x) => a + x.sec, 0);

  let timer = null, audio = null;
  function beep(freq) {
    try {
      audio = audio || new AudioContext();
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = freq; g.gain.value = 0.12; o.connect(g).connect(audio.destination);
      o.start(); o.stop(audio.currentTime + 0.18);
    } catch (err) { /* pas de son : le chrono continue */ }
  }

  function stop() {
    if (!timer) return;
    clearInterval(timer.handle);
    if (timer.lock) timer.lock.release().catch(() => {});
    timer = null;
  }
  function start(box, steps, done) {
    stop();
    const list = expand(steps, []);
    timer = { box, steps: list, i: 0, left: list[0].sec, last: Date.now(), paused: false, done, total: list.reduce((a, x) => a + x.sec, 0) };
    timer.handle = setInterval(tick, 200);
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { if (timer) timer.lock = l; else l.release(); }).catch(() => {});
    beep(880);
    draw();
  }
  function tick() {
    const now = Date.now(), dt = (now - timer.last) / 1000;
    timer.last = now;
    if (timer.paused) return;
    const before = Math.ceil(timer.left);
    timer.left -= dt;
    if (timer.left <= 0) return go(1);
    if (before !== Math.ceil(timer.left) && timer.left <= 3) beep(520);
    draw();
  }
  function go(delta) {
    if (!timer) return;
    const i = Math.max(0, timer.i + delta);
    if (i >= timer.steps.length) { const { done } = timer; stop(); beep(1200); return done(); }
    timer.i = i; timer.left = timer.steps[i].sec; timer.last = Date.now();
    beep(880);
    if (navigator.vibrate) navigator.vibrate(180);
    draw();
  }
  function toggle() { if (!timer) return; timer.paused = !timer.paused; timer.last = Date.now(); draw(); }

  function draw() {
    const { box, steps, i } = timer;
    const s = steps[i], next = steps[i + 1];
    const spent = steps.slice(0, i).reduce((a, x) => a + x.sec, 0) + s.sec - timer.left;
    const key = i + '-' + timer.paused;
    if (box.dataset.key !== key) { // les boutons ne sont recréés qu'au changement d'étape
      box.dataset.key = key;
      box.innerHTML = '<img class="bg" alt="" src="' + photoOf(s.name) + '"><div class="veil"></div><div class="inner">' +
        '<div class="bar"><span id="pTime"></span><div class="ctl"><button class="round" data-act="prevStep" aria-label="Étape précédente">' + icon('prev') + '</button>' +
        '<button class="round" data-act="pause" aria-label="' + (timer.paused ? 'Reprendre' : 'Pause') + '">' + icon(timer.paused ? 'play' : 'pause') + '</button>' +
        '<button class="round" data-act="skip" aria-label="Passer">' + icon('skip') + '</button><button class="round" data-act="close" aria-label="Quitter">' + icon('close') + '</button></div></div>' +
        '<div class="segments">' + steps.map((_, n) => '<i class="' + (n < i ? 'done' : n === i ? 'now' : '') + '"></i>').join('') + '</div>' +
        '<h3>' + s.name + '</h3><p class="note">' + (s.note || '') + '</p>' +
        '<div class="arc"><svg viewBox="0 0 120 66" aria-hidden="true"><path d="M8 62a52 52 0 01104 0" fill="none" stroke="#00000088" stroke-width="9"/><path id="pArc" d="M8 62a52 52 0 01104 0" fill="none" stroke="#ff3148" stroke-width="9" pathLength="100"/></svg><b id="pLeft"></b></div>' +
        '<div class="next"><div><span>SUIVANT</span><b>' + (next ? next.name : 'Terminé') + '</b></div>' + (next ? '<img alt="" src="' + photoOf(next.name) + '">' : '') + '</div></div>';
    }
    box.querySelector('#pTime').textContent = clock(spent) + ' / ' + clock(timer.total);
    box.querySelector('#pLeft').textContent = clock(Math.ceil(timer.left));
    box.querySelector('#pArc').setAttribute('stroke-dasharray', (timer.left / s.sec * 100) + ' 100');
  }

  /* ---------- Carte à partager (1080 × 1350) ---------- */
  const load = src => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
  async function shareCard({ photo, date, title, stats }) {
    const c = document.createElement('canvas');
    c.width = 1080; c.height = 1350;
    const g = c.getContext('2d');
    g.fillStyle = '#0a0c10'; g.fillRect(0, 0, 1080, 1350);
    try {
      const img = await load(photo);
      const k = Math.max(1080 / img.width, 1350 / img.height);
      g.drawImage(img, (1080 - img.width * k) / 2, (1350 - img.height * k) / 2, img.width * k, img.height * k);
    } catch (err) { /* fond uni */ }
    const shade = g.createLinearGradient(0, 500, 0, 1350);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,.92)');
    g.fillStyle = shade; g.fillRect(0, 0, 1080, 1350);
    g.fillStyle = '#fff';
    g.font = '800 44px system-ui, sans-serif'; g.fillText('TRAIL COACH', 70, 100);
    g.font = '700 34px ui-monospace, Menlo, monospace'; g.fillText(date.toUpperCase(), 70, 990);
    g.font = '800 70px system-ui, sans-serif'; g.fillText(title, 70, 1080, 940);
    stats.forEach(([label, value], n) => {
      const x = 70 + n * 240;
      g.fillStyle = '#c9ced6'; g.font = '30px ui-monospace, Menlo, monospace'; g.fillText(label, x, 1175);
      g.fillStyle = '#fff'; g.font = '700 52px ui-monospace, Menlo, monospace'; g.fillText(value, x, 1240, 220);
    });
    return new Promise((ok, ko) => c.toBlob(b => b ? ok(b) : ko(new Error('image impossible')), 'image/jpeg', 0.9));
  }

  window.TrailPlayer = { ROUTINES, start, stop, go, toggle, photoOf, seconds, shareCard };
})();
