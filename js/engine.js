/* Moteur d'entraînement trail : fonctions pures (utilisables dans le navigateur et sous Node). */
(function (root) {
  'use strict';

  const DAY_NAMES = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

  const THEMES = {
    auto: 'Auto (cycle)',
    mix: 'All-Round Mix',
    cotes: 'Hill Power',
    long: 'Long Run Builder',
    vitesse: 'VO2max Builder',
    cool: 'Recovery Week'
  };

  const MODES = {
    entretien: 'Entretien',
    progression: 'Progression générale',
    dplus: 'Cycle D+',
    vitesse: 'Cycle vitesse',
    objectif: 'Objectif course (optionnel)'
  };

  const ROTATIONS = {
    entretien: ['mix', 'cotes', 'long'],
    progression: ['cotes', 'vitesse', 'long'],
    dplus: ['cotes', 'long', 'long'],
    vitesse: ['vitesse', 'cotes', 'vitesse'],
    objectif: ['cotes', 'long', 'vitesse']
  };

  const PAIN_AREAS = {
    mollet: 'Mollet / Achille',
    genou: 'Genou',
    pied: 'Cheville / pied',
    hanche: 'Hanche / dos / ischio',
    autre: 'Autre'
  };

  function defaultState(today) {
    return {
      version: 1,
      profile: {
        vma: 18, ref10k: '4:26', hrMax: '', hrRest: '', lthr: '',
        sessions: 3, configured: false, days: [1, 3, 6], longDay: 6,
        weeklyMin: '', weeklyDplus: '', longMin: '', pains: '',
        terrain: 'vallonne', strength: 1, beep: true, cycleLength: 4
      },
      mode: { type: 'entretien', raceDate: '', raceKm: '', raceDplus: '' },
      cycleStart: toISO(mondayOf(today || new Date())),
      weeks: {},
      journal: []
    };
  }

  /* ---------- Dates (locales, jamais toISOString) ---------- */
  function toISO(d) {
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function fromISO(s) {
    const [y, m, d] = String(s).split('-').map(Number);
    return new Date(y, m - 1, d, 12);
  }
  function addDays(d, n) { const r = new Date(d); r.setDate(r.getDate() + n); return r; }
  function mondayOf(d) {
    const r = new Date(d); r.setHours(12, 0, 0, 0);
    return addDays(r, -((r.getDay() + 6) % 7));
  }
  function weeksBetween(a, b) { return Math.round((mondayOf(b) - mondayOf(a)) / (7 * 864e5)); }

  /* ---------- Allures et zones ---------- */
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const round5 = v => Math.max(5, Math.round(v / 5) * 5);
  const num = v => (v === '' || v === null || v === undefined || isNaN(Number(v))) ? 0 : Number(v);

  function parsePace(s) {
    const m = /^\s*(\d{1,2})\s*[:'’]\s*([0-5]?\d)\s*$/.exec(String(s || ''));
    return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
  }
  function fmtPace(sec) {
    const t = Math.round(sec);
    return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  }

  function refPace(profile) {
    const r = parsePace(profile.ref10k);
    if (r >= 150 && r <= 600) return r;
    return 3600 / ((num(profile.vma) || 14) * 0.8);
  }

  /* Chronos récents → VMA et allure 10 km. Part de la VMA tenue selon la distance (repères usuels). */
  const VMA_SHARE = [[3, 0.98], [5, 0.94], [10, 0.89], [21.1, 0.83], [42.2, 0.78]];
  function parseTime(text, km) {
    const parts = String(text || '').trim().replace(/h/i, ':').replace(/[′'"]+$/, '').replace(/[′']/, ':').split(':').filter(x => x !== '').map(Number);
    if (parts.length < 2 || parts.length > 3 || parts.some(x => !(x >= 0))) return 0;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    // « 1:35 » sur un semi veut dire 1 h 35, « 42:30 » sur 10 km veut dire 42 min 30.
    return km >= 15 && parts[0] < 10 ? parts[0] * 3600 + parts[1] * 60 : parts[0] * 60 + parts[1];
  }
  function shareAt(km) {
    const k = clamp(km, 3, 42.2), i = Math.max(1, VMA_SHARE.findIndex(x => x[0] >= k));
    const [a, fa] = VMA_SHARE[i - 1], [b, fb] = VMA_SHARE[i];
    return fa + (fb - fa) * Math.log(k / a) / Math.log(b / a);
  }
  /* races : [{ km, sec }]. On garde la meilleure performance. */
  function fromRaces(races) {
    const ok = races.filter(r => r.km >= 1.5 && r.km <= 100 && r.sec / r.km >= 160 && r.sec / r.km <= 600)
      .map(r => Object.assign({ vma: r.km * 3600 / r.sec / shareAt(r.km) }, r));
    if (!ok.length) return null;
    const best = ok.reduce((a, b) => b.vma > a.vma ? b : a);
    const ten = ok.find(r => r.km === 10) === best ? best.sec : best.sec * Math.pow(10 / best.km, 1.06);
    return { vma: Math.round(best.vma * 10) / 10, ref10k: fmtPace(ten / 10) };
  }

  /* Test de 6 minutes à fond : la VMA vaut à peu près la distance (en m) divisée par 100. */
  function fromTest(meters) {
    const m = num(meters);
    if (!(m >= 700 && m <= 2500)) return null;
    const vma = Math.round(m / 10) / 10;
    return { vma, ref10k: fmtPace(3600 / (vma * shareAt(10))) };
  }

  /* Sans test chronométré : on part des footings notés (allure facile ≈ allure 10 km × 1,13). */
  function fromRun(e) {
    const km = num(e.km), min = num(e.min), dplus = num(e.dplus);
    if (e.sport !== 'run' || km < 2 || min < 15 || dplus / km > 15) return null;
    const ref = min * 60 / (km + dplus / 100) / 1.13;
    if (!(ref >= 180 && ref <= 540)) return null;
    return { vma: Math.round(3600 / (ref * shareAt(10)) * 10) / 10, ref10k: fmtPace(ref) };
  }

  /* Repères d'allure sur PLAT uniquement, en secondes/km : [rapide, lent]. */
  function paceRange(profile, effort, bump) {
    if (profile.noPace) return null; // niveau pas encore mesuré : on n'invente rien
    const ref = refPace(profile);
    const vmaPace = 3600 / (num(profile.vma) || 14);
    const nudge = 1 - 0.015 * (bump || 0);
    switch (effort) {
      case 'recover': return [ref * 1.18, ref * 1.26];   // échauffement, récup, retour au calme
      case 'easy': return [Math.max(ref * 1.04, ref * 1.08 * nudge), ref * 1.18 * nudge];
      case 'steady': return [ref * 1.04 * nudge, ref * 1.09 * nudge];
      case 'threshold': return [ref * 0.99, ref * 1.05];
      case 'vma': return [vmaPace / 1.03, vmaPace / 0.97];
      default: return null;
    }
  }

  function hrRange(profile, effort) {
    const lthr = num(profile.lthr), max = num(profile.hrMax), rest = num(profile.hrRest);
    const table = {
      lthr: { easy: [0.80, 0.89], steady: [0.90, 0.94], threshold: [0.95, 1.00] },
      reserve: { easy: [0.60, 0.72], steady: [0.72, 0.82], threshold: [0.82, 0.90] },
      max: { easy: [0.68, 0.78], steady: [0.78, 0.85], threshold: [0.85, 0.91] }
    };
    const pick = (kind, fn) => table[kind][effort] ? table[kind][effort].map(fn).map(Math.round) : null;
    if (lthr > 100 && lthr < 230) return pick('lthr', k => lthr * k);
    if (max > 120 && max < 240) {
      if (rest > 25 && rest < 110) return pick('reserve', k => rest + (max - rest) * k);
      return pick('max', k => max * k);
    }
    return null;
  }

  function hrMethod(profile) {
    if (!hrRange(profile, 'easy')) return 'Aucune FC renseignée : on se guide aux sensations et au temps';
    if (num(profile.lthr) > 100) return 'Zones calculées sur ta FC d\'effort long et rapide';
    return num(profile.hrRest) > 25 ? 'Zones Karvonen (FC max + FC repos)' : 'Zones en % de la FC max';
  }

  /* Les intensités en mots simples : [nom, comment le sentir, niveau 1 à 5, couleur]. */
  const FEEL = {
    recover: ['Très tranquille', 'Tu pourrais chanter. Marcher est permis.', 1, '#8b93a1'],
    easy: ['Tranquille', 'Tu parles en phrases complètes.', 2, '#2fe08a'],
    drill: ['Lent et contrôlé', 'Le geste propre avant la vitesse.', 2, '#e7c43c'],
    steady: ['Soutenu', 'Tu parles encore, mais par phrases courtes.', 3, '#f0c020'],
    hike: ['Marche rapide', 'Le souffle est fort, le pas reste régulier.', 3, '#f0a020'],
    threshold: ['Rapide', 'Quelques mots seulement. Dur, mais tu tiens.', 4, '#ff7a2f'],
    vma: ['Très rapide', 'Impossible de parler. Vif, sans sprinter.', 5, '#ff3148'],
    max: ['À fond', 'Tout ce que tu as, en restant propre.', 5, '#ff3148']
  };
  const HARD = ['threshold', 'vma', 'max'];
  const MODERATE = ['steady', 'hike'];

  /* ---------- Briques de séance ---------- */
  const step = (type, name, sec, effort, note, extra) =>
    Object.assign({ type, name, sec, effort, note: note || '' }, extra || {});
  const open = (type, name, effort, note) => step(type, name, 0, effort, note);
  const rep = (reps, steps) => ({ repeat: reps, steps });
  const warm = (min, note) => step('warmup', 'Échauffement', min * 60, 'recover', note || 'Progressif, finis avec 3 accélérations courtes.');
  const cool = min => step('cooldown', 'Retour au calme', min * 60, 'recover', 'Relâché, marche les 2 dernières minutes.');

  function stepSeconds(s) {
    if (s.repeat) return s.repeat * s.steps.reduce((a, x) => a + stepSeconds(x), 0);
    return s.sec;
  }
  const wu = total => total < 45 ? 10 : 15;
  const cd = total => total < 45 ? 5 : 10;
  const fill = (total, used) => Math.max(5, Math.round(total - used));
  /* Nombre de répétitions qui tiennent dans le temps disponible (au moins 2). */
  const fit = (reps, minutesEach, available) => clamp(Math.floor(available / minutesEach), 2, reps);

  /* Chaque constructeur reçoit (durée cible en min, contexte). level ∈ [-2 ; 4]. */
  const BUILDERS = {
    test() {
      return {
        name: 'Test 6 minutes', goal: 'Mesurer ton niveau pour régler toutes tes allures.', hard: true,
        steps: [warm(15), step('interval', 'Test 6 minutes à fond', 360, 'max', 'Sur terrain plat. Pars régulier, puis donne tout. Note la distance parcourue.', { test: true }), cool(10)]
      };
    },
    hillsShort(total, c) {
      const reps = clamp(8 + c.level, 5, 14);
      const work = c.level >= 2 ? 45 : 30;
      const w = wu(total), k = cd(total);
      const where = c.terrain === 'plat' ? 'Escaliers, rampe de parking ou tapis incliné 8-10 %.' : 'Côte de 6-12 %, bon revêtement.';
      const main = [rep(reps, [
        step('interval', 'Côte explosive', work, 'max', 'Foulée courte et dynamique, bras actifs, buste droit. ' + where),
        step('recover', 'Descente souple', work * 2 + 15, 'recover', 'Redescends en trottinant ou en marchant.')
      ])];
      const used = w + k + stepSeconds(main[0]) / 60;
      const rest = fill(total, used);
      return {
        name: 'Hilly Reps Run ' + reps + ' × ' + work + ' s', goal: 'Puissance et économie en montée.', hard: true,
        steps: [warm(w)].concat(main, [step('run', 'Footing vallonné', rest * 60, 'easy', 'Relance en haut de chaque bosse.'), cool(k)])
      };
    },
    hillsLong(total, c) {
      const short = c.terrain !== 'vallonne' && c.terrain !== 'mixte';
      const work = short ? 2 : clamp(4 + Math.floor(c.level / 2), 3, 7);
      const w = wu(total), k = cd(total);
      const reps = fit(clamp((short ? 7 : 4) + Math.floor(c.level / 2), 3, 9), work * 1.8, total - w - k - 5);
      const main = rep(reps, [
        step('interval', 'Montée rapide', work * 60, 'threshold', 'Effort régulier, sans t\'arrêter ni exploser. Marche active si > 20 %.'),
        step('recover', 'Descente technique', Math.round(work * 60 * 0.8), 'easy', 'Regard loin, appuis courts et légers.')
      ]);
      const rest = fill(total, w + k + stepSeconds(main) / 60);
      return {
        name: 'Hilly Intervals Run ' + reps + ' × ' + work + ' min', goal: 'Tenir un effort dur en montée et bien redescendre.', hard: true,
        steps: [warm(w), main, step('run', 'Footing nature', rest * 60, 'easy', ''), cool(k)]
      };
    },
    hike(total, c) {
      const w = wu(total), k = cd(total);
      const reps = fit(clamp(5 + c.level, 3, 10), 6.5, total - w - k - 5);
      const main = rep(reps, [
        step('interval', 'Marche dynamique raide', 180, 'hike', 'Pente 12-25 % (ou tapis 15 %). Mains sur les cuisses, grands pas, cadence régulière.'),
        step('run', 'Relance en haut', 60, 'threshold', 'Relance tout de suite en courant : c\'est là que se gagne le temps en trail.'),
        step('recover', 'Descente facile', 150, 'easy', '')
      ]);
      const rest = fill(total, w + k + stepSeconds(main) / 60);
      return {
        name: 'Power Hike ' + reps + ' × 3 min', goal: 'Marcher vite en montée et relancer.', hard: true,
        steps: [warm(w), main, step('run', 'Footing nature', rest * 60, 'easy', ''), cool(k)]
      };
    },
    vma(total, c) {
      const w = wu(total) + 5, k = cd(total);
      let main, name;
      if (c.cycle % 2 === 0) {
        const reps = clamp(9 + c.level, 6, 13);
        main = [rep(2, [rep(reps, [
          step('interval', 'Vite 30"', 30, 'vma', 'Vif et relâché, foulée haute.', { flat: true }),
          step('recover', 'Petit trot', 30, 'recover', '')
        ]), step('recover', 'Récup entre séries', 150, 'recover', '')])];
        name = 'Intervals Run 30/30';
      } else {
        const reps = clamp(5 + c.level, 4, 9);
        main = [rep(reps, [
          step('interval', 'Vite 2\'', 120, 'vma', 'Le même rythme du premier au dernier.', { flat: true }),
          step('recover', 'Petit trot', 90, 'recover', '')
        ])];
        name = 'Intervals Run ' + reps + ' × 2 min';
      }
      // La répétition imbriquée est dépliée : la montre ne gère qu'un niveau.
      if (main[0].steps[0].repeat) {
        const block = main[0].steps;
        main = [block[0], block[1], JSON.parse(JSON.stringify(block[0]))];
      }
      const used = w + k + main.reduce((a, s) => a + stepSeconds(s), 0) / 60;
      const rest = fill(total, used);
      return {
        name, goal: 'Courir plus vite et souffler mieux.', hard: true,
        steps: [warm(w)].concat(main, rest >= 8 ? [step('run', 'Footing vivant', rest * 60, 'easy', '')] : [], [cool(k)])
      };
    },
    threshold(total, c) {
      const plans = [[3, 7], [3, 8], [3, 10], [2, 15], [3, 12]];
      let [reps, min] = plans[clamp(1 + c.level, 0, 4)];
      const w = wu(total), k = cd(total);
      while (min > 5 && w + k + reps * (min + 2) > total + 10) min -= 1;
      const main = rep(reps, [
        step('interval', 'Bloc rapide', min * 60, 'threshold', 'Quelques mots possibles, pas une phrase. Ne pars pas trop vite.', { flat: c.terrain === 'plat' || c.terrain === 'mixte' }),
        step('recover', 'Petit trot', 120, 'recover', '')
      ]);
      const rest = fill(total, w + k + stepSeconds(main) / 60);
      return {
        name: 'Tempo Run ' + reps + ' × ' + min + ' min', goal: 'Tenir vite plus longtemps.', hard: true,
        steps: [warm(w), main].concat(rest >= 8 ? [step('run', 'Footing vivant', rest * 60, 'easy', '')] : [], [cool(k)])
      };
    },
    fartlek(total, c) {
      const w = wu(total), k = cd(total);
      const reps = fit(clamp(8 + c.level, 5, 13), 3, total - w - k - 5);
      const main = rep(reps, [
        step('interval', 'Relance', 60, 'threshold', 'Sur une bosse, un faux plat ou une sortie de virage.'),
        step('run', 'Libre', 120, 'easy', '')
      ]);
      const rest = fill(total, w + k + stepSeconds(main) / 60);
      return {
        name: 'Speed Play Run ' + reps + ' × 1 min', goal: 'Changements de rythme sur sentier.', hard: true,
        steps: [warm(w), main, step('run', 'Footing nature', rest * 60, 'easy', ''), cool(k)]
      };
    },
    long(total, c) {
      const finish = c.level >= 1 && total >= 60 ? clamp(5 + 5 * c.level, 10, 20) : 0;
      const end = finish ? 5 : 10;
      const body = total - 15 - finish - end;
      const blocks = clamp(Math.floor(body / 25), 1, 7);
      const blockMin = Math.round(body / blocks);
      const climb = Math.round(blockMin * 0.3);
      const main = rep(blocks, [
        step('run', 'Sentier libre', (blockMin - climb) * 60, 'easy', 'Boire toutes les 15 min, manger dès 60 min de sortie.'),
        step('run', 'Montée active', climb * 60, 'hike', 'Marche vite dès que la pente dépasse ta foulée efficace.')
      ]);
      // Un seul bloc : pas de répétition (la montre attend au moins 2 tours).
      const steps = [step('warmup', 'Départ progressif', 15 * 60, 'recover', 'Ne pars pas au rythme d\'un 10 km.')]
        .concat(blocks > 1 ? [main] : main.steps);
      if (finish) steps.push(step('run', 'Fin tonique', finish * 60, 'steady', 'Termine avec du rythme, technique propre.'));
      steps.push(cool(end));
      return { name: (c.terrain === 'plat' ? 'Long Run ' : 'Hilly Long Run ') + total + ' min', goal: 'Endurance, D+ et gestion en nature.', hard: false, steps };
    },
    /* Easy Run : un footing à allure confortable mais vivante, sans accélération ni fin rapide. */
    easy(total) {
      const steps = [step('warmup', 'Mise en route', 10 * 60, 'recover', ''),
        step('run', 'Footing vivant', fill(total, 10) * 60, 'easy', 'Foulée dynamique, tu peux parler.', { alert: true })];
      return { name: 'Easy Run', goal: 'Volume sans casser la foulée.', hard: false, steps };
    },
    flat(total) {
      return {
        name: 'Easy Run terrain facile', goal: 'Bouger sans agresser la zone sensible.', hard: false,
        steps: [step('run', 'Footing facile', total * 60, 'easy', 'Terrain plat et souple. Si la douleur monte ou modifie ta foulée : STOP et rentre en marchant.')]
      };
    },
    recovery(total) {
      return {
        name: 'Recovery Run', goal: 'Récupérer en bougeant.', hard: false,
        steps: [step('run', 'Très facile', total * 60, 'recover', 'Vélo ou marche acceptés.')]
      };
    },
    cross(total) {
      return {
        name: 'Vélo ou natation facile', goal: 'Garder le cardio sans impact.', hard: false, sport: 'cross',
        steps: [step('run', 'Endurance sans impact', total * 60, 'easy', 'Uniquement si c\'est totalement indolore.')]
      };
    },
    rest() {
      return {
        name: 'Repos et avis médical', goal: 'Laisser guérir. Consulte un médecin ou un kiné.', hard: false, sport: 'rest',
        steps: [open('rest', 'Repos', 'recover', 'Pas de course tant que la douleur persiste au quotidien.')]
      };
    },
    strength(total, c) {
      const rounds = total <= 25 ? 2 : 3;
      const ex = [
        ['Squats ou fentes', 'Fentes arrière, 10 par jambe.'],
        ['Step-up', 'Montées sur marche, 10 par jambe, pousse sur le talon.'],
        ['Mollets excentriques', 'Monte à 2 pieds, descends lentement sur 1, 10 par jambe.'],
        ['Squat excentrique', 'Descends en 4 secondes : prépare les descentes.'],
        ['Gainage', 'Planche puis côtés, 30 s chacun.']
      ];
      const list = c.light ? ex.filter((_, i) => i === 2 || i === 4) : ex;
      return {
        name: c.light ? 'Renfo léger (mollets + gainage)' : 'Renfo trail ' + rounds + ' tours', goal: 'Solidité : descentes, chevilles, posture.', hard: false, sport: 'strength',
        steps: [step('warmup', 'Mobilité', 300, 'recover', 'Chevilles, hanches, corde ou montées de genoux.'),
          rep(rounds, list.map(([n, note]) => step('interval', n, 45, 'drill', note))
            .concat([step('rest', 'Récup', 60, 'recover', '')]))]
      };
    }
  };

  const SPEED = { recover: 1.28, easy: 1.13, steady: 1.06, threshold: 1.02, max: 1.1, hike: 2.0, drill: 1.3 };

  /* Au-delà de 30 m de montée par km, une allure de plat ne veut plus rien dire. */
  const isHilly = s => s.sport === 'run' && s.km > 0 && s.dplus / s.km >= 30;
  function finalize(raw, meta, ctx) {
    const s = Object.assign({ sport: 'run' }, raw, meta);
    let sec = 0, hard = 0, mod = 0;
    const walk = (list, mult) => list.forEach(x => {
      if (x.repeat) return walk(x.steps, mult * x.repeat);
      sec += x.sec * mult;
      if (HARD.includes(x.effort)) hard += x.sec * mult;
      else if (MODERATE.includes(x.effort)) mod += x.sec * mult;
    });
    walk(s.steps, 1);
    s.min = Math.round(sec / 60);
    s.hardMin = s.sport === 'run' ? Math.round(hard / 60) : 0;
    s.modMin = s.sport === 'run' ? Math.round(mod / 60) : 0;
    const dRate = { vallonne: { long: 7, hillsLong: 7, hike: 8, hillsShort: 4, fartlek: 4, easy: 3, threshold: 3 },
      court: { long: 4, hillsLong: 5, hike: 6, hillsShort: 4, fartlek: 3, easy: 2, threshold: 2 },
      plat: { long: 1, hillsLong: 3, hike: 5, hillsShort: 2, fartlek: 0.5, easy: 0.5, threshold: 0 } };
    const rate = (dRate[ctx.terrain] || dRate.vallonne)[s.kind] || 0;
    s.dplus = Math.round(s.min * rate * (ctx.dFactor || 1) / 10) * 10;
    if (s.sport === 'run' && !ctx.profile.noPace) {
      const p = refPace(ctx.profile) * (s.kind === 'long' ? 1.16 : SPEED.easy);
      s.km = Math.max(1, Math.round((s.min * 60 / p - s.dplus / 130) * 2) / 2);
    } else s.km = 0;
    return s;
  }

  /* ---------- Charge et semaine ---------- */
  function weekStats(journal, monday) {
    const a = toISO(monday), b = toISO(addDays(monday, 6));
    const list = journal.filter(e => e.date >= a && e.date <= b);
    const out = { count: list.length, min: 0, runMin: 0, km: 0, dplus: 0, easy: 0, mod: 0, hard: 0, load: 0 };
    list.forEach(e => {
      const m = num(e.min), r = num(e.rpe) || 5;
      out.min += m; out.load += m * r;
      if (e.sport === 'strength' || e.sport === 'cross') return;
      out.runMin += m; out.km += num(e.km); out.dplus += num(e.dplus);
      out[r <= 4 ? 'easy' : r <= 6 ? 'mod' : 'hard'] += m;
    });
    return out;
  }

  function cycleInfo(state, monday) {
    const len = state.profile.cycleLength === 3 ? 3 : 4;
    const w = weeksBetween(fromISO(state.cycleStart), monday);
    const index = ((w % len) + len) % len;
    return { len, index, number: Math.floor(w / len) + 1, deload: index === len - 1 };
  }

  function raceInfo(state, monday) {
    const m = state.mode;
    if (m.type !== 'objectif' || !/^\d{4}-\d{2}-\d{2}$/.test(m.raceDate || '')) return null;
    const left = weeksBetween(monday, fromISO(m.raceDate));
    if (left < 0) return null;
    const phase = left === 0 ? 'Semaine de course' : left === 1 ? 'Affûtage' : left === 2 ? 'Pic de spécificité' : left <= 7 ? 'Spécifique' : 'Fondation';
    return { left, phase, date: m.raceDate, km: num(m.raceKm), dplus: num(m.raceDplus) };
  }

  /* ---------- Bilan : ce que tu as fait et ressenti règle la suite ---------- */
  const isRun = e => e.sport !== 'strength' && e.sport !== 'cross';
  function review(state, monday, today) {
    const now = mondayOf(today || new Date());
    const end = monday < now ? monday : now;
    const out = { step: 0, last: 0, why: '' };
    const dates = state.journal.map(e => e.date).filter(Boolean).sort();
    if (!dates.length) return out;
    const first = mondayOf(fromISO(dates[0]));
    let m = weeksBetween(first, end) > 26 ? addDays(end, -182) : first;
    for (; m < end; m = addDays(m, 7)) {
      const a = toISO(m), b = toISO(addDays(m, 6));
      const week = state.journal.filter(e => e.date >= a && e.date <= b);
      const runs = week.filter(isRun);
      const mods = (state.weeks[a] || {}).mods || {};
      const p = state.profile;
      const planned = mods.limit ? num(mods.limit.sessions)
        : Math.min(clamp(num(p.sessions) || 3, 1, 6), new Set(p.days).size || 3);
      const rated = runs.filter(e => num(e.target) && num(e.rpe));
      const gap = rated.length ? rated.reduce((s, e) => s + num(e.rpe) - num(e.target), 0) / rated.length : null;
      const pain = week.some(e => num(e.pain) >= 4);
      let move = 0, why = 'semaine correcte, on consolide';
      if (pain) { move = -1; why = 'tu as signalé une douleur'; }
      else if (gap !== null && gap >= 1.5) { move = -1; why = 'tes séances t\'ont paru plus dures que prévu'; }
      else if (runs.length < planned / 2 && toISO(m) !== toISO(first)) { move = -1; why = 'moins de la moitié des séances ont été faites'; }
      else if (planned && runs.length >= planned && gap !== null && gap <= 0.5 && !cycleInfo(state, m).deload) {
        move = 1; why = 'tu as tout fait, sans que ce soit plus dur que prévu';
      }
      out.step = clamp(out.step + move, -3, 4);
      out.last = move; out.why = why;
    }
    return out;
  }

  /* Nouvelle allure 10 km proposée (jamais appliquée seule). */
  function suggestPace(state, today) {
    const now = today || new Date();
    const ref = parsePace(state.profile.ref10k);
    if (!ref || state.profile.noPace) return null;
    const from = toISO(addDays(now, -42)), after = state.paceSet || '';
    const recent = state.journal.filter(e => isRun(e) && e.date >= from && e.date <= toISO(now) && e.date > after)
      .sort((a, b) => a.date.localeCompare(b.date));
    let best = null;
    recent.forEach(e => {
      const km = num(e.km), min = num(e.min), dplus = num(e.dplus);
      if (km < 5 || min < 18 || dplus / km > 15 || num(e.rpe) < 7 || num(e.pain) >= 4) return;
      const d = km + dplus / 100;
      const pace = min * 60 * Math.pow(10 / d, 1.06) / 10;
      if (pace <= ref - 4 && (!best || pace < best.pace)) best = { pace, e };
    });
    if (best && best.e.id !== state.paceSkip)
      return { pace: fmtPace(Math.round(Math.max(best.pace, ref - 8))), id: best.e.id,
        why: 'Ta sortie de ' + String(num(best.e.km)).replace('.', ',') + ' km en ' + num(best.e.min) + ' min montre que tu vaux mieux que ' + fmtPace(ref) + ' /km.' };
    const rated = recent.filter(e => num(e.target) && num(e.rpe)).slice(-3);
    const last = rated[rated.length - 1];
    if (rated.length === 3 && rated.every(e => num(e.rpe) - num(e.target) >= 2) && last.id !== state.paceSkip)
      return { pace: fmtPace(Math.round(ref + 5)), id: last.id, why: 'Tes 3 dernières séances ont été bien plus dures que prévu.' };
    return null;
  }

  function baseMinutes(state, monday, sessions, cyc, step) {
    const p = state.profile;
    let base = num(p.weeklyMin) || [0, 60, 100, 150, 200, 250, 300][sessions];
    if (state.mode.type !== 'entretien') base *= 1 + Math.min(0.2, 0.04 * Math.max(0, cyc.number - 1));
    base *= 1 + 0.04 * step;
    const past = [1, 2, 3, 4].map(i => weekStats(state.journal, addDays(monday, -7 * i)).runMin).filter(v => v > 0);
    let capped = false;
    if (past.length >= 3) {
      const ceiling = past.reduce((a, b) => a + b, 0) / past.length * 1.15;
      if (base > ceiling) { base = ceiling; capped = true; }
    }
    return { base, capped };
  }

  function pickDays(profile, n) {
    const days = [...new Set(profile.days)].filter(d => d >= 0 && d <= 6).sort();
    const avail = days.length ? days : [1, 3, 6];
    const longDay = avail.includes(profile.longDay) ? profile.longDay : avail[avail.length - 1];
    const chosen = [longDay];
    const dist = (a, b) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b));
    while (chosen.length < Math.min(n, avail.length)) {
      let best = null, score = -1;
      avail.filter(d => !chosen.includes(d)).forEach(d => {
        const ds = chosen.map(c => dist(c, d));
        const sc = Math.min(...ds) * 10 + ds.reduce((a, b) => a + b, 0);
        if (sc > score) { score = sc; best = d; }
      });
      chosen.push(best);
    }
    return { longDay, others: chosen.slice(1), avail };
  }

  function generateWeek(state, mondayDate, today) {
    const monday = mondayOf(mondayDate);
    const key = toISO(monday);
    const p = state.profile;
    const ov = state.weeks[key] || {};
    const mods = ov.mods || {};
    const cyc = cycleInfo(state, monday);
    const race = raceInfo(state, monday);
    const notes = [];

    let auto = cyc.deload ? 'cool' : (ROTATIONS[state.mode.type] || ROTATIONS.entretien)[cyc.index];
    let factor = cyc.deload ? 0.72 : 1 + cyc.index * (cyc.len === 3 ? 0.1 : 0.08);
    let dFactor = state.mode.type === 'dplus' ? 1.2 : 1;
    if (race) {
      if (race.left <= 1) { auto = 'cool'; factor = race.left === 0 ? 0.45 : 0.65; }
      else if (race.left <= 7) { auto = race.left % 2 ? 'cotes' : 'long'; factor = race.left === 2 ? 1.1 : factor; }
      if (race.km && race.dplus) dFactor = clamp(race.dplus / race.km / 40, 0.6, 1.5);
    }
    const theme = ov.theme && ov.theme !== 'auto' && THEMES[ov.theme] ? ov.theme : auto;
    if (theme === 'cool' && !cyc.deload && !race) factor = Math.min(factor, 0.75);

    let sessions = clamp(num(p.sessions) || 3, 1, 6);
    const availCount = new Set(p.days).size || 3;
    if (sessions > availCount) {
      sessions = availCount;
      notes.push('Seulement ' + availCount + ' jour(s) disponible(s) : ' + availCount + ' séance(s) planifiée(s).');
    }
    const rv = review(state, monday, today);
    const bm = baseMinutes(state, monday, sessions, cyc, rv.step);
    if (rv.why) {
      const pct = rv.step * 4;
      notes.push('Bilan : ' + rv.why + '. ' + (pct ? 'Volume ajusté de ' + (pct > 0 ? '+' : '') + pct + ' % par rapport à ta base.' : 'Volume de base.'));
    }
    if (bm.capped) notes.push('Volume plafonné à +15 % de ta moyenne réellement courue (anti-cramage).');

    let level = cyc.deload ? -1 : cyc.index;
    const bump = clamp(num(mods.intensity), -2, 2);
    level += bump + Math.trunc(rv.step / 2);
    if (mods.fatigue) { factor *= 0.7; level -= 2; notes.push('Mode fatigue : volume -30 %, une seule séance intense au maximum.'); }
    if (bump > 0) notes.push('Plus de rythme : répétitions en plus, footings progressifs, repères d\'allure resserrés.');
    if (bump < 0) notes.push('Semaine adoucie : moins de répétitions.');
    level = clamp(level, -2, 4);

    const total = bm.base * factor;
    const longCap = race && race.km >= 30 ? 240 : 180;
    let longMin = clamp(total * (sessions <= 2 ? 0.55 : 0.4) * (theme === 'long' ? 1.15 : theme === 'vitesse' ? 0.85 : 1), 50, longCap);
    if (num(p.longMin)) longMin = Math.min(longMin, Math.max(45, num(p.longMin) * factor * 1.05));
    if (sessions === 1) longMin = clamp(total, 45, longCap);
    longMin = round5(longMin);
    const keyMin = round5(clamp(total * 0.23, 45, 75));

    const vmaOrHills = cyc.number % 2 ? 'hillsShort' : 'hillsLong';
    const plan = {
      cotes: [vmaOrHills, 'hike'],
      long: ['hike', 'threshold'],
      vitesse: ['vma', 'threshold'],
      mix: ['fartlek', vmaOrHills],
      cool: ['fartlek', 'easy']
    }[theme];

    const layout = [
      ['long'], ['key1', 'long'], ['key1', 'easy1', 'long'], ['key1', 'easy1', 'key2', 'long'],
      ['key1', 'easy1', 'key2', 'easy2', 'long'], ['key1', 'easy1', 'key2', 'easy2', 'long', 'rec']
    ][sessions - 1].slice();
    if (sessions === 1 && (theme === 'cotes' || theme === 'vitesse')) layout[0] = 'key1';

    const easyCount = layout.filter(s => s.startsWith('easy')).length;
    const keyCount = layout.filter(s => s.startsWith('key')).length;
    const easyMin = round5(clamp((total - longMin - keyMin * keyCount) / Math.max(1, easyCount), 30, 70));

    let items = layout.map(slot => {
      if (slot === 'long') return { slot, kind: 'long', dur: longMin, prio: 2 };
      if (slot === 'key1') return { slot, kind: plan[0], dur: sessions === 1 ? longMin : keyMin, prio: 1 };
      if (slot === 'key2') return { slot, kind: plan[1], dur: plan[1] === 'easy' ? easyMin : keyMin, prio: 3 };
      if (slot === 'rec') return { slot, kind: 'recovery', dur: 30, prio: 6 };
      return { slot, kind: 'easy', dur: easyMin, prio: slot === 'easy1' ? 4 : 5 };
    });

    if (race && race.left === 0) {
      items = items.filter(i => i.slot === 'key1' || i.slot === 'easy1');
      items.forEach(i => { i.kind = 'easy'; i.dur = 35; });
      notes.push('Semaine de course : on reste frais. Bonne course !');
    }
    if (mods.fatigue) {
      let keys = 0;
      items.forEach(i => {
        if (i.slot.startsWith('key') && ++keys > 1) i.kind = 'easy';
        i.dur = Math.max(25, round5(i.dur * (i.slot === 'long' ? 0.75 : 0.85)));
      });
    }

    let light = !!mods.fatigue || cyc.deload;
    let strengthCount = clamp(num(p.strength), 0, 2);
    if (race && race.left <= 1) strengthCount = 0;

    const pain = mods.pain;
    if (pain) {
      const lvl = num(pain.level);
      if (lvl >= 7) {
        items = items.slice(0, 1).map(i => Object.assign(i, { kind: 'rest', dur: 0 }));
        strengthCount = 0;
        notes.push('Douleur forte : arrêt de la course et consultation médicale avant de reprendre.');
      } else if (lvl >= 5) {
        items.forEach(i => { i.kind = 'cross'; i.dur = Math.min(45, round5(i.dur * 0.6)); });
        strengthCount = 0;
        notes.push('Douleur marquée : course suspendue cette semaine. Si elle persiste plus de quelques jours, consulte.');
      } else {
        items.forEach(i => { i.kind = 'flat'; i.dur = Math.max(20, round5(i.dur * 0.65)); });
        light = true;
        notes.push('Gêne légère (' + (PAIN_AREAS[pain.area] || 'autre') + ') : ni intensité ni dénivelé marqué, volume réduit.' +
          (pain.area === 'genou' ? ' Évite les descentes.' : pain.area === 'mollet' ? ' Évite côtes et pointe de pied.' : ''));
      }
    }

    const limit = mods.limit;
    if (limit) {
      const n = clamp(num(limit.sessions), 0, 6);
      const maxMin = clamp(num(limit.maxMin) || 60, 20, 300);
      items = items.slice().sort((a, b) => a.prio - b.prio).slice(0, n);
      items.forEach(i => { i.dur = Math.min(i.dur, round5(maxMin)); });
      strengthCount = Math.min(strengthCount, n >= 2 ? 1 : 0);
      notes.push('Semaine compressée : on garde l\'essentiel (' + n + ' séance(s), ' + maxMin + ' min max). Rien à rattraper ensuite.');
    }

    const days = pickDays(p, items.length);
    // Toujours dans le même ordre sur la semaine : qualité, footing, (qualité, footing), puis la sortie longue.
    const longIdx = items.findIndex(i => i.slot === 'long');
    const dayOf = items.map((i, idx) => idx === longIdx ? days.longDay : null);
    const free0 = days.others.slice(0, items.length - (longIdx < 0 ? 0 : 1)).sort((a, b) => a - b);
    // La récupération va de préférence au lendemain de la sortie longue.
    const recIdx = items.findIndex(i => i.slot === 'rec');
    if (recIdx >= 0 && free0.length) {
      const after = free0.indexOf((days.longDay + 1) % 7);
      dayOf[recIdx] = free0.splice(after < 0 ? free0.length - 1 : after, 1)[0];
    }
    const ORDER = ['key1', 'easy1', 'key2', 'easy2'];
    items.map((i, idx) => idx).filter(idx => idx !== longIdx && idx !== recIdx)
      .sort((a, b) => ORDER.indexOf(items[a].slot) - ORDER.indexOf(items[b].slot))
      .forEach(idx => { dayOf[idx] = free0.length ? free0.shift() : days.longDay; });

    // Semaine de test : le premier jour disponible mesure le niveau, le reste reste facile.
    let testWeek = false;
    // Tant que rien n'a été mesuré, la semaine de test se reporte sur la semaine en cours.
    const pending = p.noPace && p.testWeek && p.testWeek < key && key === toISO(mondayOf(today || new Date()));
    if ((p.testWeek === key || pending) && !mods.pain && !mods.fatigue) {
      const open = items.map((_, i) => i).filter(i => toISO(addDays(monday, dayOf[i])) >= (p.since || '')).sort((a, b) => dayOf[a] - dayOf[b]);
      if (open.length) {
        testWeek = true;
        items.forEach((it, i) => { if (i === open[0]) it.kind = 'test'; else { it.kind = 'easy'; it.dur = Math.min(it.dur, 45); } });
        notes.push('Semaine de test : un seul effort à fond, le reste tranquille. Note la distance du test et tes allures se règlent.');
      }
    }
    const ctx = { level, cycle: cyc.number, terrain: p.terrain, light, dFactor, profile: p };
    const out = items.map((i, idx) => finalize(BUILDERS[i.kind](i.dur, ctx),
      { id: key + '-' + i.slot, kind: i.kind, day: dayOf[idx] }, ctx));

    const runDays = new Set(out.map(s => s.day));
    const free = [0, 1, 2, 3, 4, 5, 6].filter(d => !runDays.has(d) && d !== (days.longDay + 6) % 7);
    const strengthDays = [free[0], free[Math.floor(free.length / 2)]];
    for (let n = 0; n < strengthCount; n++) {
      const day = strengthDays[n] !== undefined ? strengthDays[n] : n * 3;
      out.push(finalize(BUILDERS.strength(light ? 20 : 30, ctx), { id: key + '-renfo' + (n + 1), kind: 'strength', day }, ctx));
    }

    // Les séances déjà réalisées restent figées telles qu'elles ont été faites.
    const locked = ov.locked || {};
    Object.keys(locked).forEach(id => {
      const at = out.findIndex(s => s.id === id);
      if (at >= 0) out[at] = locked[id]; else out.push(locked[id]);
    });
    out.sort((a, b) => a.day - b.day);

    // Rien avant l'inscription : le programme commence le jour où le compte est créé.
    const since = p.since || '';
    const shown = out.filter(s => locked[s.id] || toISO(addDays(monday, s.day)) >= since);
    const runs = shown.filter(s => s.sport === 'run');
    const sum = f => runs.reduce((a, s) => a + s[f], 0);
    return {
      key, monday, testWeek, theme, autoTheme: auto, cycle: cyc, race, notes, sessions: shown,
      totals: { min: sum('min'), km: sum('km'), dplus: sum('dplus'), hardMin: sum('hardMin'), modMin: sum('modMin') }
    };
  }

  /* ---------- Fatigue et dérive ---------- */
  function drift(e) {
    const a = num(e.hr1), b = num(e.hr2);
    return a > 60 && b > 60 ? (b - a) / a * 100 : null;
  }

  function alerts(state, today) {
    const now = today || new Date();
    const j = state.journal.slice().sort((a, b) => a.date.localeCompare(b.date));
    const since = n => { const from = toISO(addDays(now, -n + 1)); return j.filter(e => e.date >= from && e.date <= toISO(now)); };
    const out = [];
    const load = list => list.reduce((a, e) => a + num(e.min) * (num(e.rpe) || 5), 0);
    const week = load(since(7)), month = since(28);
    const oldest = j.length ? j[0].date : '';
    if (oldest && oldest <= toISO(addDays(now, -21)) && month.length >= 6 && week > 1.4 * load(month) / 4)
      out.push('Charge des 7 derniers jours nettement au-dessus de ta moyenne sur 4 semaines.');
    const last = since(14).slice(-3);
    if (last.length === 3 && last.reduce((a, e) => a + num(e.rpe), 0) / 3 >= 7.5)
      out.push('Tes 3 dernières séances t\'ont paru très dures.');
    const d = since(14).map(drift).filter(v => v !== null);
    if (d.length && d[d.length - 1] > 7)
      out.push('Dérive cardiaque de ' + d[d.length - 1].toFixed(1) + ' % sur la dernière séance mesurée (> 7 % : fatigue, chaleur, hydratation ou départ trop rapide).');
    if (since(7).some(e => num(e.pain) >= 4)) out.push('Douleur notée à 4/10 ou plus cette semaine.');
    return out;
  }

  const api = {
    DAY_NAMES, THEMES, MODES, PAIN_AREAS, FEEL, defaultState, toISO, fromISO, addDays, mondayOf, weeksBetween,
    isHilly, parsePace, fmtPace, parseTime, fromRaces, fromTest, fromRun, refPace, paceRange, hrRange, hrMethod, generateWeek, weekStats, cycleInfo, raceInfo, review, suggestPace,
    drift, alerts, stepSeconds, num
  };
  root.TrailEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
