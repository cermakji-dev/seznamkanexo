// Simulace Supabase pro administraci Queero: všechna RPC, která admin.js volá, s realistickými daty.
(() => {
  const now = Date.now(), H = 3600e3, D = 24 * H;
  const iso = (t) => new Date(t).toISOString();
  const ok = (data) => ({ data: JSON.parse(JSON.stringify(data ?? null)), error: null });
  const listeners = [];
  const roles = (localStorage.getItem('mock-roles') || 'admin').split(',').filter(Boolean);
  const loggedOut = localStorage.getItem('mock-logged-out') === '1';
  let session = loggedOut ? null : { user: { id: 'u-admin', email: 'jakub@queero.test' } };
  const names = ['Tomáš', 'Ondra', 'Lukáš', 'Matěj', 'Vojta', 'David', 'Filip', 'Kuba', 'Martin', 'Adam', 'Petr', 'Honza'];
  const members = names.map((n, i) => ({
    user_id: 'u' + i, email: n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') + '@seznam.cz', display_name: n,
    member_no: 100 + i, plan: i % 4 === 0 ? 'plus' : i % 5 === 1 ? 'adfree' : 'free', plan_until: i % 4 === 0 ? iso(now + 40 * D) : null,
    roles: i === 1 ? ['moderator'] : i === 2 ? ['door'] : [], last_active: iso(now - i * i * 40 * 60e3), tickets: i % 3, reports: i === 5 ? 2 : 0,
    is_demo: i === 9, is_test: i === 10, created_at: iso(now - i * 9 * D),
  }));
  members.unshift({ user_id: 'u-admin', email: 'jakub@queero.test', display_name: 'Jakub', member_no: 1, plan: 'plus', plan_until: null, roles, last_active: iso(now), tickets: 2, reports: 0, created_at: iso(now - 90 * D) });
  const ev = (id, venue, title, cat, d, price, cap, sold, extra = {}) => ({ id, venue, title, category: cat, description: '', starts_at: iso(now + d * D + 20 * H % D), ends_at: null, price_czk: price, capacity: cap, members_only: false, priority_until: null, published: true, reserved: Math.round(sold * .3), paid: Math.round(sold * .5), checked_in: sold - Math.round(sold * .3) - Math.round(sold * .5), ...extra });
  const events = [
    ev('e1', 'pitch', 'Speed Dating 25–35', 'Speed dating', 2, 190, 30, 24),
    ev('e2', 'heaven', 'Queero Night', 'Party', 4, 250, 200, 131),
    ev('e3', 'friends', 'Karaoke night w/ Terka', 'Komunita', 5, 0, null, 12),
    ev('e4', 'heaven', 'Black Room', 'Party', 9, 300, 120, 40, { members_only: true }),
    ev('e5', 'nexo', 'Queero Gala', 'Speciální večer', 21, 590, 250, 88, { priority_until: iso(now + 7 * D) }),
    ev('e6', 'pitch', 'Afterparty – MYPROM', 'Party', 12, 0, null, 0, { published: false }),
  ];
  const profiles = members.filter((m) => m.user_id !== 'u-admin').map((m, i) => ({
    id: m.user_id, display_name: m.display_name, age: 22 + i * 2, email: m.email, verified: i % 3 === 0, hidden: i === 7, is_demo: m.is_demo, is_test: m.is_test,
    open_reports: i === 4 ? 2 : 0, last_active: m.last_active, created_at: m.created_at, bio: i % 2 ? 'Rád chodím na koncerty a do Heavenu. Hledám někoho na kafe i na víc.' : '',
    looking_for: ['date', 'friends'].slice(0, 1 + (i % 2)), tags: i % 2 ? ['hudba', 'běhání'] : ['kino'], photos: [],
  }));
  const reports = [
    { id: 1, created_at: iso(now - 3 * H), reason: 'spam', details: 'Posílá odkazy na Telegram skupinu.', reported: 'u5', reported_name: 'Filip', reported_email: 'filip@seznam.cz', reported_hidden: false, reported_reports: 2, reporter_name: 'Ondra', resolved_at: null },
    { id: 2, created_at: iso(now - 26 * H), reason: 'underage', details: 'V bio píše, že mu je 17.', reported: 'u8', reported_name: 'Adam', reported_email: 'adam@seznam.cz', reported_hidden: false, reported_reports: 1, reporter_name: 'Kuba', resolved_at: null },
    { id: 3, created_at: iso(now - 4 * D), reason: 'harassment', details: '', reported: 'u6', reported_name: 'Kuba', reported_email: 'kuba@seznam.cz', reported_hidden: true, reported_reports: 1, reporter_name: 'Tomáš', resolved_at: iso(now - 3 * D), resolution: 'Skryt, varování e-mailem' },
  ];
  const tickets = (event) => Array.from({ length: 7 }, (_, i) => ({ id: 't' + i, name: names[i], email: members[i + 1].email, member_no: 100 + i, plan: i % 3 ? 'free' : 'plus', qty: 1 + (i % 2), total_czk: 190 * (1 + (i % 2)), code: 'Q' + (4821 + i * 137), status: ['reserved', 'paid', 'checked_in', 'paid', 'cancelled', 'reserved', 'checked_in'][i] }));
  const audit = [
    { at: iso(now - 20 * 60e3), actor_email: 'jakub@queero.test', summary: 'Upravena akce „Queero Night“', details: { price_czk: [220, 250] } },
    { at: iso(now - 3 * H), actor_email: 'ondra@seznam.cz', summary: 'Skryt profil Kuba (nahlášení #3)', details: {} },
    { at: iso(now - 26 * H), actor_email: 'jakub@queero.test', summary: 'Tomáš: tarif Free → Queero+', details: { plan: ['free', 'plus'] } },
    { at: iso(now - 3 * D), actor_email: null, summary: 'Import programu: The Pitch, 12 akcí', details: {} },
  ];
  const content = [{ key: 'home', value: { claim: 'Lidé, místa a noci v Praze' }, updated_at: iso(now - 2 * D) }];
  const rpcs = {
    my_account: () => [{ user_id: 'u-admin', email: 'jakub@queero.test', display_name: 'Jakub', member_no: 1, plan: 'plus', roles, is_admin: roles.includes('admin') }],
    admin_stats: () => ({
      users_total: 1284, users_new_7d: 46, online_now: 37, active_24h: 412, active_7d: 903, profiles_verified: 318, profiles_hidden: 9, staff: 5,
      matches_7d: 611, matches_total: 14820, messages_24h: 3940, messages_7d: 22105, taps_7d: 1880, reports_open: 2,
      events_upcoming: 6, tickets_upcoming: 295, tickets_unpaid: 74, checked_in_30d: 1104, revenue_30d: 214600,
      plans: { plus: 88, adfree: 41, free: 1155 },
      signups_14d: Array.from({ length: 14 }, (_, i) => ({ day: iso(now - (13 - i) * D).slice(0, 10), n: [3, 5, 2, 7, 6, 4, 9, 12, 5, 3, 8, 6, 10, 7][i] })),
    }),
    queero_access_closed: () => true,
    queero_admin_set_access: (a) => a.p_closed,
    admin_import_status: () => [
      { source: 'pitch', ran_at: iso(now - 40 * 60e3), ok: true, upcoming: 12, created: 2, hidden: 0, message: '' },
      { source: 'heaven', ran_at: iso(now - 40 * 60e3), ok: true, upcoming: 8, created: 0, hidden: 1, message: '' },
      { source: 'friends', ran_at: iso(now - 40 * 60e3), ok: true, upcoming: 4, created: 4, hidden: 0, message: '' },
    ],
    admin_events: () => events,
    admin_event_tickets: (a) => tickets(a.p_event),
    admin_set_ticket: () => null,
    admin_members: (a) => members.filter((m) => !a.p_search || JSON.stringify(m).toLowerCase().includes(a.p_search.toLowerCase())),
    admin_set_member: () => null,
    admin_member_number: (a) => ({ old: 100, new: a.p_number, occupant: null }),
    admin_profiles: (a) => profiles.filter((p) => a.p_filter === 'all' || (a.p_filter === 'verified' && p.verified) || (a.p_filter === 'unverified' && !p.verified) || (a.p_filter === 'hidden' && p.hidden) || (a.p_filter === 'reported' && p.open_reports) || (a.p_filter === 'demo' && p.is_demo)),
    admin_reports: (a) => reports.filter((r) => !a.p_open_only || !r.resolved_at),
    admin_listed_members: () => [], admin_set_listed: () => null, door_member: () => ({ result: 'member', name: 'Skippy', member_no: 42, plan: 'plus', tickets: [{ code: 'AB3D-7KQX', qty: 1, status: 'reserved', title: 'Black Room', starts_at: new Date().toISOString() }] }), admin_resolve_report: () => null, admin_hide_profile: () => null, admin_delete_user: () => null, admin_set_verified: () => null, admin_remove_photo: () => null,
    admin_set_content: () => null,
    admin_audit: () => audit, event_list: () => [], my_tickets: () => [], door_events: () => [], door_tickets: () => [],
    tester_list: () => [
      { kind: 'demo', user_id: 'u9', display_name: 'Adam (ukázka)', email: null, age: 29, created_at: iso(now - 5 * D) },
      { kind: 'test', user_id: 'u10', display_name: 'QA jedna', email: 'qa1@queero.test', age: 28, created_at: iso(now - 2 * D) },
    ],
    tester_set_my_plan: () => null, tester_reset_me: () => ({ swipes: 3, matches: 1, messages: 9, tickets: 0 }), tester_delete: () => null,
    tester_create_account: () => null, tester_create_demo: () => null,
  };
  const from = (table) => {
    const q = { select: () => q, insert: () => q, update: () => q, delete: () => q, eq: () => q,
      then: (res) => Promise.resolve(table === 'site_content' ? ok(content) : ok(null)).then(res) };
    return q;
  };
  window.supabase = { createClient: () => ({
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: (f) => { listeners.push(f); return { data: { subscription: { unsubscribe() {} } } }; },
      signInWithPassword: async () => { session = { user: { id: 'u-admin', email: 'jakub@queero.test' } }; localStorage.removeItem('mock-logged-out'); listeners.forEach((f) => f('SIGNED_IN', session)); return { data: { session }, error: null }; },
      signOut: async () => { session = null; localStorage.setItem('mock-logged-out', '1'); listeners.forEach((f) => f('SIGNED_OUT', null)); return {}; },
    },
    rpc: async (n, a = {}) => (rpcs[n] ? ok(rpcs[n](a)) : { data: null, error: { message: 'mock: ' + n } }),
    from,
    storage: { from: () => ({ remove: async () => ({}), createSignedUrl: async () => ({ data: null }), createSignedUrls: async () => ({ data: [] }) }) },
  }) };
})();
