/* Envoi sans câble : Intervals.icu (gratuit) reçoit la séance et la pousse vers Garmin Connect.
   La clé API reste sur cet appareil et n'est envoyée qu'à intervals.icu. */
(function (root) {
  'use strict';
  const X = root.TrailExport || require('./export.js');
  const STORE = 'trail-coach-icu';
  const key = () => { try { return root.localStorage.getItem(STORE) || ''; } catch (err) { return ''; } };
  const setKey = value => { try { value ? root.localStorage.setItem(STORE, value.trim()) : root.localStorage.removeItem(STORE); } catch (err) { /* navigation privée */ } };
  const base64 = bytes => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };

  /* date : « AAAA-MM-JJ ». Renvoie le nombre de séances acceptées. */
  async function send(items, profile, apiKey) {
    const events = items.map(({ session, date }) => ({
      category: 'WORKOUT', type: 'Run', name: session.name, start_date_local: date + 'T00:00:00', external_id: 'trail-coach-' + session.id,
      filename: X.fileName(session, date), file_contents_base64: base64(X.buildFit(session, profile))
    }));
    let res;
    try {
      res = await root.fetch('https://intervals.icu/api/v1/athlete/0/events/bulk?upsert=true', {
        method: 'POST', headers: { Authorization: 'Basic ' + btoa('API_KEY:' + (apiKey || key())), 'Content-Type': 'application/json' }, body: JSON.stringify(events)
      });
    } catch (err) { throw new Error('Pas de connexion internet.'); }
    if (res.status === 401 || res.status === 403) throw new Error('Clé refusée par Intervals.icu : recopie-la depuis Settings.');
    if (!res.ok) throw new Error('Intervals.icu a refusé l\'envoi (' + res.status + ').');
    return events.length;
  }

  const api = { key, setKey, send };
  root.TrailGarmin = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
