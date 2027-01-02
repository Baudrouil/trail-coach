/* Personnage de renfo animé, de profil : silhouette sombre, muscles travaillés en orange.
   Une pose : h tête, n cou, p bassin, a / b bras (coude, main), l / m jambes (genou, cheville, pointe).
   b et m sont du côté éloigné. Sol à y = 94. */
(function () {
  'use strict';
  const STAND = { h: [50, 14], n: [50, 25], p: [50, 53], a: [[52, 40], [55, 53]], b: [[48, 40], [47, 53]], l: [[51, 72], [50, 91], [58, 92]], m: [[49, 72], [48, 91], [56, 92]] };
  const pose = (over, base) => Object.assign({}, base || STAND, over);
  const HIPS = pose({ a: [[62, 40], [53, 51]], b: [[40, 40], [48, 51]] });
  const LUNGE = pose({ h: [50, 25], n: [50, 36], p: [50, 63], a: [[61, 50], [53, 61]], b: [[41, 50], [48, 61]], l: [[68, 66], [68, 91], [76, 92]], m: [[43, 85], [27, 83], [24, 92]] });
  const SQUAT = pose({ h: [57, 35], n: [53, 45], p: [37, 68], a: [[66, 52], [80, 50]], b: [[62, 55], [77, 55]], l: [[60, 70], [51, 91], [59, 92]], m: [[57, 69], [48, 91], [56, 92]] });
  const UP = pose({ h: [50, 10], n: [50, 21], p: [50, 49], a: [[52, 36], [55, 49]], b: [[48, 36], [47, 49]], l: [[51, 68], [51, 86], [57, 93]], m: [[49, 68], [49, 86], [55, 93]] });
  const AIR = pose({ h: [50, 6], n: [50, 17], p: [50, 45], a: [[54, 31], [58, 43]], b: [[47, 31], [47, 44]], l: [[51, 63], [50, 82], [54, 89]], m: [[49, 63], [48, 82], [52, 89]] });
  const PLANK = { h: [83, 63], n: [73, 68], p: [47, 76], a: [[73, 89], [87, 90]], b: [[70, 88], [84, 89]], l: [[31, 81], [15, 86], [13, 93]], m: [[32, 79], [17, 83], [15, 91]] };
  const SIDE = { h: [80, 47], n: [70, 54], p: [44, 72], a: [[70, 89], [86, 90]], b: [[68, 37], [66, 20]], l: [[29, 80], [13, 89], [9, 92]], m: [[30, 78], [15, 86], [11, 89]] };
  const LYING = { h: [13, 84], n: [24, 86], p: [51, 88], a: [[38, 90], [51, 91]], b: [[37, 88], [49, 89]], l: [[66, 68], [74, 90], [82, 92]], m: [[63, 69], [70, 90], [78, 92]] };
  const BRIDGE = pose({ p: [49, 70], l: [[68, 66], [74, 90], [82, 92]], m: [[65, 67], [70, 90], [78, 92]] }, LYING);
  const box = (x, y, w) => '<rect x="' + x + '" y="' + (y + 2) + '" width="' + w + '" height="' + (92 - y) + '" rx="2" fill="#242424" stroke="#5c5c5c" stroke-width=".8"/>';
  /* Une étape : [pose, durée pour y arriver, durée tenue, consigne]. La boucle repart de la dernière vers la première. */
  const still = (p, q, label) => [[p, 1.8, 0.3, label], [q, 1.8, 0.3, label]];
  const MOVES = {
    calf: { m: ['calf'], k: [[STAND, 0.5, 0.5, 'Pieds à plat'], [UP, 1, 0.6, 'Monte sur les deux'], [pose({ m: [[56, 66], [42, 72], [37, 78]] }, UP), 0.6, 0.3, 'Lève un pied'], [pose({ m: [[55, 70], [40, 76], [36, 82]] }), 3, 0.5, 'Descends lentement sur un']] },
    balance: { m: ['calf', 'glute'], k: still(pose({ a: [[64, 34], [78, 38]], b: [[36, 34], [22, 38]], m: [[68, 55], [66, 73], [73, 75]] }), pose({ h: [52, 14], n: [52, 25], p: [51, 53], a: [[66, 37], [80, 44]], b: [[38, 31], [24, 32]], m: [[68, 55], [66, 73], [73, 75]] }), 'Tiens sur une jambe') },
    hop: { m: ['calf'], k: [[pose({ l: [[53, 72], [50, 89], [57, 93]], m: [[51, 72], [48, 89], [55, 93]] }), 0.22, 0.05, 'Pointes au sol'], [AIR, 0.25, 0.03, 'Petit rebond']] },
    squat: { m: ['quad', 'glute'], k: [[STAND, 1.1, 0.7, 'Remonte'], [SQUAT, 3.5, 0.6, 'Descends lentement']] },
    lunge: { m: ['quad', 'glute', 'ham'], k: [[HIPS, 1.2, 0.6, 'Reviens debout'], [pose({ h: [50, 17], n: [50, 28], p: [50, 55], a: [[62, 43], [53, 54]], b: [[40, 43], [48, 54]], m: [[45, 72], [34, 84], [31, 91]] }), 0.7, 0, 'Recule un pied'], [LUNGE, 1.1, 0.7, 'Descends']] },
    stepUp: { m: ['quad', 'glute'], prop: box(56, 80, 34), k: [
      [pose({ h: [45, 16], n: [44, 27], p: [41, 54], a: [[51, 40], [56, 50]], l: [[60, 55], [62, 78], [70, 79]], m: [[40, 73], [36, 91], [44, 92]] }), 1.3, 0.5, 'Un pied sur la marche'],
      [pose({ h: [70, 9], n: [70, 20], p: [70, 46], a: [[73, 34], [76, 46]], b: [[67, 34], [66, 46]], l: [[71, 63], [70, 79], [78, 80]], m: [[69, 63], [68, 79], [76, 80]] }), 1.4, 0.7, 'Pousse dans le talon']] },
    stepDown: { m: ['quad'], prop: box(18, 78, 36), k: [
      [pose({ h: [40, 8], n: [40, 19], p: [40, 45], a: [[42, 32], [45, 44]], b: [[38, 32], [37, 44]], l: [[41, 61], [40, 77], [48, 78]], m: [[39, 61], [38, 77], [46, 78]] }), 1.2, 0.5, 'Debout sur la marche'],
      [pose({ h: [46, 19], n: [43, 29], p: [35, 53], a: [[54, 39], [66, 37]], b: [[52, 41], [62, 41]], l: [[52, 63], [41, 77], [49, 78]], m: [[50, 69], [64, 89], [71, 93]] }), 3, 0.4, 'Descends en freinant']] },
    plank: { m: ['abs'], k: still(PLANK, pose({ n: [73, 69], p: [47, 74.5], h: [83, 64] }, PLANK), 'Corps droit, respire') },
    sideR: { m: ['abs', 'glute'], k: still(SIDE, pose({ p: [44, 69], n: [70, 53] }, SIDE), 'Côté droit, bassin haut') },
    sideL: { m: ['abs', 'glute'], flip: true, k: still(SIDE, pose({ p: [44, 69], n: [70, 53] }, SIDE), 'Côté gauche, bassin haut') },
    bridge: { m: ['glute', 'ham', 'back'], k: [[LYING, 1.4, 0.5, 'Redescends'], [BRIDGE, 1.2, 1.2, 'Monte le bassin, serre']] },
    hips: { m: ['glute'], k: [[pose({ p: [55, 54], n: [49, 26], h: [49, 15] }, HIPS), 0.9, 0, 'Grands cercles lents'], [pose({ p: [50, 57], n: [50, 29], h: [50, 18] }, HIPS), 0.9, 0, 'Grands cercles lents'], [pose({ p: [45, 54], n: [51, 26], h: [51, 15] }, HIPS), 0.9, 0, 'Grands cercles lents'], [HIPS, 0.9, 0, 'Grands cercles lents']] },
    ankle: { m: ['calf'], prop: '<path d="M87 8V94" stroke="#5c5c5c" stroke-width="2"/>', k: still(
      pose({ h: [55, 18], n: [53, 29], p: [49, 56], a: [[66, 39], [84, 35]], b: [[64, 42], [84, 41]], l: [[66, 73], [64, 91], [73, 92]], m: [[39, 73], [29, 91], [37, 92]] }),
      pose({ h: [63, 21], n: [61, 32], p: [55, 59], a: [[72, 42], [84, 35]], b: [[70, 45], [84, 41]], l: [[75, 74], [64, 91], [73, 92]], m: [[43, 75], [29, 91], [37, 92]] }), 'Genou vers le mur, puis recule') },
    hamstring: { m: ['ham'], k: still(
      pose({ h: [62, 27], n: [55, 36], p: [41, 59], a: [[55, 52], [58, 67]], b: [[50, 53], [52, 66]], l: [[55, 74], [69, 90], [74, 83]], m: [[47, 75], [37, 91], [45, 92]] }),
      pose({ h: [68, 36], n: [59, 43], p: [39, 60], a: [[58, 58], [61, 73]], b: [[52, 59], [55, 72]], l: [[54, 75], [69, 90], [74, 83]], m: [[46, 75], [35, 91], [43, 92]] }), 'Talon devant, penche le buste') },
    quad: { m: ['quad'], k: still(pose({ a: [[39, 41], [35, 57]], b: [[62, 36], [76, 40]], l: [[50, 73], [37, 61], [33, 55]], m: [[51, 72], [50, 91], [58, 92]] }), pose({ a: [[39, 40], [37, 55]], b: [[62, 37], [76, 42]], l: [[48, 73], [36, 59], [33, 53]], m: [[51, 72], [50, 91], [58, 92]] }), 'Talon vers la fesse') },
    march: { m: ['quad', 'calf'], k: [[pose({ a: [[42, 36], [40, 47]], b: [[60, 34], [68, 30]], l: [[68, 55], [65, 73], [72, 75]] }), 0.5, 0.15, 'Genou haut'], [pose({ a: [[60, 34], [68, 30]], b: [[42, 36], [40, 47]], m: [[66, 55], [63, 73], [70, 75]] }), 0.5, 0.15, 'Puis l\'autre']] },
    rest: { m: [], k: still(STAND, pose({ h: [50, 13], n: [50, 24] }), 'Souffle, bois une gorgée') }
  };
  const NAMES = [
    [/ischio/i, 'hamstring'], [/quadri/i, 'quad'], [/hanche/i, 'hips'], [/mobilité des chevilles/i, 'ankle'], [/^mobilité/i, 'march'],
    [/côté droit/i, 'sideR'], [/côté gauche/i, 'sideL'], [/gainage|planche/i, 'plank'], [/pont/i, 'bridge'], [/step-down/i, 'stepDown'], [/step/i, 'stepUp'],
    [/mollet/i, 'calf'], [/équilibre/i, 'balance'], [/saut/i, 'hop'], [/fente/i, 'lunge'], [/squat/i, 'squat'], [/récup|prépare/i, 'rest']
  ];
  const keyOf = name => (NAMES.find(([re]) => re.test(name)) || [0, 'rest'])[1];

  /* ---------- Squelette : longueurs stables, genoux et coudes recalculés ---------- */
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const bend = (root, joint, end) => ((end[0] - root[0]) * (joint[1] - root[1]) - (end[1] - root[1]) * (joint[0] - root[0])) / (dist(root, end) || 1);
  const shoulder = d => mix(d.n, d.p, 0.12);
  function limb(A, B, rootA, rootB, t) {
    const root = mix(rootA, rootB, t), end = mix(A[1], B[1], t);
    const l1 = dist(rootA, A[0]) * (1 - t) + dist(rootB, B[0]) * t, l2 = dist(A[0], A[1]) * (1 - t) + dist(B[0], B[1]) * t;
    const ca = bend(rootA, A[0], A[1]), cb = bend(rootB, B[0], B[1]), side = Math.sign(Math.abs(ca) > Math.abs(cb) ? ca : cb) || 1;
    const d = dist(root, end);
    let joint;
    if (d >= l1 + l2 || d < 0.01) joint = mix(root, end, l1 / (l1 + l2));
    else {
      const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), off = Math.sqrt(Math.max(0, l1 * l1 - along * along)) * side;
      const u = [(end[0] - root[0]) / d, (end[1] - root[1]) / d];
      joint = [root[0] + u[0] * along - u[1] * off, root[1] + u[1] * along + u[0] * off];
    }
    return [root, joint, end];
  }
  function between(A, B, t) {
    const leg = k => limb(A[k], B[k], A.p, B.p, t).concat([mix(A[k][2], B[k][2], t)]);
    const arm = k => limb(A[k], B[k], shoulder(A), shoulder(B), t);
    return { h: mix(A.h, B.h, t), n: mix(A.n, B.n, t), p: mix(A.p, B.p, t), a: arm('a'), b: arm('b'), l: leg('l'), m: leg('m') };
  }
  function at(move, time) {
    const k = move.k, total = k.reduce((s, x) => s + x[1] + x[2], 0);
    let v = (time + k[0][1]) % total; // on commence sur la position de départ
    for (let i = 0; i < k.length; i++) {
      const [to, dur, hold, label] = k[i], from = k[(i + k.length - 1) % k.length][0];
      if (v < dur + hold) {
        const x = Math.min(1, v / dur);
        return { d: between(from, to, x * x * (3 - 2 * x)), label };
      }
      v -= dur + hold;
    }
    return { d: between(k[0][0], k[0][0], 0), label: k[0][3] };
  }

  /* ---------- Dessin ---------- */
  const f = v => Math.round(v * 10) / 10;
  const place = (a, b) => ' transform="translate(' + f(a[0]) + ' ' + f(a[1]) + ') rotate(' + f(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI) + ')"';
  /* Courbe fermée et lisse passant par les points (Catmull-Rom). */
  function smooth(pts) {
    const n = pts.length, at = i => pts[(i + n) % n];
    let d = 'M' + pts[0].map(f).join(' ');
    for (let i = 0; i < n; i++) {
      const a = at(i - 1), b = at(i), c = at(i + 1), e = at(i + 2);
      d += 'C' + [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, c[0], c[1]].map(f).join(' ');
    }
    return d + 'Z';
  }
  /* Profils anatomiques : [position sur le segment, bord côté y négatif, bord côté y positif]. */
  const SHAPE = {
    thigh: [[0, -4.8, 5.2], [0.22, -5.8, 4.9], [0.55, -5, 4], [0.85, -3.2, 2.7], [1, -3.1, 2.8]],
    shank: [[0, -3, 2.9], [0.2, -2.6, 4.3], [0.42, -2.3, 3.7], [0.75, -1.6, 2], [1, -1.6, 1.7]],
    foot: [[-0.22, -0.9, 2], [0.1, -2.1, 2.2], [0.55, -1.4, 1.9], [1, -0.7, 1.3]],
    upper: [[0, -3.2, 3], [0.22, -3.4, 3], [0.6, -2.5, 2.5], [1, -1.8, 1.8]],
    fore: [[0, -1.8, 1.8], [0.28, -2.6, 2.5], [0.7, -1.6, 1.5], [1, -1.1, 1.1]],
    hand: [[0, -1.1, 1.1], [0.5, -1.8, 1.3], [1, -0.7, 0.7]],
    torso: [[0, -5.2, 4.4], [0.14, -5.6, 4], [0.36, -3.7, 3.9], [0.55, -4.2, 4.6], [0.72, -5.6, 6.6], [0.86, -5.6, 5.4], [1, -2.8, 2.8]],
    neck: [[0, -2.6, 2.6], [0.5, -2.2, 2.2], [1, -2.3, 2.3]]
  };
  function segment(a, b, shape) {
    const L = dist(a, b), s = SHAPE[shape], cap = i => Math.abs(s[i][2] - s[i][1]) * 0.28;
    const pts = [[s[0][0] * L - cap(0), (s[0][1] + s[0][2]) / 2]]
      .concat(s.map(x => [x[0] * L, x[2]]), [[s[s.length - 1][0] * L + cap(s.length - 1), (s[s.length - 1][1] + s[s.length - 1][2]) / 2]], s.slice().reverse().map(x => [x[0] * L, x[1]]));
    return { d: smooth(pts), t: place(a, b), L };
  }
  /* Muscle en fuseau, de t0 à t1 le long du segment, centré sur y, de demi-épaisseur h. */
  function muscle(s, on, t0, t1, y, h) {
    const a = t0 * s.L, b = t1 * s.L, w = b - a, k = h * 1.3;
    return '<path' + s.t + ' d="M' + f(a) + ' ' + y + 'C' + [a + w * 0.18, y - k, a + w * 0.68, y - k, b, y, a + w * 0.68, y + k, a + w * 0.18, y + k, a, y].map(f).join(' ') +
      'Z" fill="url(#' + (on ? 'ON' : 'OFF') + ')"' + (on ? ' stroke="#ffc08a" stroke-width=".35"' : '') + '/>';
  }
  const part = (shapes, muscles) => '<g>' + shapes.map(s => '<path d="' + s.d + '"' + s.t + ' fill="none" stroke="#9a9a9a" stroke-width="1.15" stroke-linejoin="round"/>').join('') +
    shapes.map(s => '<path d="' + s.d + '"' + s.t + ' fill="#1b1b1c"/>').join('') + (muscles || '') + '</g>';
  /* Tête de profil : nez et menton du côté du buste (y positif). x monte vers le sommet du crâne. */
  const HEAD = 'M-5.2 -.5C-4.6 -4.2 -1.5 -6 2 -5.6C5.6 -5.2 7.2 -2.4 6.8 1C6.5 3.4 5 4.8 2.6 4.9C1.8 5 1.4 5.6 .6 6.2C0 6.4 -.4 5.6 -.8 5C-1.8 5.2 -2.4 5 -3.2 4.6C-4.6 4.2 -4.4 2.6 -4 1.8C-5 1.6 -5.4 .8 -5.2 -.5Z';

  function body(d, on) {
    const leg = j => {
      const thigh = segment(j[0], j[1], 'thigh'), shank = segment(j[1], j[2], 'shank'), foot = segment(j[2], j[3], 'foot');
      return part([thigh, shank, foot],
        muscle(thigh, on.quad, 0.1, 0.9, -3, 2.3) + muscle(thigh, on.quad, 0.2, 0.82, -0.6, 1.2) + muscle(thigh, on.ham, 0.14, 0.86, 2.4, 1.9) +
        muscle(shank, on.calf, 0.05, 0.56, 2.1, 1.9) + muscle(shank, on.calf, 0.32, 0.8, 0.7, 0.9) + muscle(shank, on.calf, 0.08, 0.66, -1.3, 0.8));
    };
    const arm = j => {
      const upper = segment(j[0], j[1], 'upper'), fore = segment(j[1], j[2], 'fore'), hand = segment(j[2], mix(j[1], j[2], 1.28), 'hand');
      return part([upper, fore, hand], muscle(upper, false, -0.05, 0.42, 0, 2.6) + muscle(upper, false, 0.38, 0.9, -1.2, 1.1) + muscle(upper, false, 0.32, 0.88, 1.2, 1.1) +
        muscle(fore, false, 0.05, 0.64, 0, 1.6));
    };
    const torso = segment(d.p, d.n, 'torso'), neck = segment(d.n, mix(d.n, d.h, 0.8), 'neck');
    const head = { d: HEAD, t: place(d.h, mix(d.n, d.h, 2)) };
    const abs = [[0.13, 0.25], [0.26, 0.37], [0.38, 0.49], [0.5, 0.6]].map(([a, b]) => muscle(torso, on.abs, a, b, 2.4, 1.3)).join('');
    return '<g opacity=".5">' + arm(d.b) + leg(d.m) + '</g>' +
      part([neck, head]) +
      part([torso], abs + muscle(torso, on.abs, 0.14, 0.54, -0.1, 1.4) + muscle(torso, false, 0.62, 0.92, 3.4, 2.4) + muscle(torso, false, 0.42, 0.84, -1.6, 2) +
        muscle(torso, on.back, 0.1, 0.46, -3.2, 1.1) + muscle(torso, false, 0.72, 1, -3.4, 1.5)) +
      leg(d.l) + muscle(segment(d.p, d.n, 'torso'), on.glute, -0.14, 0.26, -2.6, 3) + arm(d.a);
  }

  let uid = 0;
  function content(move, d, id) {
    const on = {};
    move.m.forEach(x => { on[x] = true; });
    return body(d, on).split('url(#ON)').join('url(#' + id + 'a)').split('url(#OFF)').join('url(#' + id + 'b)');
  }
  const gradient = (id, a, b) => '<radialGradient id="' + id + '" cx=".45" cy=".4" r=".7"><stop offset="0" stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/></radialGradient>';
  /* Mouvements d'un seul côté : à la moitié du temps on passe à l'autre jambe (la figure se retourne). */
  const oneSide = name => ['calf', 'balance', 'lunge', 'stepUp', 'stepDown', 'ankle', 'hamstring', 'quad'].includes(keyOf(name));
  /* small : vignette fixe, sur la position d'effort. mirror : autre côté. speed : ralenti pour l'explication. */
  function figure(name, small, opts) {
    const { mirror, speed = 1 } = opts || {};
    const key = keyOf(name), move = MOVES[key], id = 'mg' + (++uid);
    const last = move.k[move.k.length - 1][0], first = at(move, 0);
    const d = small ? between(last, last, 0) : first.d;
    if (!small) start();
    return '<div class="fig' + (small ? ' small' : ' anim') + '" data-move="' + key + '" data-id="' + id + '" data-speed="' + speed + '"><figure><svg viewBox="0 -4 100 102" role="img" aria-label="' + name + '">' +
      '<defs>' + gradient(id + 'a', '#ffab52', '#e4501a') + gradient(id + 'b', '#5a5955', '#393936') + '</defs>' +
      '<g' + (!!move.flip !== !!mirror ? ' transform="translate(100 0) scale(-1 1)"' : '') + '><ellipse cx="50" cy="95" rx="40" ry="2.6" fill="#000" opacity=".45"/>' +
      '<path d="M4 95H96" stroke="#5c5c5c" stroke-width=".8"/>' + (move.prop || '') +
      '<g class="body">' + content(move, d, id) + '</g></g></svg>' +
      (small ? '' : '<figcaption>' + first.label + '</figcaption>') + '</figure></div>';
  }

  let running = false;
  function frame(now) {
    const all = document.querySelectorAll('.fig.anim');
    all.forEach(el => {
      if (el.closest('.paused')) { el.since = null; return; }
      if (el.since == null) el.since = now - (el.time || 0) * 1000;
      el.time = (now - el.since) / 1000;
      const move = MOVES[el.dataset.move], { d, label } = at(move, el.time * Number(el.dataset.speed || 1));
      el.querySelector('.body').innerHTML = content(move, d, el.dataset.id);
      const caption = el.querySelector('figcaption');
      if (caption.textContent !== label) caption.textContent = label;
    });
    if (all.length) requestAnimationFrame(frame); else running = false;
  }
  /* Lancée juste après l'insertion de la figure dans la page. */
  function start() {
    if (running || typeof requestAnimationFrame !== 'function') return;
    running = true;
    setTimeout(() => requestAnimationFrame(frame), 0);
  }

  window.TrailFigure = { figure, oneSide, keyOf, MOVES, at };
})();
