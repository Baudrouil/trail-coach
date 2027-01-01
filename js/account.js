/* Vrais comptes : connexion par e-mail et synchro via Supabase (API REST, sans bibliothèque). */
(function (root) {
  'use strict';
  const SESSION = 'trail-coach-session', LINK = 'trail-coach-link';
  const cfg = () => root.TRAIL_CLOUD || {};
  const online = () => !!(cfg().url && cfg().key);
  const read = k => { try { return JSON.parse(root.localStorage.getItem(k)) || null; } catch (err) { return null; } };
  const write = (k, v) => { try { v ? root.localStorage.setItem(k, JSON.stringify(v)) : root.localStorage.removeItem(k); } catch (err) { /* navigation privée */ } };
  const session = () => read(SESSION);

  const MESSAGES = {
    invalid_credentials: 'E-mail ou mot de passe incorrect.',
    email_not_confirmed: 'Confirme d\'abord ton adresse : ouvre l\'e-mail reçu.',
    user_already_exists: 'Un compte existe déjà avec cette adresse : connecte-toi.',
    weak_password: 'Mot de passe trop faible : allonge-le.',
    over_email_send_rate_limit: 'Trop d\'e-mails envoyés : réessaie dans une heure.',
    email_address_invalid: 'Adresse e-mail refusée.'
  };
  async function call(path, { method = 'GET', body, token, prefer } = {}) {
    const headers = { apikey: cfg().key, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    if (prefer) headers.Prefer = prefer;
    let res;
    try { res = await root.fetch(cfg().url.replace(/\/$/, '') + path, { method, headers, body: body && JSON.stringify(body) }); }
    catch (err) { throw Object.assign(new Error('Pas de connexion internet.'), { offline: true }); }
    const json = await res.json().catch(() => null);
    if (!res.ok) throw Object.assign(new Error(MESSAGES[json && json.error_code] || 'Le service de comptes a répondu une erreur (' + res.status + ').'), { status: res.status });
    return json;
  }

  function keep(j) {
    const s = { access: j.access_token, refresh: j.refresh_token, expires: Date.now() + (j.expires_in || 3600) * 1000, id: j.user.id, email: j.user.email };
    write(SESSION, s);
    return s;
  }
  async function token() {
    const s = session();
    if (!s) throw new Error('Non connecté.');
    if (s.expires > Date.now() + 60000) return s.access;
    try { return keep(await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh } })).access; }
    catch (err) { if (err.status === 400 || err.status === 401) { write(SESSION, null); if (hooks && hooks.expired) hooks.expired(); } throw err; }
  }
  const back = () => root.location ? root.location.origin + root.location.pathname : '';
  async function signUp(email, password) {
    const j = await call('/auth/v1/signup?redirect_to=' + encodeURIComponent(back()), { method: 'POST', body: { email, password } });
    if (j.access_token) { keep(j); return 'in'; }
    return 'confirm';
  }
  const signIn = async (email, password) => keep(await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } }));
  const recover = email => call('/auth/v1/recover?redirect_to=' + encodeURIComponent(back()), { method: 'POST', body: { email } });
  const resend = email => call('/auth/v1/resend?redirect_to=' + encodeURIComponent(back()), { method: 'POST', body: { type: 'signup', email } });
  const newPassword = async password => call('/auth/v1/user', { method: 'PUT', token: await token(), body: { password } });
  async function signOut() {
    await sync().catch(() => {});
    const s = session();
    write(SESSION, null);
    if (s) await call('/auth/v1/logout?scope=local', { method: 'POST', token: s.access }).catch(() => {});
  }
  /* Retour depuis un lien reçu par e-mail : « recovery » (mot de passe oublié) ou « signup » (confirmation). */
  async function fromLink(hash) {
    const p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
    if (!p.get('access_token')) return null;
    const user = await call('/auth/v1/user', { token: p.get('access_token') });
    keep({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: Number(p.get('expires_in')), user });
    return p.get('type');
  }

  /* ---------- Synchro : une ligne par compte ---------- */
  let hooks, queue = Promise.resolve(), timer;
  const hasData = s => !!(s.journal.length || s.profile.configured || s.profile.firstName);
  async function run() {
    if (!hooks || !online() || !session()) return;
    const access = await token(), id = session().id;
    let link = read(LINK) || {};
    if (link.owner && link.owner !== id) { hooks.reset(); link = {}; } // autre personne sur le même appareil
    const row = (await call('/rest/v1/app_data?select=data,updated_at&user_id=eq.' + id, { token: access }))[0];
    let local = hooks.get();
    const changed = link.owner ? JSON.stringify(local) !== link.last : hasData(local);
    let push = !row || (changed && link.seen === row.updated_at);
    if (row && link.seen !== row.updated_at) {
      // Modifié ailleurs : la version en ligne gagne ; les séances saisies ici entre-temps sont ajoutées.
      let next = row.data;
      if (changed) {
        const known = new Set(next.journal.map(e => e.id));
        const added = local.journal.filter(e => !known.has(e.id));
        if (added.length) { next = Object.assign({}, next, { journal: next.journal.concat(added) }); push = true; }
      }
      hooks.apply(next);
      local = hooks.get();
    }
    let seen = row && row.updated_at;
    const sent = JSON.stringify(local);
    if (push) {
      const out = await call('/rest/v1/app_data?on_conflict=user_id', { method: 'POST', token: access, prefer: 'resolution=merge-duplicates,return=representation',
        body: { user_id: id, data: JSON.parse(sent), updated_at: new Date().toISOString() } });
      seen = out[0].updated_at;
    }
    write(LINK, { owner: id, seen, last: sent });
  }
  function sync() {
    const next = queue.then(run);
    queue = next.catch(() => {});
    return next;
  }
  const later = () => sync().catch(err => { if (!err.offline && hooks.fail) hooks.fail(); });
  function push() {
    if (!online() || !hooks) return;
    clearTimeout(timer);
    timer = setTimeout(later, 1500);
  }
  function start(h) {
    hooks = h;
    if (!online() || !root.addEventListener) return;
    root.addEventListener('online', later);
    root.addEventListener('visibilitychange', () => { if (!root.document.hidden) later(); });
    later();
  }

  const linked = () => !!read(LINK);
  const api = { online, linked, session, signUp, resend, signIn, signOut, recover, newPassword, fromLink, start, sync, push };
  root.TrailAccount = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
