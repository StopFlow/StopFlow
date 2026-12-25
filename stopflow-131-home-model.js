/* Projection éphémère. On réutilise le calendrier et les placements du service. */
(function (root) {
  'use strict';
  const M = typeof module === 'object' && module.exports
    ? require('./stopflow-093-service-model.js') : root.stopflowServiceModel;

  function histogram(rows) {
    if (!rows.length) return [];
    const minutes = rows.map(b => Number(b.time.slice(0, 2)) * 60 + Number(b.time.slice(3)));
    const lo = Math.min(...minutes), hi = Math.max(...minutes);
    // Keep every cover, including early bookings. Adapt the interval to the screen.
    const step = [15, 30, 60, 120, 180, 240].find(s => Math.floor(hi/s) - Math.floor(lo/s) < 6);
    const start = Math.floor(lo/step) * step;
    const bars = Array.from({length: 1 + Math.floor((hi - start)/step)}, (_, i) => {
      const t = start + i * step;
      return {time: Math.floor(t/60) + ' h' + (t%60 ? ' ' + String(t%60).padStart(2, '0') : ''), count: 0, step};
    });
    rows.forEach((b, i) => { bars[Math.floor((minutes[i]-start)/step)].count += b.covers; });
    return bars;
  }

  // Never publish the free text of a customer file on a shared home screen.
  function requestHint(note) {
    if (!note || !String(note).trim()) return '';
    const s = String(note).toLowerCase();
    if (/allerg|intolér|intoler/.test(s)) return 'Allergie à vérifier';
    if (/chaise (haute|bébé|bebe)/.test(s)) return 'Chaise haute';
    if (/anniversaire/.test(s)) return 'Anniversaire';
    if (/fauteuil roulant|mobilité réduite|\bpmr\b/.test(s)) return 'Accessibilité';
    if (/fen[eê]tre/.test(s)) return 'Fenêtre';
    return 'Voir la note';
  }

  function project(day, bookings, plan, state) {
    if (!Array.isArray(bookings) || !Array.isArray(plan?.tables) || !Array.isArray(plan?.rooms) ||
        !Array.isArray(plan?.layouts) || !Array.isArray(state?.closures) || !Array.isArray(state.hidden_plans))
      throw Error('SERVICE_INCOMPLETE');
    const tables = new Map(plan.tables.map(t => [t.id, t]));
    const active = M.zones(plan).filter(z => z.layout && !state.hidden_plans.includes(z.room.id));
    const places = new Map();
    for (const zone of active) {
      const onPlan = new Set(zone.elements.filter(e => e.kind === 'table').map(e => e.table_id));
      for (const t of zone.tables) if (onPlan.has(t.id)) places.set(t.id, Number(t.capacity));
    }
    const total = [...places.values()].reduce((acc, n) => Number.isInteger(n) && n > 0 ? acc + n : NaN, 0);
    const services = {};
    for (const period of ['midi', 'soir']) {
      const closed = M.serviceClosed(state.closures, day, period);
      const occupied = new Set();
      const rows = bookings.filter(b => M.inService(b, period) && M.local(b.starts_at).slice(0,10) === day)
        .sort(M.byArrival).map(b => {
          const ids = M.ids(b);
          if (M.occupies(b)) for (const id of ids) occupied.add(id);
          const covers = Number(b.covers);
          if (!Number.isInteger(covers) || covers < 1) throw Error('INVALID_COVERS');
          const labels = ids.map(id => tables.get(id)?.label || '?');
          return {id:b.id, time:M.local(b.starts_at).slice(11,16), covers, labels,
            hint:requestHint(b.note), waiting:!['arrived','departed'].includes(b.presence_state),
            unplaced:!ids.length && M.occupies(b)};
        });
      const free = [...places].reduce((n,[id, seats]) => occupied.has(id) ? n : n + seats, 0);
      const arrivals = rows.filter(b => b.waiting);
      const pending = rows.filter(b => b.unplaced);
      services[period] = {
        closed, bookings:rows.length, covers:rows.reduce((n,b) => n + b.covers,0),
        seats:total > 0 && !closed ? {total, free, percent:Math.round(100*(total-free)/total)} : null,
        pending:pending.length, firstPending:pending[0]?.id, arrivals:arrivals.slice(0,5),
        expected:arrivals.length, bars:histogram(rows)
      };
    }
    return services;
  }

  function temperatures(day, data) {
    if (data?.can_read === false || !Array.isArray(data?.equipment) || !Array.isArray(data?.readings)) return null;
    const active = data.equipment.filter(item => item.active !== false);
    if (!active.length) return null;
    const measured = new Set(data.readings.filter(r => r.recorded_at && M.local(r.recorded_at).slice(0,10) === day)
      .map(r => r.equipment_id));
    const missing = active.filter(item => !measured.has(item.id)).length;
    // The existing RPC is capped. Don't infer omissions from a truncated day.
    if (missing && data.readings.length >= 160 && data.readings.every(r => M.local(r.recorded_at).startsWith(day))) return null;
    return missing;
  }
  const api = Object.freeze({project, temperatures, histogram});
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.stopflowHomeModel = api;
})(globalThis);
