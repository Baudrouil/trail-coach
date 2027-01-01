/* Lecture d'une activité GPX : tout reste sur l'appareil. */
(function (root) {
  'use strict';
  const rad = d => d * Math.PI / 180;
  function meters(a, b) {
    const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(h));
  }
  /* points : [{lat, lon, ele, time (ms), hr}] */
  function summarize(points) {
    const pts = points.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon));
    if (pts.length < 2) throw new Error('Trace vide');
    let dist = 0, up = 0, moving = 0, ref = null;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (Number.isFinite(p.ele)) {
        /* Seuil de 3 m pour ignorer le bruit d'altitude. */
        if (ref === null) ref = p.ele;
        else if (p.ele - ref >= 3) { up += p.ele - ref; ref = p.ele; }
        else if (ref - p.ele >= 3) ref = p.ele;
      }
      if (!i) continue;
      const d = meters([pts[i - 1].lat, pts[i - 1].lon], [p.lat, p.lon]);
      dist += d;
      const dt = (p.time - pts[i - 1].time) / 1000;
      if (dt > 0 && dt <= 60 && d / dt > 0.5) moving += dt;
    }
    const hr = pts.map(p => p.hr).filter(v => v > 30);
    const step = Math.max(1, Math.ceil(pts.length / 300));
    const track = pts.filter((p, i) => i % step === 0 || i === pts.length - 1).map(p => [Number(p.lat.toFixed(5)), Number(p.lon.toFixed(5))]);
    return {
      start: Number.isFinite(pts[0].time) ? pts[0].time : null,
      km: Math.round(dist / 10) / 100, dplus: Math.round(up), min: Math.round(moving / 60),
      hrAvg: hr.length ? Math.round(hr.reduce((a, b) => a + b, 0) / hr.length) : '',
      hrMax: hr.length ? Math.max(...hr) : '', track
    };
  }
  function parse(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const child = (el, name) => el.getElementsByTagNameNS('*', name)[0];
    const name = doc.getElementsByTagNameNS('*', 'name')[0];
    const points = [...doc.getElementsByTagNameNS('*', 'trkpt')].map(el => ({
      lat: parseFloat(el.getAttribute('lat')), lon: parseFloat(el.getAttribute('lon')),
      ele: parseFloat(child(el, 'ele')?.textContent), time: Date.parse(child(el, 'time')?.textContent), hr: parseFloat(child(el, 'hr')?.textContent)
    }));
    return Object.assign(summarize(points), { name: name ? name.textContent.trim().slice(0, 80) : '' });
  }
  const api = { parse, summarize, meters };
  if (typeof module !== 'undefined') module.exports = api; else root.TrailGpx = api;
})(this);
