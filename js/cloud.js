/* Version hébergée sur claude.ai : téléchargements et synchro privée entre tes appareils.
   Sans claude.ai (fichier local), rien de tout ça ne s'active. */
(function (root) {
  'use strict';
  const hosted = !!(root.claude && root.claude.use);
  const BASE = 'trail-coach-sync';

  /* Fusion à trois : ce qui a changé ici depuis la dernière synchro part en ligne, le reste vient d'en ligne.
     base = contenu à la dernière synchro, local = contenu actuel, remote = contenu en ligne (chaînes JSON ; null = absent). */
  function merge(base, local, remote) {
    if (base === undefined) return remote !== undefined ? { value: remote, push: false } : { value: local, push: local !== undefined };
    if (local !== base) return { value: local, push: local !== remote };
    return { value: remote === undefined ? local : remote, push: remote === undefined && local !== undefined && local !== null };
  }

  /* Texte identique quel que soit l'ordre des champs, pour comparer sans faux changements. */
  const stable = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(n => [n, x[n]])) : x);

  function parts(state) {
    const head = Object.assign({}, state);
    delete head.journal;
    return { head: stable(head), entries: Object.fromEntries(state.journal.map(e => [String(e.id), stable(e)])) };
  }

  let db, ref, hooks, queue = Promise.resolve(), ready = false, timer;
  const readBase = () => { try { return JSON.parse(localStorage.getItem(BASE)) || { entries: {} }; } catch (err) { return { entries: {} }; } };
  const writeBase = b => { try { localStorage.setItem(BASE, JSON.stringify(b)); } catch (err) { /* navigation privée */ } };

  async function sync() {
    if (!ref) return;
    const headSnap = await ref.get();
    const list = await ref.collection('journal').get();
    if (!headSnap.exists && headSnap.metadata.fromCache) return; // pas de réponse sûre : on n'écrit rien
    const base = readBase(), mine = parts(hooks.get()), next = { entries: {} };
    const remoteHead = headSnap.exists ? headSnap.data().json : undefined;
    const head = merge(base.head, mine.head, remoteHead);
    next.head = head.value;

    const remote = {};
    list.docs.forEach(d => { remote[d.id] = d.data().json; }); // json null = séance supprimée
    const ids = new Set([...Object.keys(remote), ...Object.keys(mine.entries), ...Object.keys(base.entries)]);
    const journal = [], writes = [];
    ids.forEach(id => {
      const local = mine.entries[id] !== undefined ? mine.entries[id] : (base.entries[id] !== undefined ? null : undefined);
      const m = merge(base.entries[id], local, remote[id]);
      if (m.value !== undefined) next.entries[id] = m.value;
      if (m.value) journal.push(JSON.parse(m.value));
      if (m.push) writes.push(() => ref.collection('journal').doc(id).set({ json: m.value }));
    });
    if (head.push) writes.push(() => ref.set({ json: head.value }));

    const merged = Object.assign(JSON.parse(head.value), { journal });
    const changed = head.value !== mine.head || journal.length !== hooks.get().journal.length || journal.some(e => mine.entries[e.id] !== stable(e));
    if (changed) hooks.apply(merged);
    for (const write of writes) await write();
    writeBase(next);
    ready = true;
  }

  const run = () => { queue = queue.then(sync).catch(() => hooks.fail()); return queue; };

  const api = {
    hosted, merge,
    async start(h) {
      if (!hosted) return;
      hooks = h;
      try {
        const [database, user] = await Promise.all([root.claude.use('db'), root.claude.use('user')]);
        const id = user && await user.id();
        if (!database || !id) return h.fail();
        db = database;
        ref = db.doc('data/users/' + id + '/state');
        run();
        document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
      } catch (err) { h.fail(); }
    },
    /* Après chaque sauvegarde locale, on envoie (en regroupant les changements rapprochés). */
    push() { if (ready) { clearTimeout(timer); timer = setTimeout(run, 800); } },
    async download(name, data) {
      const downloads = await root.claude.use('downloads');
      if (!downloads) throw new Error('unavailable');
      await downloads.save({ filename: name, data });
    }
  };

  root.TrailCloud = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
