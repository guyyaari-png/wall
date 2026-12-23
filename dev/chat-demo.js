// Try chat on this computer with made-up people: http://localhost:3001/?demo=chat#chat
// An in-memory stand-in for the parts of Supabase the site uses. Nothing is saved or sent,
// and it does NOT check the database permission rules. Never loaded on the public site.
(() => {
  const ago = min => new Date(Date.now() - min * 60000).toISOString();
  const P = (id, full_name, headline, profession, city) => ({ id, full_name, headline, profession, city, region: 'center', about: '', education: [], experience: [], military: [], skills: [], languages: [], projects: [], certifications: [], links: [], avatar_path: '', cv_path: '', visibility: 'members', open_to_work: true, updated_at: ago(5) });
  const db = {
    profiles: [P('m-me', 'Demo User', 'Trying Wall', 'software', 'Tel Aviv'), P('a-noa', 'נועה (דמו)', 'סטודנטית למדעי המחשב', 'software', 'חיפה'), P('b-dan', 'Dan (demo)', 'Junior QA', 'qa', 'Haifa'), P('z-maya', 'Maya (demo)', 'Data student', 'data', 'Jerusalem')],
    rooms: [['general', 'General'], ['software', 'Software Development'], ['qa', 'QA & Testing'], ['data', 'Data, AI & Research'], ['engineering', 'Engineering'], ['cyber', 'Cybersecurity']].map(([id, name], sort) => ({ id, name, sort })),
    conversations: [{ id: 'c1', user_a: 'a-noa', user_b: 'm-me', created_at: ago(3000), last_at: ago(30) }],
    messages: [], connections: [], blocks: [], reports: []
  };
  let seq = 0;
  const say = (where, sender_id, body, min) => db.messages.push({ id: ++seq, room_id: null, conversation_id: null, ...where, sender_id, body, created_at: ago(min) });
  for (let i = 1; i <= 70; i++) say({ room_id: 'general' }, i % 2 ? 'b-dan' : 'z-maya', `Demo message ${i}`, 4000 - i * 30);
  say({ room_id: 'general' }, 'a-noa', 'היי, מישהו התראיין לאלביט לאחרונה?', 50);
  say({ room_id: 'general' }, 'b-dan', 'Yes, last week. Ask me anything 🙂', 45);
  say({ conversation_id: 'c1' }, 'a-noa', 'היי! ראיתי שגם את/ה בתוכנה', 30);

  const subs = [];
  const emit = (table, event, row) => subs.filter(s => s.table === table && (s.event === '*' || s.event === event) && (!s.filter || String(row[s.filter[0]]) === s.filter[1])).forEach(s => setTimeout(() => s.fn({ new: row }), 30));
  const add = (table, row) => {
    const r = { created_at: new Date().toISOString(), ...row };
    if (table === 'messages') { r.id = ++seq; r.room_id ??= null; r.conversation_id ??= null; r.sender_id ??= 'm-me'; }
    if (table === 'conversations') { r.id = 'c' + (db.conversations.length + 1); r.last_at = r.created_at; }
    db[table].push(r);
    emit(table, 'INSERT', r);
    if (r.conversation_id) { const c = db.conversations.find(x => x.id === r.conversation_id); c.last_at = r.created_at; emit('conversations', 'UPDATE', c); }
    return r;
  };
  const from = table => {
    let op = 'select', payload, one = false, order = null, limit = Infinity;
    const tests = [];
    const q = {};
    const where = (fn) => (...a) => { tests.push(fn(...a)); return q; };
    Object.assign(q, {
      select: () => q, or: () => q,
      insert: r => { op = 'insert'; payload = r; return q; }, update: r => { op = 'update'; payload = r; return q; }, delete: () => { op = 'delete'; return q; },
      eq: where((k, v) => r => String(r[k]) === String(v)), neq: where((k, v) => r => r[k] !== v), in: where((k, v) => r => v.includes(r[k])),
      gt: where((k, v) => r => r[k] > v), lt: where((k, v) => r => r[k] < v),
      ilike: where((k, v) => r => String(r[k]).toLowerCase().includes(v.replace(/%/g, '').toLowerCase())),
      order: (k, o = {}) => { order = [k, o.ascending === false ? -1 : 1]; return q; }, limit: n => { limit = n; return q; },
      single: () => { one = true; return q; }, maybeSingle: () => { one = true; return q; },
      then: (ok, no) => Promise.resolve().then(() => {
        if (op === 'insert') return { data: { ...add(table, payload) }, error: null };
        let rows = db[table].filter(r => tests.every(f => f(r)));
        if (op === 'delete') { db[table] = db[table].filter(r => !rows.includes(r)); return { data: null, error: null }; }
        if (op === 'update') { rows.forEach(r => Object.assign(r, payload)); }
        if (order) rows = [...rows].sort((a, b) => (a[order[0]] > b[order[0]] ? 1 : -1) * order[1]);
        rows = rows.slice(0, limit).map(r => ({ ...r }));
        return { data: one ? rows[0] || null : rows, error: null };
      }).then(ok, no)
    });
    return q;
  };
  window.wallDemo = { say: (where, from_, body) => add('messages', { ...where, sender_id: from_, body }) };
  const session = { user: { id: 'm-me', email: 'demo@example.com', user_metadata: {} } };
  window.WALL_CONFIG = { ...(window.WALL_CONFIG || {}), supabaseUrl: 'demo', supabaseAnonKey: 'demo' };
  window.supabase = { createClient: () => ({
    from,
    auth: { getSession: async () => ({ data: { session } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
    storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: null }) }) },
    channel: name => { const mine = []; const ch = { name, mine, on: (_t, o, fn) => { const s = { table: o.table, event: o.event, filter: o.filter && o.filter.split('=eq.'), fn }; mine.push(s); subs.push(s); return ch; }, subscribe: cb => { if (cb) setTimeout(() => cb('SUBSCRIBED'), 20); return ch; } }; return ch; },
    removeChannel: ch => ch.mine.forEach(s => subs.splice(subs.indexOf(s), 1))
  }) };
})();
