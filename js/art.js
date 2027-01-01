/* Icônes et illustrations de paysage originales (SVG). */
(function () {
  'use strict';
  const PATHS = {
    run: '<circle cx="14.5" cy="4.5" r="1.8"/><path d="M6 11l3.5-3.5 4 1L11 14l3.5 3V22M13.5 8.5l2.5 3.5h3.5M10 15l-2 3.5H4"/>',
    journal: '<path d="M6 3h12v18H6zM9 8h6M9 12h6M9 16h3"/>',
    plan: '<path d="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2zM9 4v14M15 6v14"/>',
    progress: '<path d="M12 3c1 4 6 6 6 11a6 6 0 01-12 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4 1-7 2-10z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    watch: '<circle cx="12" cy="12" r="6"/><path d="M9 6.5L10 2h4l1 4.5M9 17.5L10 22h4l1-4.5M12 9v3l2 1"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    calendar: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/>',
    dumbbell: '<path d="M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12"/>',
    mountain: '<path d="M2 19L9 7l4 6 2-3 7 9z"/>',
    bolt: '<path d="M13 2L4 14h7l-1 8 10-13h-7z"/>',
    bike: '<circle cx="5.5" cy="17" r="3.5"/><circle cx="18.5" cy="17" r="3.5"/><path d="M5.5 17L10 9h6l2.500 8M10 9l3 8M9 6h3"/>',
    rest: '<path d="M20 14.5A8 8 0 019.500 4a8 8 0 1010.500 10.500z"/>',
    check: '<path d="M5 12.500l4.500 4.500L19 7"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    play: '<path d="M8 5l11 7-11 7z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    skip: '<path d="M6 5l9 7-9 7zM18 5v14"/>',
    prev: '<path d="M18 5l-9 7 9 7zM6 5v14"/>',
    chat: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>',
    send: '<path d="M4 12l16-8-6 17-3-7z"/>',
    share: '<path d="M12 15V3M8 7l4-4 4 4M5 12v8h14v-8"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>',
    chevron: '<path d="M9 5l7 7-7 7"/>',
    radar: '<path d="M12 2l9 5v10l-9 5-9-5V7zM12 7l4.500 2.500v5L12 17l-4.500-2.500v-5zM12 2v20"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5H8"/>',
    bottle: '<path d="M10 3h4v3l2 3v11H8V9l2-3zM8 13h8"/>',
    bars: '<path d="M5 20v-7M12 20V5M19 20v-11"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17l9 5 9-5"/>',
    target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
    battery: '<path d="M3 7h15v10H3zM21 10v4M11 9l-2 3h4l-2 3"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>',
    flame: '<path d="M12 3c1 4 6 6 6 11a6 6 0 01-12 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4 1-7 2-10z"/>'
  };
  const icon = name => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + (PATHS[name] || PATHS.run) + '</svg>';

  const LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M2 26L12 8l5 8 3-4 10 14h-7l-6-8-6 8z" fill="#ff3148"/></svg>';

  /* ciel haut, ciel bas, astre, trois plans de relief */
  const SKIES = {
    long: ['#17375e', '#f0a45d', '#ffd9a0', '#5d5a7a', '#33405a', '#121c28'],
    hills: ['#3a1730', '#ff6a4d', '#ffc27a', '#7c3a52', '#4a223c', '#170d1c'],
    speed: ['#0b2b45', '#38b6c9', '#d6f6f0', '#2a6d84', '#18465c', '#0a1c28'],
    easy: ['#14402f', '#a6d59a', '#f4f3c6', '#4c8566', '#2a5a43', '#0e251c'],
    strength: ['#2a1f52', '#9a6fd0', '#e6cdf8', '#55428a', '#362a62', '#141029'],
    rest: ['#0a1230', '#2c3f73', '#e8ecff', '#25335c', '#18213f', '#0a0e1e']
  };
  const GROUP = { long: 'long', hillsShort: 'hills', hillsLong: 'hills', hike: 'hills', vma: 'speed', threshold: 'speed', fartlek: 'speed', strength: 'strength', rest: 'rest' };

  function hash(text) {
    let h = 2166136261;
    for (const c of String(text)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  let uid = 0;
  function landscape(kind, seed) {
    const c = SKIES[GROUP[kind] || 'easy'];
    let h = hash(seed);
    const rnd = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 4294967296; };
    const ridge = (base, amp, n) => {
      let d = 'M0 260';
      for (let i = 0; i <= n; i++) d += 'L' + Math.round(i * 400 / n) + ' ' + Math.round(base - (i % 2 ? amp : amp * 0.25) - rnd() * amp * 0.5);
      return d + 'L400 260Z';
    };
    const id = 'sky' + (++uid);
    const x = 60 + Math.round(rnd() * 280);
    return '<svg class="art" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
      '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c[0] + '"/><stop offset=".75" stop-color="' + c[1] + '"/></linearGradient></defs>' +
      '<rect width="400" height="240" fill="url(#' + id + ')"/><circle cx="' + x + '" cy="62" r="24" fill="' + c[2] + '" opacity=".9"/>' +
      '<path d="' + ridge(150, 70, 7) + '" fill="' + c[3] + '"/><path d="' + ridge(185, 50, 9) + '" fill="' + c[4] + '"/><path d="' + ridge(220, 30, 11) + '" fill="' + c[5] + '"/>' +
      '<path d="M' + (x - 40) + ' 245C' + (x + 70) + ' 225 ' + (x - 60) + ' 205 ' + (x + 10) + ' 190S' + (x + 30) + ' 172 ' + x + ' 160" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2.5" stroke-dasharray="3 8" stroke-linecap="round"/></svg>';
  }

  /* Insigne sobre de l'équipe : initiale dans un hexagone. */
  function avatar(c) {
    return '<svg class="avatar" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 2l19 11v22L24 46 5 35V13z" fill="#05090f" stroke="' + c.bg + '" stroke-width="2.500"/>' +
      '<text x="24" y="31" text-anchor="middle" fill="#fff" font-size="19" font-weight="800" font-family="ui-monospace,Menlo,monospace">' + c.name[0] + '</text></svg>';
  }

  const SETS = { long: ['summit', 'ridge', 'grass'], hillsShort: ['climb', 'ridge'], hillsLong: ['climb', 'summit'], hike: ['climb', 'ridge'], vma: ['leap', 'grass'], threshold: ['grass', 'leap'],
    fartlek: ['leap', 'forest'], easy: ['forest', 'sunset', 'grass'], flat: ['grass'], recovery: ['sunset'], cross: ['ridge'], rest: ['sunset'], strength: ['squat', 'step', 'plank'] };
  function photoFor(kind, seed) {
    const set = SETS[kind] || SETS.easy;
    return 'photos/' + set[hash(seed) % set.length] + '.jpg';
  }

  window.TrailArt = { icon, landscape, hash, avatar, photoFor, LOGO };
})();
