// Obecná simulace Supabase pro web, seznamku, administraci i Vstup (přihlášený správce s Queero+).
(() => {
  const now = Date.now(), H = 3600e3, D = 24 * H;
  const iso = (t) => new Date(t).toISOString();
  const ME = '00000000-0000-4000-8000-0000000000ff';
  const plan = localStorage.getItem('mock-plan') || 'plus';
  const roles = (localStorage.getItem('mock-roles') ?? 'admin,door').split(',').filter(Boolean);
  const loggedOut = localStorage.getItem('mock-logged-out') === '1';
  let session = loggedOut ? null : { user: { id: ME, email: 'jakub@queero.test' }, access_token: 'x' };
  const listeners = [];
  const names = ['Tomáš', 'Ondra', 'Lukáš', 'Matěj', 'Vojta', 'David', 'Filip', 'Kuba', 'Martin', 'Adam', 'Petr', 'Honza'];
  const person = (n, i) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, user_id: `p${i}`, display_name: n, age: 22 + i * 2, birthdate: '1995-05-05', bio: 'Rád chodím do Heavenu.', distance_m: 300 + i * 450, distance_km: (300 + i * 450) / 1000, last_active: iso(now - i * 25 * 60e3), online: i < 4, verified: i % 3 === 0, photos: [], looking_for: ['date'], tags: ['hudba'], tribes: [], position: 'versatile' });
  const people = names.map(person);
  const me = { id: ME, display_name: 'Jakub', birthdate: '1993-03-03', bio: 'Tester', photos: [], looking_for: ['date'], tags: [], tribes: [], position: 'versatile', verified: true, show_distance: true, show_in_grid: true, incognito: false, onboarded: true, created_at: iso(now - 90 * D) };
  if (localStorage.getItem('mock-consent') === 'missing') me.sensitive_consent_at = null; else me.sensitive_consent_at = iso(now - D);
  const noMe = localStorage.getItem('mock-me') === 'none';
  const account = { user_id: ME, email: 'jakub@queero.test', display_name: 'Jakub', member_no: 1, plan, plan_until: null, roles, is_admin: roles.includes('admin'), points: 120 };
  const events = [
    { id: 'e1', venue: 'pitch', title: 'Speed Dating 25–35', description: '8 minut, 10 rande.', category: 'Speed dating', starts_at: iso(now + 2 * D), price_czk: 190, my_price: 152, capacity: 30, taken: 12, members_only: false, priority_until: null, published: true, bookable: true },
    { id: 'e2', venue: 'heaven', title: 'Queero Night', description: 'Hlavní noc.', category: 'Party', starts_at: iso(now + 4 * D), price_czk: 250, my_price: 200, capacity: 200, taken: 80, members_only: false, priority_until: null, published: true, bookable: true },
  ];
  const rpcs = {
    queero_access_closed: () => false,
    my_account: () => [account],
    queero_sensitive_consent: () => me.sensitive_consent_at,
    my_card: () => ({ code: 'QUEERO-M:0123456789ABCDEF0123', member_no: 42, plan: 'plus', name: 'Test' }),
    event_list: () => events, my_tickets: () => [{ id: 't1', event_id: 'e1', venue: 'pitch', title: 'Speed Dating; 25–35', starts_at: iso(now + 2 * D), qty: 1, total_czk: 152, status: 'reserved', code: 'AB3D-EF4H' }],
    nearby: () => people, profile_cards: (a) => people.filter((p) => !a?.p_ids || a.p_ids.includes(p.id)),
    conversations: () => people.slice(0, 4).map((p, i) => ({ other: p.id, display_name: p.display_name, photos: [], online: p.online, is_match: i < 3,
      last_body: ['Ahoj, jdeš dneska do Heavenu?', 'To zní dobře 🙂', 'Kde přesně?', 'Díky za fajn večer'][i], last_kind: 'text', last_at: iso(now - (i * 47 + 3) * 60e3),
      last_from_me: i % 2 === 1, last_read: i !== 0, unread: i === 0 ? 2 : 0, last_has_image: false })),
    interest: () => ({ likes: people.slice(4, 7).map((p) => ({ id: p.id, at: iso(now - 2 * H) })), views: people.slice(2, 6).map((p) => ({ id: p.id, at: iso(now - 5 * H) })), favorites: people.slice(0, 2).map((p) => ({ id: p.id, at: iso(now - D) })) }),
    heartbeat: () => null, nexo_social_state: () => ({}), nexo_profile_moods: () => [], nexo_chat_features: () => true, nexo_photo_modes_ready: () => true,
    nexo_community_feed: () => [], nexo_blocked_accounts: () => [],
  };
  const msgs = (other) => Array.from({ length: 8 }, (_, i) => ({ id: 'm' + i, sender: i % 2 ? ME : other, recipient: i % 2 ? other : ME, body: ['Ahoj!', 'Čau, jak se máš?', 'Fajn, jdeš dneska do Heavenu?', 'Možná kolem desáté', 'Super, tak se tam potkáme', 'Platí 🙂', 'Budu u baru', 'Dám vědět'][i], kind: 'text', created_at: iso(now - (8 - i) * 6 * 60e3), read_at: iso(now), reactions: {} }));
  const tableRows = { profiles: people.map((p) => ({ ...p })), messages: msgs(people[0].id) };
  window.mockMessages = tableRows.messages;
  function from(table) {
    let single = false, eqId = null, inserted = null, limit = null, before = null;
    const q = new Proxy({}, {
      get(_, k) {
        if (k === 'then') return (res, rej) => {
          let data;
          if (inserted) {
            if (!navigator.onLine) return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' } }).then(res, rej);
            data = { id: 'new' + tableRows.messages.length, created_at: iso(Date.now()), reactions: {}, ...inserted };
            tableRows.messages.push(data);
            return Promise.resolve({ data, error: null }).then(res, rej);
          }
          if (table === 'profiles' && single) data = eqId === ME ? (noMe ? null : me) : (people.find((p) => p.id === eqId) || null);
          else if (table === 'site_content') data = [];
          else data = single ? null : (tableRows[table] || []);
          if (table === 'messages' && data && limit) data = data.filter((m) => !before || m.created_at <= before).sort((a, b) => a.created_at < b.created_at ? 1 : -1).slice(0, limit);
          return Promise.resolve({ data, error: null, count: Array.isArray(data) ? data.length : 0 }).then(res, rej);
        };
        if (k === 'single' || k === 'maybeSingle') return () => { single = true; return q; };
        if (k === 'limit') return (n) => { limit = n; return q; };
        if (k === 'lte') return (col, v) => { before = v; return q; };
        if (k === 'insert' && table === 'messages') return (row) => { inserted = row; return q; };
        if (k === 'eq') return (col, v) => { if (col === 'id' || col === 'user_id') eqId = v; return q; };
        return () => q;
      },
    });
    return q;
  }
  const channel = () => { const c = { on: () => c, subscribe: (cb) => { cb && cb('SUBSCRIBED'); return c; }, send: async () => ({}), track: async () => ({}), unsubscribe: async () => ({}), presenceState: () => ({}) }; return c; };
  window.supabase = { createClient: () => ({
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      getUser: async () => ({ data: { user: session?.user || null }, error: null }),
      onAuthStateChange: (f) => { listeners.push(f); return { data: { subscription: { unsubscribe() {} } } }; },
      signInWithPassword: async () => { session = { user: { id: ME, email: 'jakub@queero.test' } }; localStorage.removeItem('mock-logged-out'); listeners.forEach((f) => f('SIGNED_IN', session)); return { data: { session }, error: null }; },
      signOut: async () => { session = null; localStorage.setItem('mock-logged-out', '1'); listeners.forEach((f) => f('SIGNED_OUT', null)); return {}; },
      updateUser: async () => ({ error: null }),
      signUp: async (p) => { window.mockSignup = p; return { data: { user: { id: 'x' }, session: null }, error: null }; },
      resend: async (p) => { window.mockResend = p; return { error: null }; },
      verifyOtp: async (p) => {
        window.mockOtp = p;
        if (p.token_hash === 'stary') return { data: {}, error: { message: 'Email link is invalid or has expired' } };
        session = { user: { id: ME, email: 'jakub@queero.test' } }; return { data: { session }, error: null };
      },
    },
    rpc: async (n, a) => ({ data: n in rpcs ? JSON.parse(JSON.stringify(rpcs[n](a))) : [], error: null }),
    from, channel, removeChannel: async () => ({}), removeAllChannels: async () => ({}),
    storage: { from: () => ({ upload: async () => ({ data: {}, error: null }), remove: async () => ({}), getPublicUrl: () => ({ data: { publicUrl: '' } }), createSignedUrl: async () => ({ data: null }), createSignedUrls: async () => ({ data: [] }) }) },
  }) };
})();
