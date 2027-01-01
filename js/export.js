/* Exports : fichier .fit "workout", texte pour Garmin Connect, JSON, archive ZIP. */
(function (root) {
  'use strict';
  const E = root.TrailEngine || require('./engine.js');

  /* ---------- FIT ---------- */
  const CRC_TABLE = [0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401,
    0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400];
  function fitCrc(bytes) {
    let crc = 0;
    for (const b of bytes) {
      let t = CRC_TABLE[crc & 0xF];
      crc = (crc >> 4) & 0x0FFF; crc = crc ^ t ^ CRC_TABLE[b & 0xF];
      t = CRC_TABLE[crc & 0xF];
      crc = (crc >> 4) & 0x0FFF; crc = crc ^ t ^ CRC_TABLE[(b >> 4) & 0xF];
    }
    return crc;
  }

  const BASE = { enum: [0x00, 1], u16: [0x84, 2], u32: [0x86, 4], u32z: [0x8C, 4], str: [0x07, 0] };
  const le = (v, n) => Array.from({ length: n }, (_, i) => (v >>> (8 * i)) & 0xFF);

  function strBytes(s, size) {
    const enc = new TextEncoder();
    const out = [];
    for (const ch of String(s)) {
      const b = enc.encode(ch);
      if (out.length + b.length > size - 1) break; // toujours un zéro final, jamais de caractère coupé
      out.push(...b);
    }
    while (out.length < size) out.push(0);
    return out;
  }

  /* fields : [numéro, type, valeur, tailleSiTexte] */
  function message(local, global, fields) {
    const def = [0x40 | local, 0, 0, ...le(global, 2), fields.length];
    const data = [local];
    fields.forEach(([num, type, value, size]) => {
      const [code, fixed] = BASE[type];
      const len = fixed || size;
      def.push(num, len, code);
      data.push(...(type === 'str' ? strBytes(value, len) : le(value, len)));
    });
    return def.concat(data);
  }

  const INTENSITY = { run: 0, rest: 1, warmup: 2, cooldown: 3, recover: 4, interval: 5 };
  const NAME_SIZE = 40, NOTE_SIZE = 120;

  /* Aplati les répétitions : FIT décrit "répéter depuis l'étape N, X fois". */
  function flatten(steps) {
    const out = [];
    const walk = list => list.forEach(s => {
      if (!s.repeat) return out.push(s);
      if (s.steps.some(x => x.repeat)) throw new Error('Répétitions imbriquées non prises en charge');
      const from = out.length;
      walk(s.steps);
      out.push({ repeatFrom: from, reps: s.repeat });
    });
    walk(steps);
    return out;
  }

  function targetFor(s, profile, bump) {
    const hr = E.hrRange(profile, s.effort);
    // La montre bipe hors de la fourchette d'allure : sur l'Easy Run et les efforts sur le plat, jamais en côte.
    if (profile.beep !== false && (s.alert || s.flat)) {
      const p = E.paceRange(profile, s.effort, bump);
      if (p) return { type: 0, low: Math.round(1000000 / p[1]), high: Math.round(1000000 / p[0]) };
    }
    // La FC réagit trop lentement pour des efforts de moins de 3 minutes.
    if (hr && s.sec >= 180) return { type: 1, low: hr[0] + 100, high: hr[1] + 100 };
    return { type: 2, low: 0, high: 0 };
  }

  function buildFit(session, profile, date) {
    const now = date || new Date();
    const stamp = Math.floor(now.getTime() / 1000) - 631065600; // époque FIT : 31/12/1989
    const sport = session.sport === 'strength' ? [10, 20] : session.sport === 'cross' ? [2, 0] : [1, 0];
    const steps = flatten(session.steps);
    let body = message(0, 0, [[0, 'enum', 5], [1, 'u16', 255], [2, 'u16', 0], [3, 'u32z', (stamp >>> 0) || 1], [4, 'u32', stamp]]);
    body = body.concat(message(1, 26, [[8, 'str', session.name, 48], [4, 'enum', sport[0]], [11, 'enum', sport[1]], [6, 'u16', steps.length]]));
    steps.forEach((s, i) => {
      let f;
      if (s.repeatFrom !== undefined) {
        f = { name: '', durType: 6, dur: s.repeatFrom, tType: 2, tValue: s.reps, low: 0, high: 0, intensity: 0, note: '' };
      } else {
        const t = targetFor(s, profile);
        const feel = E.FEEL[s.effort][0];
        f = {
          name: s.name, durType: s.sec ? 0 : 5, dur: s.sec * 1000, tType: t.type, tValue: 0, low: t.low, high: t.high,
          intensity: INTENSITY[s.type] ?? 0, note: feel + (s.note ? ' - ' + s.note : '')
        };
      }
      body = body.concat(message(2, 27, [
        [254, 'u16', i], [0, 'str', f.name, NAME_SIZE], [1, 'enum', f.durType], [2, 'u32', f.dur], [3, 'enum', f.tType],
        [4, 'u32', f.tValue], [5, 'u32', f.low], [6, 'u32', f.high], [7, 'enum', f.intensity], [8, 'str', f.note, NOTE_SIZE]
      ]));
    });
    const header = [14, 0x10, ...le(2132, 2), ...le(body.length, 4), 0x2E, 0x46, 0x49, 0x54];
    header.push(...le(fitCrc(header), 2));
    const all = header.concat(body);
    return Uint8Array.from(all.concat(le(fitCrc(all), 2)));
  }

  /* ---------- Texte / JSON ---------- */
  function fmtDur(sec) {
    if (!sec) return 'libre (bouton LAP)';
    const m = Math.floor(sec / 60), s = sec % 60;
    return m ? m + ' min' + (s ? ' ' + s + ' s' : '') : s + ' s';
  }

  function targetText(s, profile, bump, hilly) {
    const parts = [E.FEEL[s.effort][0]];
    const hr = E.hrRange(profile, s.effort);
    if (hr && s.sec >= 180) parts.push('FC ' + hr[0] + '-' + hr[1]);
    const showPace = s.flat || (!hilly && s.type === 'run' && s.effort === 'easy' && s.sec >= 180);
    const p = showPace ? E.paceRange(profile, s.effort, bump) : null;
    if (p) parts.push('repère plat ' + E.fmtPace(p[0]) + '-' + E.fmtPace(p[1]) + '/km');
    return parts.join(' · ');
  }

  function toText(session, profile) {
    const lines = [session.name, session.goal, 'Durée ~' + session.min + ' min' + (session.dplus ? ' · D+ indicatif ' + session.dplus + ' m' : ''), ''];
    const walk = (list, indent) => list.forEach(s => {
      if (s.repeat) {
        lines.push(indent + 'RÉPÉTER ' + s.repeat + ' fois :');
        walk(s.steps, indent + '    ');
      } else {
        lines.push(indent + '- ' + s.name + ' : ' + fmtDur(s.sec) + ' [' + targetText(s, profile, undefined, E.isHilly(session)) + ']');
        if (s.note) lines.push(indent + '    ' + s.note);
      }
    });
    walk(session.steps, '');
    return lines.join('\n');
  }

  const toJson = (session, profile) => JSON.stringify({
    name: session.name, goal: session.goal, sport: session.sport, minutes: session.min, steps: session.steps,
    heartRate: { easy: E.hrRange(profile, 'easy'), steady: E.hrRange(profile, 'steady'), threshold: E.hrRange(profile, 'threshold') }
  }, null, 2);

  function fileName(session, isoDate) {
    const slug = session.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    return isoDate + '_' + slug + '.fit';
  }

  /* ---------- ZIP sans compression ---------- */
  function crc32(bytes) {
    let c = ~0;
    for (const b of bytes) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1));
    }
    return ~c >>> 0;
  }
  function zip(files) {
    const local = [], central = [];
    let offset = 0;
    files.forEach(({ name, data }) => {
      const n = Array.from(new TextEncoder().encode(name));
      const common = [...le(20, 2), ...le(0x0800, 2), ...le(0, 2), ...le(0, 2), ...le(0x21, 2),
        ...le(crc32(data), 4), ...le(data.length, 4), ...le(data.length, 4), ...le(n.length, 2), ...le(0, 2)];
      const head = [...le(0x04034b50, 4), ...common, ...n];
      local.push(...head, ...data);
      central.push(...le(0x02014b50, 4), ...le(20, 2), ...common, ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(offset, 4), ...n);
      offset += head.length + data.length;
    });
    const end = [...le(0x06054b50, 4), ...le(0, 2), ...le(0, 2), ...le(files.length, 2), ...le(files.length, 2),
      ...le(central.length, 4), ...le(offset, 4), ...le(0, 2)];
    return Uint8Array.from(local.concat(central, end));
  }

  const api = { fitCrc, buildFit, flatten, toText, toJson, targetText, fmtDur, fileName, zip };
  root.TrailExport = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
