/* Queero — administrace. Sekce se zobrazují podle rolí (správce, moderátor, tester);
   oprávnění navíc hlídá databáze, takže skrytí v UI není jediná ochrana. */
(() => {
  'use strict';
  const I = window.ICONS;
  const CFG = window.NEXO_CONFIG;
  const DEF = window.NEXO_CONTENT_DEFAULTS;
  const $ = (s, r = document) => r.querySelector(s);
  const app = $('#app');
  const sb = window.supabase && CFG ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  }) : null;

  const st = {
    ready: false, navOpen: false, session: null, account: null, tab: (location.hash || '').slice(1),
    support: null, stats: null, operations: null, events: null, past: false, members: null, q: '',
    profiles: null, pq: '', pfilter: 'all', reports: null, reportsAll: false,
    content: null, biz: null, ctab: 'home', testers: null, audit: null, aq: '', access: null,
  };
  const VENUES = { ...window.QueeroVenues.names, nexo: 'Queero' };
  const PLANS = { free: 'Free', adfree: 'Ad-Free', plus: 'Queero+' };
  const ROLES = { admin: 'Správce', moderator: 'Moderátor', tester: 'Tester', door: 'Vstup' };
  const ROLE_HINT = { admin: 'všechno', moderator: 'seznamka a nahlášení', tester: 'testování a vstup', door: 'jen kontrola vstupenek' };
  const TSTATUS = { reserved: 'Platba u vstupu', paid: 'Zaplaceno', checked_in: 'Odbaveno', cancelled: 'Zrušeno' };
  const REASONS = { fake: 'Falešný profil', spam: 'Spam', harassment: 'Obtěžování', underage: 'Možná nezletilý', inappropriate: 'Nevhodný obsah', other: 'Jiné' };
  const POSITIONS = { top: 'Aktivní', vers_top: 'Spíš aktivní', versatile: 'Univerzál', vers_bottom: 'Spíš pasivní', bottom: 'Pasivní', side: 'Side' };
  const LOOKING = { date: 'Rande', friends: 'Přátelé', tonight: 'Dnes večer', chat: 'Chat', relationship: 'Vztah', networking: 'Networking' };
  const TABS = [
    ['prehled', 'Přehled', 'home', ['admin', 'moderator', 'tester']],
    ['reklamy', 'Reklamy', 'sparkle', ['admin']],
    ['podniky', 'Podniky', 'pin', ['admin']],
    ['akce', 'Akce', 'calendar', ['admin']],
    ['clenove', 'Členové', 'users', ['admin']],
    ['seznamka', 'Seznamka', 'heart', ['admin', 'moderator']],
    ['nahlaseni', 'Nahlášení', 'shield', ['admin', 'moderator']],
    ['komunita','Komunita','users',['admin']],
    ['podpora', 'Podpora', 'chat', ['admin']],
    ['obsah', 'Obsah webu', 'sparkle', ['admin']],
    ['nastaveni', 'Přístup', 'lock', ['admin']],
    ['testovani', 'Testování', 'flame', ['admin', 'tester']],
    ['zaznam', 'Záznam změn', 'clock', ['admin']],
  ];

  /* ---------- Pomocné ---------- */
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kc = (n) => `${Math.round(n).toLocaleString('cs-CZ')} Kč`;
  const num = (n) => Number(n || 0).toLocaleString('cs-CZ');
  const dt = (iso) => new Date(iso);
  const day = (iso) => ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'][dt(iso).getDay()];
  const dmy = (iso) => `${dt(iso).getDate()}. ${dt(iso).getMonth() + 1}. ${dt(iso).getFullYear()}`;
  const hm = (iso) => dt(iso).toLocaleTimeString('cs-CZ', { timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit' });
  const when = (iso) => (iso ? `${day(iso)} ${dmy(iso)} ${hm(iso)}` : '');
  const ago = (iso) => {
    if (!iso) return 'nikdy';
    const s = (Date.now() - dt(iso)) / 1000;
    if (s < 300) return 'teď online';
    if (s < 3600) return `před ${Math.round(s / 60)} min`;
    if (s < 86400) return `před ${Math.round(s / 3600)} h`;
    return `před ${Math.round(s / 86400)} dny`;
  };
  const toLocalInput = (iso) => {
    if (!iso) return '';
    const d = dt(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);
  const roles = () => st.account?.roles || (st.account?.is_admin ? ['admin'] : []);
  const can = (...r) => roles().some((x) => r.includes(x));
  const errText = (e) => {
    const m = e?.message || String(e);
    if (/Invalid login/i.test(m)) return 'Špatný e-mail nebo heslo.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Nepodařilo se spojit se serverem.';
    if (/row-level security/i.test(m)) return 'Na tuhle změnu nemáš oprávnění.';
    if (/already registered/i.test(m)) return 'Tento e-mail už je registrovaný.';
    return m;
  };

  function toast(msg) {
    const t = $('#toast');
    t.innerHTML = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 3200);
  }
  function modal(html, cls = '') {
    const m = $('#modal');
    m.innerHTML = `<div class="modal-backdrop" data-a="close"></div><div class="modal ${cls}" role="dialog" aria-modal="true"><button class="modal-x" data-a="close" aria-label="Zavřít">${I('x')}</button>${html}</div>`;
    m.classList.add('open');
    document.body.style.overflow = 'hidden';
    renderTableLabels(m);
  }
  function closeModal() {
    $('#modal').classList.remove('open');
    $('#modal').innerHTML = '';
    document.body.style.overflow = '';
  }
  async function rpc(name, args) {
    const { data, error } = await sb.rpc(name, args);
    if (error) { toast(esc(errText(error))); throw error; }
    return data;
  }
  const confirmTwice = (el, label) => {
    if (el.dataset.confirm) return true;
    el.dataset.confirm = '1';
    el.textContent = label;
    return false;
  };

  /* ---------- Společné stavební prvky stránek ---------- */
  const loadingView = (t) => `<div class="a-loading" role="status"><span class="a-spinner"></span> ${t}</div>`;
  const pageHead = (title, note = '', actions = '') => `<header class="a-bar a-page-head"><div><h1 class="a-h">${title}</h1>${note ? `<p class="a-page-note">${note}</p>` : ''}</div>${actions ? `<div class="a-page-actions">${actions}</div>` : ''}</header>`;
  const emptyView = (ic, title, text = '', action = '') => `<div class="a-empty-state"><span class="a-panel-icon">${I(ic)}</span><h2>${title}</h2>${text ? `<p class="muted">${text}</p>` : ''}${action}</div>`;
  const segTabs = (items, cur, act, label) => `<div class="a-seg a-filter" role="group" aria-label="${label}">${items.map(([k, l, n]) => `<button type="button" class="${cur === k ? 'on' : ''}" data-a="${act}" data-k="${k}" aria-pressed="${cur === k}">${l}${n != null ? `<span class="a-seg-n">${num(n)}</span>` : ''}</button>`).join('')}</div>`;
  const searchForm = (id, value, ph, label, clearAct) => `<form id="${id}" class="a-search" role="search"><label class="a-search-field">${I('search')}<input name="q" value="${esc(value)}" placeholder="${ph}" aria-label="${label}" /></label><button class="btn btn-ghost">Hledat</button>${value ? `<button class="btn btn-ghost a-icon-btn" type="button" data-a="${clearAct}" aria-label="Zrušit hledání" title="Zrušit hledání">${I('x')}</button>` : ''}</form>`;
  const initial = (v) => esc(String(v || '?').trim().slice(0, 1).toUpperCase() || '?');
  const MONTHS = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
  const MON_SHORT = ['led', 'úno', 'bře', 'dub', 'kvě', 'čvn', 'čvc', 'srp', 'zář', 'říj', 'lis', 'pro'];
  const dayLabel = (iso) => {
    const d = dt(iso), t = new Date(); t.setHours(0, 0, 0, 0);
    const diff = Math.round((new Date(d).setHours(0, 0, 0, 0) - t) / 864e5);
    if (diff === 0) return 'Dnes';
    if (diff === -1) return 'Včera';
    return `${['Neděle', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota'][d.getDay()]} ${dmy(iso)}`;
  };

  const biz = window.QueeroAdminBusiness({ sb, st, esc, I, modal: (...a) => modal(...a), closeModal: () => closeModal(), toast: (t) => toast(t), reload: (...a) => reload(...a), load: (...a) => load(...a), draw: () => draw(), pageHead, loadingView, emptyView, segTabs });

  /* ---------- Workspace navigation ---------- */
  const NAV_GROUPS = [
    ['', ['prehled']],
    ['Komunita', ['clenove','seznamka','nahlaseni']],
    ['Byznys', ['reklamy','podniky']],
    ['Provoz', ['akce','obsah','nastaveni']],
    ['Nástroje', ['testovani','zaznam']],
  ];
  const sectionData = {podpora:'support',prehled:'stats',akce:'events',reklamy:'biz',podniky:'biz',clenove:'members',seznamka:'profiles',nahlaseni:'reports',obsah:'content',testovani:'testers',zaznam:'audit',nastaveni:'access'};
  const errors = {};
  function renderTableLabels(root) {
    for(const table of root.querySelectorAll('.a-table')) {
      const labels=[...table.querySelectorAll('thead th')].map(th=>th.textContent.trim());
      for(const row of table.querySelectorAll('tbody tr')) [...row.cells].forEach((cell,i)=>{
        if(labels[i])cell.dataset.label=labels[i];
      });
    }
  }
  function navOpen(open) {
    st.navOpen=!!open;
    $('#aLayout').classList.toggle('nav-open',st.navOpen);
    $('#aMenu').setAttribute('aria-expanded',String(st.navOpen));
    const scrim=$('.a-scrim'); if(scrim)scrim.hidden=!st.navOpen;
    const more=$('#aBottom [data-a=nav-toggle]'); if(more){more.setAttribute('aria-expanded',String(st.navOpen));more.classList.toggle('on',st.navOpen||more.dataset.current==='1');}
  }
  // Spodní lišta na mobilu: hlavní sekce po ruce, zbytek pod „Více“ (otevře celé menu jako panel).
  function bottomBar(allowed, workspace) {
    const bar=$('#aBottom'); if(!bar)return;
    bar.hidden=!workspace; document.body.classList.toggle('has-a-bottom',workspace);
    if(!workspace){bar.innerHTML='';return;}
    const primary=['prehled','nahlaseni','clenove','akce','seznamka','testovani'].map(k=>allowed.find(t=>t[0]===k)).filter(Boolean);
    const shown=allowed.length<=5?allowed:primary.slice(0,4);
    const more=allowed.length>shown.length, current=more&&!shown.some(t=>t[0]===st.tab);
    const count=Number(st.stats?.reports_open)||0;
    bar.innerHTML=shown.map(([k,l,ic])=>`<a href="#${k}" class="${st.tab===k?'on':''}" ${st.tab===k?'aria-current="page"':''}>${I(ic)}<span>${l}</span>${k==='nahlaseni'&&count?`<b class="a-bottom-n">${num(count)}</b>`:''}</a>`).join('')
      +(more?`<button type="button" class="${current||st.navOpen?'on':''}" data-a="nav-toggle" data-current="${current?1:0}" aria-controls="aSidebar" aria-expanded="${st.navOpen}">${I('more')}<span>${current?esc(allowed.find(t=>t[0]===st.tab)?.[1]||'Více'):'Více'}</span></button>`:'');
  }
  function draw() {
    const tabs = $('#tabs'), layout=$('#aLayout'), sidebar=$('#aSidebar'), menu=$('#aMenu');
    const allowed = TABS.filter(t=>can(...t[3]));
    const workspace = !!st.session && !!st.account && allowed.length>0;
    layout.classList.toggle('has-sidebar',workspace);
    document.body.classList.toggle('admin-active',workspace);
    sidebar.hidden=menu.hidden=!workspace;
    if(!workspace){tabs.innerHTML='';$('#aSidebarUser').innerHTML='';navOpen(false);}
    bottomBar(allowed, workspace && !!sb && st.ready);
    if (!sb) { app.innerHTML = `<div class="a-empty"><h1 class="a-h">Administrace není dostupná</h1><p class="muted">Nepodařilo se načíst připojení k databázi.</p></div>`; return; }
    if (!st.ready || (st.session&&!st.account)) { app.innerHTML = '<div class="a-loading" role="status"><span class="a-spinner"></span> Načítám administraci…</div>'; return; }
    if (!st.session) { app.innerHTML=loginView(); return; }
    if (!allowed.length && can('door')) {
      app.innerHTML = `<div class="a-empty"><h1 class="a-h">Kontrola vstupenek</h1>
        <p class="muted">Tvůj účet má přístup k odbavení vstupenek.</p>
        <div class="btn-row"><a class="btn btn-grad" href="../vstup/">${I('qr')} Otevřít Vstup</a><button class="btn btn-ghost" data-a="logout">Odhlásit</button></div></div>`;
      return;
    }
    if (!allowed.length) {
      app.innerHTML = `<div class="a-empty"><h1 class="a-h">Sem nemáš přístup</h1>
        <p class="muted">Účet ${esc(st.account.email)} nemá oprávnění k administraci. Oslov správce Queero.</p>
        <button class="btn btn-ghost" data-a="logout">Odhlásit</button></div>`;
      return;
    }
    if (!allowed.some(t=>t[0]===st.tab)) st.tab=allowed[0][0];
    const tabLink=([k,l,ic])=>`<a href="#${k}" class="${st.tab===k?'on':''}" ${st.tab===k?'aria-current="page"':''}>${I(ic)}<span>${l}</span>${k==='nahlaseni'&&Number(st.stats?.reports_open)>0?`<span class="a-nav-count">${num(st.stats.reports_open)}</span>`:''}</a>`;
    tabs.innerHTML=NAV_GROUPS.map(([title,keys])=>{
      const group=keys.map(k=>allowed.find(t=>t[0]===k)).filter(Boolean);
      return group.length?`<div class="a-nav-group">${title?`<div class="a-nav-label">${title}</div>`:''}${group.map(tabLink).join('')}</div>`:'';
    }).join('')+(can('admin','tester','door')?`<div class="a-nav-group a-nav-external"><a href="../vstup/">${I('qr')}<span>Odbavení</span>${I('arrowRight')}</a></div>`:'');
    const email=st.account.email||st.session.user.email||'';
    const name=st.account.display_name||email.split('@')[0]||'Účet';
    $('#aSidebarUser').innerHTML=`<div class="a-account"><span class="a-account-avatar">${esc(name.slice(0,1).toUpperCase())}</span><div class="a-account-copy"><b title="${esc(email)}">${esc(name)}</b><small>${roles().map(r=>ROLES[r]||r).map(esc).join(', ')}</small></div><button class="a-logout" data-a="logout" title="Odhlásit se" aria-label="Odhlásit se">${I('logout')}</button></div>`;
    menu.innerHTML=`${I('list')} <span>${allowed.find(t=>t[0]===st.tab)[1]}</span><span class="a-menu-arrow">⌄</span>`;
    bottomBar(allowed, true);
    navOpen(st.navOpen);
    const view = {komunita:()=>pageHead('Komunita a ověřování')+'<section id="qReview"></section>',podpora: supportView, prehled: overviewView, akce: eventsView, clenove: membersView, seznamka: profilesView,
      nahlaseni: reportsView, reklamy: () => biz.adsView(), podniky: () => biz.venuesView(), obsah: contentView, testovani: testingView, zaznam: auditView, nastaveni: accessView}[st.tab];
    const key=sectionData[st.tab];
    if(errors[key]){
      app.innerHTML=`<section class="a-empty"><h1 class="a-h">${allowed.find(t=>t[0]===st.tab)[1]}</h1><p class="muted">Data se nepodařilo načíst. Zkus to znovu.</p><button class="btn btn-grad" data-a="retry-section" data-key="${key}">${I('refresh')} Zkusit znovu</button></section>`;
    } else app.innerHTML=view();
    if(st.tab==='komunita')QCircle.mount($('#qReview'),sb,st.session?.user?.id,true);
    renderTableLabels(app);
  }

  function supportView() {
    const title = pageHead('Podpora', '', '<button class="btn btn-ghost" data-a="retry-section" data-key="support">Obnovit</button>');
    if (st.support === null) { load('support', () => rpc('queero_support_inbox')); return title + loadingView('Načítám zprávy…'); }
    return title + (st.support.length ? st.support.map(t => `<article class="a-card" style="overflow-wrap:anywhere">
      <strong>#${t.ticket} · ${esc(t.email || '')}</strong> · ${esc(new Date(t.created_at).toLocaleString('cs-CZ'))}
      <p style="white-space:pre-wrap">${esc(t.message)}</p>
      ${t.email ? `<a class="link" href="mailto:${encodeURIComponent(t.email)}?subject=Queero%20%23${t.ticket}">Odpovědět e-mailem</a>` : ''}
    </article>`).join('') : '<p>Zatím žádné zprávy.</p>');
  }

  function accessView() {
    if(st.access===null){load('access',()=>rpc('queero_access_closed'));return pageHead('Přístup do Queero')+loadingView('Načítám nastavení…');}
    if(typeof st.access!=='boolean')return '<p class="muted">Nastavení se nepodařilo načíst.</p><button class="btn btn-ghost" data-a="access-reload">Zkusit znovu</button>';
    return `<section>${pageHead('Přístup do Queero','Kdo se dostane na web a do seznamky.')}
      <div class="a-settings-grid"><article class="a-panel a-access-panel">
        <div class="a-access-heading"><span class="a-panel-icon">${I(st.access?'lock':'compass')}</span><div><h2>${st.access?'Pouze přihlášení':'Veřejný provoz'}</h2><span class="a-status ${st.access?'closed':'public'}"><i></i>${st.access?'Uzamčeno':'Otevřeno'}</span></div></div>
        <p class="muted">${st.access?'Web i seznamka jsou uzamčené. Přihlásit se mohou existující účty, nové účty přidává správce nebo tester.':'Úvodní web je veřejný, registrace do seznamky je otevřená.'}</p>
        <button class="btn btn-grad" data-a="access-change" data-closed="${st.access?'0':'1'}">${st.access?'Otevřít veřejnosti':'Uzamknout – pouze přihlášení'}</button>
      </article>
      <article class="a-panel a-access-detail"><h2>Aktuální oprávnění</h2><dl>
        <div><dt>Úvodní web bez účtu</dt><dd>${st.access?'Zakázáno':'Povoleno'}</dd></div>
        <div><dt>Nové veřejné registrace</dt><dd>${st.access?'Zakázáno':'Povoleno'}</dd></div>
        <div><dt>Přihlášení existujících účtů</dt><dd>Povoleno</dd></div>
        <div><dt>Správa testovacích účtů</dt><dd>Správce, tester</dd></div>
      </dl><a class="link" href="#testovani">Spravovat testovací účty ${I('arrowRight')}</a></article></div></section>`;
  }
  function loginView() {
    return `<div class="a-login-wrap"><form class="a-login w-auth d-form" id="aLogin">
      <a href="../" class="queero-logo a-login-logo" aria-label="Queero domů">Queero</a>
      <h1>Administrace</h1>
      <p class="muted">Přihlas se svým účtem Queero.</p>
      <label class="field"><span>E-mail</span><input name="email" type="email" required autocomplete="email" /></label>
      <label class="field"><span>Heslo</span><input name="password" type="password" required autocomplete="current-password" /></label>
      <p class="w-err" role="alert" hidden></p>
      <button class="btn btn-grad btn-block">Přihlásit se</button>
    </form></div>`;
  }

  /* ================= PŘEHLED ================= */
  function overviewView() {
    if (!st.stats) { load('stats', () => rpc('admin_stats')); return pageHead('Přehled') + loadingView('Načítám přehled…'); }
    if(can('admin')&&st.access===null&&!errors.access)load('access',()=>rpc('queero_access_closed'));
    if(st.operations===null&&!errors.operations)load('operations',async()=>{const t=performance.now();const data=await rpc('queero_admin_operations');return {...data,latency:Math.round(performance.now()-t)};});
    if(can('admin')&&st.biz===null&&!errors.biz)biz.load();
    const adsWaiting = st.biz ? st.biz.ads.filter(a=>a.status==='pending').length : null;
    const s = st.stats, p = s.plans || {};
    const tile = (ic,label,value,note='',href='') => {
      const tag=href?'a':'div';
      return `<${tag} class="a-tile" ${href?`href="${href}"`:''}><div class="a-tile-top"><span class="a-tile-l">${label}</span><span class="a-tile-icon">${I(ic)}</span></div><span class="a-tile-v">${value}</span>${note?`<span class="a-tile-n">${note}</span>`:''}</${tag}>`;
    };
    const days = s.signups_14d || [];
    const max = Math.max(1,...days.map(d=>Number(d.n)||0));
    const total = days.reduce((sum,d)=>sum+(Number(d.n)||0),0);
    const group=(title,html)=>`<section class="a-stat-group"><h2 class="a-sub">${title}</h2><div class="a-tiles">${html}</div></section>`;
    return `<section class="a-dashboard">
      <div class="a-bar"><div><h1 class="a-h">Přehled</h1><p class="a-page-note">${esc(new Date().toLocaleDateString('cs-CZ',{weekday:'long',day:'numeric',month:'long',year:'numeric'}))}</p></div>
        <button class="btn btn-ghost btn-sm" data-a="reload-stats">${I('refresh')} Obnovit</button></div>
      ${can('admin')&&typeof st.access==='boolean'?`<a class="a-access-strip" href="#nastaveni"><span class="a-panel-icon">${I('lock')}</span><span class="grow"><b>${st.access?'Queero je uzamčené':'Queero je otevřené veřejnosti'}</b><small>${st.access?'Vstup pouze pro existující účty':'Veřejná registrace povolena'}</small></span><span class="a-status ${st.access?'closed':'public'}"><i></i>${st.access?'Pouze přihlášení':'Veřejný provoz'}</span>${I('arrowRight')}</a>`:''}
      ${group('Lidé',tile('users','Účty celkem',num(s.users_total),`+${num(s.users_new_7d)} za 7 dní`,can('admin')?'#clenove':'')+
        tile('user','Online právě teď',num(s.online_now))+
        tile('clock','Aktivní za 24 hodin',num(s.active_24h),`${num(s.active_7d)} za 7 dní`)+
        tile('check','Ověřené profily',num(s.profiles_verified),`${num(s.profiles_hidden)} skrytých`,can('admin','moderator')?'#seznamka':''))}
      <div class="a-dashboard-detail">
        <section class="a-panel a-chart-panel"><div class="a-panel-head"><div><h2>Nové registrace</h2><p class="muted small">Posledních 14 dní</p></div><span class="a-chart-total">${num(total)}</span></div>
          ${days.length?`<ol class="a-days" style="--days:${Math.max(1,days.length)}">${days.map(d=>`<li title="${esc(dmy(d.day))}: ${num(d.n)}"><span class="a-day-n">${num(d.n)}</span><div class="a-day-track"><span class="a-day-bar" style="--h:${Math.round(Number(d.n)/max*100)}%"></span></div><span class="a-day-l">${dt(d.day).getDate()}.</span></li>`).join('')}</ol>`:'<p class="muted">Zatím nejsou žádná data.</p>'}
          <div class="a-chart-footer muted small">Ukázkové profily nejsou započítány.</div></section>
        <section class="a-panel a-work-panel"><h2>Správa komunity</h2>
          ${can('admin')&&adsWaiting!=null?`<a href="#reklamy" class="a-work-row"><span class="grow"><b>Reklamy ke schválení</b><small>Queero Ads</small></span><span class="a-work-value">${num(adsWaiting)}</span>${I('arrowRight')}</a>`:''}
          ${can('admin','moderator')?`<a href="#nahlaseni" class="a-work-row"><span class="a-panel-icon">${I('shield')}</span><span class="grow"><b>Nahlášení</b><small>${num(s.reports_open)} otevřených</small></span><span class="a-work-value">${num(s.reports_open)}</span>${I('arrowRight')}</a>`:''}
          ${can('admin','moderator')?`<a href="#seznamka" class="a-work-row"><span class="a-panel-icon">${I('heart')}</span><span class="grow"><b>Moderace profilů</b><small>${num(s.profiles_hidden)} skrytých</small></span>${I('arrowRight')}</a>`:''}
          ${can('admin','tester')?`<a href="#testovani" class="a-work-row"><span class="a-panel-icon">${I('flame')}</span><span class="grow"><b>Testovací účty</b><small>Správa a zakládání</small></span>${I('arrowRight')}</a>`:''}
          <div class="a-work-row"><span class="a-panel-icon">${I('users')}</span><span class="grow"><b>Tým Queero</b><small>Účty s rolí</small></span><span class="a-work-value">${num(s.staff)}</span></div>
        </section>
      </div>
      ${group('Seznamka',tile('heart','Matche za 7 dní',num(s.matches_7d),`${num(s.matches_total)} celkem`)+tile('chat','Zprávy za 24 hodin',num(s.messages_24h),`${num(s.messages_7d)} za 7 dní`)+tile('bolt','Tapy za 7 dní',num(s.taps_7d))+tile('shield','Otevřená nahlášení',num(s.reports_open),'',can('admin','moderator')?'#nahlaseni':''))}
      <section class="a-panel"><div class="a-panel-head"><div><h2>Provoz Queero</h2><p class="muted small">Aktuální kontrola připojení k databázi, nikoli historie dostupnosti.</p></div><button class="btn btn-ghost btn-sm" data-a="reload-operations">${I('refresh')} Zkontrolovat</button></div>
        ${st.operations?`<div class="a-tiles">${tile('check','Databáze dostupná',num(st.operations.latency)+' ms',esc(new Date(st.operations.at).toLocaleTimeString('cs-CZ')))}${tile('mic','Hlasové zprávy za 24 h',num(st.operations.voice_24h))}${tile('image','Aktivní momentky',num(st.operations.moments_active))}</div>
        ${can('admin')?`<div class="a-work-row"><span class="grow"><b>Hlasové zprávy</b><small>${st.operations.flags?.voice?'Povoleno':'Vypnuto pro nové zprávy'}</small></span><button class="btn btn-ghost btn-sm" data-a="runtime-feature" data-id="voice" data-enabled="${!st.operations.flags?.voice}">${st.operations.flags?.voice?'Vypnout':'Zapnout'}</button></div>
        <div class="a-work-row"><span class="grow"><b>Přidávání momentek</b><small>${st.operations.flags?.moments?'Povoleno':'Vypnuto pro nové momentky'}</small></span><button class="btn btn-ghost btn-sm" data-a="runtime-feature" data-id="moments" data-enabled="${!st.operations.flags?.moments}">${st.operations.flags?.moments?'Vypnout':'Zapnout'}</button></div>`:''}`:`<p class="muted">${errors.operations?'Kontrola se nezdařila.':'Načítám stav…'}</p>`}
      </section>
      ${group('Akce a členství',tile('calendar','Nadcházející akce',num(s.events_upcoming),'',can('admin')?'#akce':'')+tile('ticket','Rezervované vstupy',num(s.tickets_upcoming),`${num(s.tickets_unpaid)} platí u vstupu`)+tile('qr','Odbaveno za 30 dní',num(s.checked_in_30d),kc(s.revenue_30d||0))+tile('gem','Členové Queero+',num(p.plus||0),`${num(p.adfree)} Ad-Free, ${num(p.free)} Free`))}
    </section>`;
  }

  /* ================= AKCE ================= */
  // Stav automatického převzetí programu z webů podniků (deploy/import_events.py na serveru).
  function importPanel() {
    if (st.imports === undefined) { st.imports = null; rpc('admin_import_status').then((d) => { st.imports = d || []; if (st.tab === 'akce') draw(); }).catch(() => { st.imports = []; }); }
    if (!st.imports || !st.imports.length) return '';
    const item = (r) => {
      const name = VENUES[r.source] || esc(r.source);
      const bad = r.ran_at && !r.ok;
      const state = !r.ran_at ? 'Zatím neproběhlo' : r.ok ? `${num(r.upcoming)} akcí v programu` : /robots/.test(r.message) ? 'Web zakazuje stahování' : esc(r.message);
      const extra = r.ok && (r.created || r.hidden) ? `${r.created ? `+${num(r.created)} nových` : ''}${r.created && r.hidden ? ', ' : ''}${r.hidden ? `${num(r.hidden)} skrytých` : ''}` : '';
      return `<div class="a-import-item ${bad ? 'is-bad' : ''} ${r.ran_at ? '' : 'is-idle'}"><span class="a-dot" aria-hidden="true"></span>
        <div class="grow"><b>${name}</b><small>${state}${extra ? `, ${extra}` : ''}</small></div>
        <span class="a-import-time">${r.ran_at ? ago(r.ran_at).replace('teď online', 'právě teď') : ''}</span></div>`;
    };
    return `<section class="a-import" aria-labelledby="aImportH">
      <div class="a-import-head"><h2 id="aImportH">Program z webů podniků</h2><span class="muted small">Stahuje se samo každé 2 hodiny</span></div>
      <div class="a-import-list">${st.imports.map(item).join('')}</div>
      <p class="muted small">Převzaté akce se rezervují na webu podniku. Akci, kterou tady skryješ, import znovu nezveřejní.</p></section>`;
  }
  function eventRow(e) {
    const d = dt(e.starts_at), sold = e.reserved + e.paid + e.checked_in;
    const pct = e.capacity ? Math.min(100, Math.round((sold / e.capacity) * 100)) : null;
    const flags = [e.members_only ? '<span class="a-pill plus">Jen Queero+</span>' : '', e.priority_until ? `<span class="a-pill plus">Přednost Queero+ do ${dmy(e.priority_until)}</span>` : ''].join('');
    return `<article class="a-ev ${e.published ? '' : 'is-off'} ${d < Date.now() ? 'is-past' : ''}">
      <div class="a-ev-date" aria-hidden="true"><span>${day(e.starts_at)}</span><b>${d.getDate()}</b><span>${MON_SHORT[d.getMonth()]}</span></div>
      <div class="a-ev-main">
        <h3>${esc(e.title)}</h3>
        <p class="a-ev-meta"><span class="a-venue a-venue-${esc(e.venue)}">${VENUES[e.venue] || esc(e.venue)}</span><span>${hm(e.starts_at)}</span><span>${esc(e.category)}</span><span>${e.price_czk ? kc(e.price_czk) : 'Zdarma'}</span></p>
        ${flags ? `<div class="a-member-flags">${flags}</div>` : ''}
      </div>
      <div class="a-ev-fill">
        <div class="a-ev-count"><b>${num(sold)}</b>${e.capacity ? `<span> / ${num(e.capacity)}</span>` : '<span> vstupů</span>'}</div>
        ${pct !== null ? `<div class="a-meter" role="img" aria-label="Obsazeno ${pct} %"><span style="--p:${pct}%"></span></div>` : '<div class="a-meter is-open" aria-hidden="true"><span></span></div>'}
        <small>${num(e.checked_in)} odbaveno, ${num(e.reserved)} platí u vstupu</small>
      </div>
      <div class="a-ev-state">${e.published ? '<span class="a-status public"><i></i>Zveřejněno</span>' : '<span class="a-status muted-status"><i></i>Skryto</span>'}</div>
      <div class="a-ev-actions">
        <button class="btn btn-sm btn-ghost" data-a="tickets" data-id="${e.id}">${I('ticket')} Vstupenky</button>
        <button class="btn btn-sm btn-ghost" data-a="edit-event" data-id="${e.id}">Upravit</button>
      </div>
    </article>`;
  }
  function eventsView() {
    const actions = `<button class="btn btn-grad" data-a="new-event">${I('plus')} Nová akce</button>`;
    if (st.events === null) { load('events', () => rpc('admin_events', { p_past: st.past })); return pageHead('Akce', '', actions) + loadingView('Načítám akce…'); }
    const hidden = st.events.filter((e) => !e.published).length;
    const note = `${num(st.events.length)} ${st.past ? 'akcí včetně proběhlých' : 'nadcházejících akcí'}${hidden ? `, z toho ${num(hidden)} skrytých` : ''}`;
    let month = '';
    const list = st.events.map((e) => {
      const d = dt(e.starts_at), key = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
      const head = key !== month ? `<h2 class="a-group-title">${key[0].toUpperCase()}${key.slice(1)}</h2>` : '';
      month = key;
      return head + eventRow(e);
    }).join('');
    return `<section>
      ${pageHead('Akce', note, actions)}
      ${importPanel()}
      <div class="a-toolbar">${segTabs([['up', 'Nadcházející'], ['past', 'Včetně proběhlých']], st.past ? 'past' : 'up', 'events-range', 'Které akce zobrazit')}</div>
      ${st.events.length ? `<div class="a-ev-list">${list}</div>` : emptyView('calendar', 'Žádné akce', 'Přidej první akci, nebo počkej na import z webů podniků.', `<button class="btn btn-grad" data-a="new-event">${I('plus')} Nová akce</button>`)}
    </section>`;
  }
  function eventForm(e = {}) {
    const isNew = !e.id;
    modal(`<form id="aEvent" class="d-form a-form" data-id="${e.id || ''}">
      <h2>${isNew ? 'Nová akce' : 'Upravit akci'}</h2>
      <label class="field"><span>Název</span><input name="title" required minlength="2" maxlength="120" value="${esc(e.title || '')}" /></label>
      <div class="a-two">
        <label class="field"><span>Místo</span><select name="venue">${Object.entries(VENUES).map(([k, l]) => `<option value="${k}" ${e.venue === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field"><span>Kategorie</span><input name="category" required maxlength="40" list="aCats" value="${esc(e.category || 'Party')}" />
          <datalist id="aCats"><option>Party</option><option>Speed dating</option><option>Drag show</option><option>Komunita</option><option>Speciální večer</option></datalist></label>
        <label class="field"><span>Začátek</span><input name="starts_at" type="datetime-local" required value="${toLocalInput(e.starts_at)}" /></label>
        <label class="field"><span>Konec <small class="muted">(nepovinné)</small></span><input name="ends_at" type="datetime-local" value="${toLocalInput(e.ends_at)}" /></label>
        <label class="field"><span>Cena (Kč, 0 = zdarma)</span><input name="price_czk" type="number" min="0" max="100000" step="1" required value="${e.price_czk ?? 0}" /></label>
        <label class="field"><span>Kapacita <small class="muted">(prázdné = bez omezení)</small></span><input name="capacity" type="number" min="1" max="100000" value="${e.capacity ?? ''}" /></label>
      </div>
      <label class="field"><span>Popis</span><textarea name="description" rows="3" maxlength="2000">${esc(e.description || '')}</textarea></label>
      <label class="check"><input type="checkbox" name="members_only" ${e.members_only ? 'checked' : ''}/> Jen pro členy Queero+</label>
      <label class="field"><span>Přednost pro Queero+ do <small class="muted">(nepovinné, ostatní se registrují až potom)</small></span><input name="priority_until" type="datetime-local" value="${toLocalInput(e.priority_until)}" /></label>
      <label class="check"><input type="checkbox" name="published" ${isNew || e.published ? 'checked' : ''}/> Zveřejnit v programu</label>
      <p class="w-err" role="alert" hidden></p>
      <div class="a-form-actions">
        ${isNew ? '' : `<button type="button" class="btn btn-ghost a-danger" data-a="delete-event" data-id="${e.id}">Smazat akci</button>`}
        <button class="btn btn-grad">${isNew ? 'Vytvořit akci' : 'Uložit změny'}</button>
      </div>
    </form>`, 'a-modal-wide');
  }
  async function ticketsModal(id) {
    const e = (st.events || []).find((x) => x.id === id);
    modal(`<div class="a-tickets"><h2>${esc(e?.title || 'Vstupenky')}</h2><p class="muted">${e ? `${VENUES[e.venue]}, ${when(e.starts_at)}` : ''}</p><div id="aTList"><p class="muted">Načítám…</p></div></div>`, 'a-modal-wide');
    let rows;
    try { rows = await rpc('admin_event_tickets', { p_event: id }); } catch { return; }
    const list = $('#aTList');
    if (!list) return;
    const sum = (s) => rows.filter((r) => r.status === s).reduce((a, r) => a + r.qty, 0);
    list.innerHTML = rows.length ? `
      <p class="a-sum"><span><b>${sum('reserved') + sum('paid') + sum('checked_in')}</b> vstupů</span><span>${sum('checked_in')} odbaveno</span><span>${sum('paid')} zaplaceno předem</span><span>${sum('reserved')} platí u vstupu</span><span>${sum('cancelled')} zrušeno</span></p>
      <div class="a-table-wrap"><table class="a-table">
        <thead><tr><th>Jméno</th><th>E-mail</th><th>Člen</th><th>Vstupů</th><th>Cena</th><th>Kód</th><th>Stav</th></tr></thead>
        <tbody>${rows.map((r) => `<tr class="${r.status === 'cancelled' ? 'is-off' : ''}">
          <td><b>${esc(r.name)}</b></td><td class="small">${esc(r.email)}</td>
          <td class="a-nowrap">č. ${r.member_no ?? '–'}${r.plan === 'plus' ? ' <span class="a-pill plus">Queero+</span>' : ''}</td>
          <td>${r.qty}×</td><td class="a-nowrap">${r.total_czk ? kc(r.total_czk) : 'Zdarma'}</td><td class="a-mono">${esc(r.code)}</td>
          <td><select data-a="tstatus" data-id="${r.id}" data-event="${id}" aria-label="Stav vstupenky ${esc(r.code)}">${Object.entries(TSTATUS).map(([k, l]) => `<option value="${k}" ${r.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
        </tr>`).join('')}</tbody></table></div>`
      : `<p class="muted">Zatím žádné rezervace.</p>`;
  }

  /* ================= ČLENOVÉ A ROLE ================= */
  function membersView() {
    if (st.members === null) { load('members', () => rpc('admin_members', { p_search: st.q })); return pageHead('Členové') + loadingView('Načítám členy…'); }
    return `<section>
      ${pageHead('Členové', `${num(st.members.length)} ${st.q ? 'výsledků hledání' : 'vybraných členů a správců'}`, searchForm('aSearch', st.q, 'Jméno, e-mail nebo číslo člena', 'Hledat člena', 'clear-member-search'))}
      ${st.members.length?`<div class="a-table-wrap"><table class="a-table a-member-table">
        <thead><tr><th>Člen</th><th>Tarif</th><th>Role</th><th>Aktivita</th><th></th></tr></thead>
        <tbody>${st.members.map(m=>{
          const name=m.display_name||m.email?.split('@')[0]||'Člen';
          const memberRoles=(m.roles||[]).map(r=>`<span class="a-role-chip ${r==='admin'?'is-admin':''}">${esc(ROLES[r]||r)}</span>`).join('');
          return `<tr data-user="${esc(m.user_id)}"><td><div class="a-person"><span class="a-person-avatar">${esc(name[0].toUpperCase())}</span><div class="a-person-info"><b>${esc(name)} <span class="a-member-number">#${esc(m.member_no)}</span></b><small>${esc(m.email||'')}</small><div class="a-member-flags">${m.is_demo?'<span class="a-pill">Ukázkový</span>':''}${m.is_test?'<span class="a-pill">Testovací</span>':''}${m.reports?`<span class="a-pill bad">${num(m.reports)}× nahlášen</span>`:''}</div></div></div></td>
          <td><span class="a-pill ${m.plan==='plus'?'plus':''}">${esc(PLANS[m.plan]||m.plan||'Free')}</span>${m.plan_until?`<small class="a-cell-note">Do ${dmy(m.plan_until)}</small>`:''}</td>
          <td><div class="a-role-chips">${memberRoles||'<span class="muted small">Člen</span>'}</div></td>
          <td><span class="a-activity ${m.last_active&&Date.now()-dt(m.last_active)<300000?'is-online':''}">${esc(ago(m.last_active))}</span><small class="a-cell-note">${num(m.tickets)} ${m.tickets===1?'vstupenka':m.tickets>1&&m.tickets<5?'vstupenky':'vstupenek'}</small></td>
          <td class="a-actions"><button class="btn btn-ghost btn-sm" data-a="edit-member" data-id="${esc(m.user_id)}">Upravit ${I('arrowRight')}</button></td></tr>`;
        }).join('')}</tbody></table></div>`:`<div class="a-empty a-panel"><h3>Žádní členové</h3><p class="muted">${st.q ? 'Zkus jiné hledání.' : 'Přidej je v kartě Seznamka tlačítkem Přidat do členů.'}</p></div>`}
    </section>`;
  }
  function memberEditModal(id) {
    const m=st.members?.find(x=>x.user_id===id);
    if(!m||!can('admin'))return;
    const name=m.display_name||m.email||'Člen';
    modal(`<form class="a-member-edit d-form" id="aMemberEdit" data-user="${esc(id)}">
      <div class="a-person a-edit-person"><span class="a-person-avatar">${esc(name[0].toUpperCase())}</span><div class="a-person-info"><h2>${esc(name)}</h2><small>${esc(m.email||'')}</small></div></div>
      <div class="a-edit-number"><span>Členské číslo <b>#${esc(m.member_no)}</b></span><button type="button" class="btn btn-ghost btn-sm" data-a="member-number" data-id="${esc(id)}">Změnit</button></div>
      <div class="a-two"><label class="field"><span>Tarif</span><select name="plan">${Object.entries(PLANS).map(([k,l])=>`<option value="${k}" ${m.plan===k?'selected':''}>${l}</option>`).join('')}</select></label>
        <label class="field"><span>Platí do</span><input name="plan_until" type="date" value="${m.plan_until?toLocalInput(m.plan_until).slice(0,10):''}"/></label></div>
      <fieldset class="a-role-editor"><legend>Oprávnění</legend>${Object.entries(ROLES).map(([k,l])=>`<label class="a-role-choice"><input type="checkbox" name="role" value="${k}" ${(m.roles||[]).includes(k)?'checked':''}/><span><b>${l}</b><small>${ROLE_HINT[k]}</small></span></label>`).join('')}</fieldset>
      <div class="a-member-save"><button type="button" class="btn btn-ghost" data-a="close">Zrušit</button><button type="submit" class="btn btn-grad">Uložit změny</button></div>
      ${id!==st.account.user_id?`<div class="a-danger-zone"><button type="button" class="btn btn-ghost a-danger" data-a="delete-user" data-id="${esc(id)}">Smazat účet</button></div>`:''}
    </form>`,'a-edit-modal');
  }

  function memberNumberModal(id) {
    const m = st.members?.find(x => x.user_id === id);
    if (!m || !can('admin')) return;
    modal(`<form id="aMemberNumber" class="d-form" data-id="${esc(id)}"><h2>Členské číslo</h2>
      <p>${esc(m.display_name || m.email)} · aktuálně č. ${esc(m.member_no)}</p>
      <label class="field"><span>Nové členské číslo</span><input name="number" type="number" inputmode="numeric" min="1" max="1000000000" step="1" required value="${esc(m.member_no)}" /></label>
      <p class="muted small">Nejprve se zkontroluje, zda je číslo volné. Případnou výměnu potvrď až v dalším kroku.</p>
      <button class="btn btn-grad btn-block">Zkontrolovat</button></form>`);
  }
  async function memberNumberPreview(id, number) {
    const m = st.members?.find(x => x.user_id === id);
    if (!m || !can('admin')) return;
    const r = await rpc('admin_member_number',{p_user:id,p_number:number});
    modal(`<form id="aMemberNumberApply" class="d-form" data-id="${esc(id)}" data-number="${esc(r.new)}" data-old="${esc(r.old)}" data-occupant="${esc(r.occupant || '')}">
      <h2>Potvrdit přečíslování</h2><p><b>${esc(m.display_name || m.email)}</b>: č. ${esc(r.old)} → č. ${esc(r.new)}</p>
      ${r.occupant ? `<p class="notice">Číslo č. ${esc(r.new)} má ${esc(r.occupant_name)}. Potvrzením se čísla vymění a tento člen dostane č. ${esc(r.old)}.</p>` : '<p class="muted small">Číslo není obsazené žádným jiným členem.</p>'}
      <button class="btn btn-grad btn-block">${r.occupant ? 'Potvrdit výměnu čísel' : 'Uložit nové číslo'}</button>
      <button type="button" class="btn btn-ghost btn-block" data-a="member-number" data-id="${esc(id)}">Zpět</button>
    </form>`);
  }

  /* ================= SEZNAMKA (moderace profilů) ================= */
  const FILTERS = { all: 'Všechny', reported: 'Nahlášené', unverified: 'Neověřené', verified: 'Ověřené', hidden: 'Skryté', photos: 'S fotkami', demo: 'Ukázkové' };
  function profilesView() {
    const search = searchForm('aPSearch', st.pq, 'Jméno nebo e-mail', 'Hledat profil', 'clear-profile-search');
    const filters = `<div class="a-toolbar">${segTabs(Object.entries(FILTERS), st.pfilter, 'pfilter', 'Filtr profilů')}</div>`;
    if (st.profiles === null) { load('profiles', async () => {
      const rows = await rpc('admin_profiles', { p_search: st.pq, p_filter: st.pfilter });
      const listed = can('admin') ? await rpc('admin_listed_members') : [];
      return rows.map((r) => ({ ...r, listed: (listed || []).includes(r.id) }));
    }); return pageHead('Seznamka', '', search) + filters + loadingView('Načítám profily…'); }
    const av = (p) => p.photos?.[0] ? `<img data-queero-photo="${esc(p.photos[0])}" data-thumb alt="" loading="lazy" />` : (window.NexoPortrait ? window.NexoPortrait(p.id) : '');
    return `<section>
      ${pageHead('Seznamka', `${num(st.profiles.length)} profilů${st.pfilter !== 'all' ? `, filtr ${FILTERS[st.pfilter].toLowerCase()}` : ''}`, search)}
      ${filters}
      ${st.profiles.length ? `<div class="a-profiles">${st.profiles.map((p) => `
        <article class="a-prof ${p.hidden ? 'is-off' : ''} ${p.open_reports ? 'is-flagged' : ''}">
          <div class="a-prof-av">${av(p)}</div>
          <div class="a-prof-body">
            <div class="a-prof-head"><h3>${esc(p.display_name)}, ${p.age} ${p.verified ? `<span class="d-ver" title="Ověřený">${I('check')}</span>` : ''}</h3>
              <span class="a-activity ${p.last_active && Date.now() - dt(p.last_active) < 300000 ? 'is-online' : ''}">${ago(p.last_active)}</span></div>
            <p class="small muted">${p.is_demo ? 'Ukázkový profil' : esc(p.email)}${p.is_test ? ', testovací' : ''}, od ${dmy(p.created_at)}</p>
            ${p.open_reports || p.hidden ? `<div class="a-member-flags">${p.open_reports ? `<a class="a-pill bad" href="#nahlaseni">${p.open_reports}× nahlášen</a>` : ''}${p.hidden ? '<span class="a-pill">Skrytý ze seznamky</span>' : ''}</div>` : ''}
            ${p.bio ? `<p class="a-prof-bio">${esc(p.bio)}</p>` : ''}
            ${(p.looking_for || []).length || (p.tags || []).length ? `<p class="small muted">${[...(p.looking_for || []).map((k) => LOOKING[k] || k), ...(p.tags || [])].map(esc).join(', ')}</p>` : ''}
            ${(p.photos || []).length ? `<div class="a-photos">${p.photos.map((ph) => `<figure><img data-queero-photo="${esc(ph)}" data-thumb alt="" loading="lazy" /><button class="a-ph-x" data-a="remove-photo" data-id="${p.id}" data-path="${esc(ph)}" aria-label="Odebrat fotku">${I('x')}</button></figure>`).join('')}</div>` : ''}
            <div class="a-prof-actions">
              <button class="btn btn-sm ${p.verified ? 'btn-ghost' : 'btn-grad'}" data-a="verify" data-id="${p.id}" data-v="${p.verified ? 0 : 1}">${p.verified ? 'Zrušit ověření' : `${I('check')} Ověřit`}</button>
              ${can('admin') && !p.is_demo ? `<button class="btn btn-sm btn-ghost" data-a="list-member" data-id="${p.id}" data-v="${p.listed ? 0 : 1}" aria-pressed="${!!p.listed}">${p.listed ? `${I('check')} Ve členech` : `${I('users')} Přidat do členů`}</button>` : ''}
              <button class="btn btn-sm btn-ghost" data-a="hide" data-id="${p.id}" data-hidden="${p.hidden ? 0 : 1}">${p.hidden ? `${I('eye')} Zobrazit` : `${I('eyeOff')} Skrýt`}</button>
              <button class="btn btn-sm btn-ghost a-danger a-push" data-a="delete-user" data-id="${p.id}" title="Smazat účet">${I('trash')} Smazat</button>
            </div>
          </div>
        </article>`).join('')}</div>`
        : emptyView('heart', 'Žádný profil neodpovídá', 'Zkus jiný filtr nebo hledání.')}
    </section>`;
  }

  /* ================= NAHLÁŠENÍ ================= */
  function reportCard(r) {
    const name = r.reported_name || 'Smazaný účet';
    return `<article class="a-report ${r.resolved_at ? 'is-done' : ''} ${r.reason === 'underage' && !r.resolved_at ? 'is-urgent' : ''}">
      <header class="a-report-head"><span class="a-pill ${r.reason === 'underage' ? 'bad' : ''}">${esc(REASONS[r.reason] || r.reason)}</span><span class="muted small">${when(r.created_at)}</span></header>
      <div class="a-person"><span class="a-person-avatar">${initial(name)}</span><div class="a-person-info"><b>${esc(name)}</b><small>${esc(r.reported_email || '')}</small>
        ${r.reported_reports > 1 || r.reported_hidden ? `<div class="a-member-flags">${r.reported_reports > 1 ? `<span class="a-pill bad">Celkem ${r.reported_reports}× nahlášen</span>` : ''}${r.reported_hidden ? '<span class="a-pill">Skrytý ze seznamky</span>' : ''}</div>` : ''}</div></div>
      ${r.details ? `<blockquote class="a-report-quote">${esc(r.details)}</blockquote>` : '<p class="muted small a-report-quote is-empty">Bez popisu.</p>'}
      <p class="muted small">Nahlásil ${esc(r.reporter_name || 'neznámý uživatel')}</p>
      ${r.resolved_at ? `<p class="a-report-done">${I('checkCircle')} Vyřešeno ${dmy(r.resolved_at)}${r.resolution ? `: ${esc(r.resolution)}` : ''}</p>` : `
      <footer class="a-report-foot">
        <form class="a-resolve" data-id="${r.id}"><input name="note" placeholder="Jak jsi to vyřešil (nepovinné)" maxlength="500" aria-label="Poznámka k vyřešení" /><button class="btn btn-sm btn-grad">${I('check')} Vyřešit</button></form>
        ${r.reported_email ? `<div class="a-report-actions"><button class="btn btn-sm btn-ghost" data-a="hide" data-id="${r.reported}" data-hidden="${r.reported_hidden ? 0 : 1}">${r.reported_hidden ? `${I('eye')} Zobrazit profil` : `${I('eyeOff')} Skrýt profil`}</button>
          <button class="btn btn-sm btn-ghost a-danger" data-a="delete-user" data-id="${r.reported}">${I('trash')} Smazat účet</button></div>` : ''}
      </footer>`}
    </article>`;
  }
  function reportsView() {
    const tabs = (open) => `<div class="a-toolbar">${segTabs([['open', 'Otevřená', open], ['all', 'Všechna']], st.reportsAll ? 'all' : 'open', 'reports-range', 'Která nahlášení zobrazit')}</div>`;
    if (st.reports === null) { load('reports', () => rpc('admin_reports', { p_open_only: !st.reportsAll })); return pageHead('Nahlášení') + tabs(null) + loadingView('Načítám nahlášení…'); }
    const open = st.reports.filter((r) => !r.resolved_at);
    const sorted = [...open.filter((r) => r.reason === 'underage'), ...open.filter((r) => r.reason !== 'underage'), ...st.reports.filter((r) => r.resolved_at)];
    return `<section>
      ${pageHead('Nahlášení', open.length ? `${num(open.length)} čeká na vyřízení. Možní nezletilí jsou nahoře.` : 'Nic nečeká na vyřízení.')}
      ${tabs(st.reportsAll ? null : open.length)}
      ${sorted.length ? `<div class="a-reports">${sorted.map(reportCard).join('')}</div>`
        : emptyView('shield', st.reportsAll ? 'Zatím žádná nahlášení' : 'Všechno vyřízeno', 'Nová nahlášení od uživatelů se objeví tady.')}
    </section>`;
  }

  /* ================= OBSAH WEBU ================= */
  const CONTENT_FORMS = [
    ['home', 'Úvodní stránka', [['claim', 'Hlavní věta', 'line'], ['lead', 'Podtitul', 'text'], ['dating_title', 'Nadpis sekce seznamky', 'line'], ['dating_text', 'Text sekce seznamky', 'text'], ['plans_text', 'Text u tarifů', 'text'], ['giphy_key','GIPHY API – veřejný klientský klíč pro chat','line']]],
    ['places', 'Kluby na úvodu', [['heaven', 'Heaven', 'line'], ['pitch', 'The Pitch', 'line'], ['friends', 'Friends', 'line']]],
    ['heaven', 'Heaven', [['lead', 'Popis', 'text'], ['hours', 'Otevírací doba (jeden údaj na řádek)', 'text'], ['where', 'Adresa', 'line'], ['phone', 'Telefon', 'line'], ['web', 'Web', 'line'], ['instagram', 'Instagram (bez @)', 'line'], ['regular', 'Každý týden: Den | Název | Poznámka, jeden na řádek', 'text'], ['plus', 'Výhody Queero+', 'line']]],
    ['pitch', 'The Pitch', [['lead', 'Popis', 'text'], ['hours', 'Otevírací doba (jeden údaj na řádek)', 'text'], ['where', 'Adresa', 'line'], ['phone', 'Telefon', 'line'], ['web', 'Web', 'line'], ['instagram', 'Instagram (bez @)', 'line'], ['regular', 'Každý týden: Den | Název | Poznámka, jeden na řádek', 'text'], ['plus', 'Výhody Queero+', 'line']]],
    ['friends', 'Friends', [['lead', 'Popis', 'text'], ['hours', 'Otevírací doba (jeden údaj na řádek)', 'text'], ['where', 'Adresa', 'line'], ['phone', 'Telefon', 'line'], ['web', 'Web', 'line'], ['instagram', 'Instagram (bez @)', 'line'], ['regular', 'Každý týden: Den | Název | Poznámka, jeden na řádek', 'text'], ['plus', 'Výhody Queero+', 'line']]],
    ['photos', 'Fotky míst', [['heaven', 'Heaven', 'photo'], ['pitch', 'The Pitch', 'photo'], ['friends', 'Friends', 'photo'], ['qcafe', 'Q Café', 'photo'], ['kacecko', 'KáCéčko', 'photo'], ['triocasci', 'Tři ocásci', 'photo'], ['stud', 'STUD', 'photo'], ['ostrava', 'Ostravský měsíc hrdosti', 'photo'], ['b52', 'B52 bar', 'photo'], ['pianobar', 'Piano Bar', 'photo'], ['saints', 'The Saints', 'photo'], ['flirt', 'Café Bar Flirt', 'photo'], ['hacko', 'Bar Club H46', 'photo'], ['butbar', 'BUT Bar', 'photo'], ['lemon', 'Lemon Music Club', 'photo'], ['ikarus', 'Bar Ikarus', 'photo']]],
    ['legal', 'Provozovatel', [['operator', 'Provozovatel (jméno nebo firma)', 'line'], ['ico', 'IČO', 'line'], ['address', 'Sídlo nebo adresa', 'line'], ['email', 'Kontaktní e-mail (i pro úřady a nahlášení)', 'line'], ['phone', 'Telefon (nepovinné)', 'line'], ['updated', 'Datum poslední změny zásad', 'line']]],
    ['plans', 'Tarify', [['adfree_price', 'Cena Ad-Free (Kč měsíčně)', 'number'], ['plus_price', 'Cena Queero+ (Kč měsíčně)', 'number'], ['membership_lead', 'Úvod stránky Členství', 'text'], ['activation_note', 'Text o aktivaci tarifu', 'text']]],
  ];
  function contentView() {
    const open = `<a class="btn btn-ghost btn-sm" href="../" target="_blank" rel="noopener">Otevřít web ${I('arrowRight')}</a>`;
    if (st.content === null) {
      load('content', async () => { const { data, error } = await sb.from('site_content').select('key,value,updated_at'); if (error) throw error; return data; });
      return pageHead('Obsah webu', '', open) + loadingView('Načítám obsah…');
    }
    const cur = window.nexoMergeContent(st.content);
    cur.home.giphy_key=st.content.find(row=>row.key==='home')?.value?.giphy_key ?? window.QUEERO_GIPHY_CLIENT ?? '';
    const meta = (k) => { const r = st.content.find((x) => x.key === k); return r ? `Upraveno ${when(r.updated_at)}` : 'Výchozí text'; };
    const field = (sec, [k, label, type]) => {
      const v = cur[sec][k] ?? '';
      const ph = esc(DEF[sec][k] ?? '');
      const wide = type === 'text' ? ' a-field-wide' : '';
      if (type === 'text') return `<label class="field${wide}"><span>${label}</span><textarea name="${k}" rows="3" placeholder="${ph}">${esc(v)}</textarea></label>`;
      if (type === 'photo') return `<div class="field"><span>${label}</span>${v ? `<img class="a-photo" src="${esc(v)}" alt="" /><label class="a-photo-remove"><input type="checkbox" name="remove_${k}" /> Odebrat fotku</label>` : ''}<input type="hidden" name="${k}" value="${esc(v)}" /><input type="file" name="file_${k}" accept="image/jpeg,image/png,image/webp" aria-label="Nahrát fotku: ${label}" /></div>`;
      if (type === 'number') return `<label class="field"><span>${label}</span><input name="${k}" type="number" min="0" max="100000" value="${esc(v)}" /></label>`;
      return `<label class="field"><span>${label}</span><input name="${k}" maxlength="300" value="${esc(v)}" placeholder="${ph}" /></label>`;
    };
    const sections = [...CONTENT_FORMS.map(([k, t]) => [k, t]), ['faq', 'Časté otázky']];
    if (!sections.some(([k]) => k === st.ctab)) st.ctab = 'home';
    const form = st.ctab === 'faq' ? `
      <form class="a-content d-form" data-key="faq">
        <div class="a-content-head"><h2>Časté otázky</h2><span class="muted small">${meta('faq')}</span></div>
        <div class="a-faq">${[...cur.faq.items, { q: '', a: '' }].map((it, i) => `
          <div class="a-faq-row"><label class="field"><span>Otázka ${i + 1}</span><input name="q" maxlength="200" value="${esc(it.q)}" ${it.q ? '' : 'placeholder="Nová otázka"'} /></label>
          <label class="field"><span>Odpověď</span><textarea name="a" rows="2" maxlength="1000">${esc(it.a)}</textarea></label></div>`).join('')}</div>
        <div class="a-form-actions"><span class="muted small">Novou otázku napiš do prázdného řádku. Otázku smažeš tak, že vymažeš její text.</span><button class="btn btn-grad">Uložit</button></div>
      </form>` : (() => {
      const [sec, title, fields] = CONTENT_FORMS.find(([k]) => k === st.ctab);
      return `<form class="a-content d-form" data-key="${sec}">
        <div class="a-content-head"><h2>${title}</h2><span class="muted small">${meta(sec)}</span></div>
        <div class="a-two">${fields.map((f) => field(sec, f)).join('')}</div>
        <div class="a-form-actions"><span class="muted small">${sec === 'photos' ? 'JPG, PNG nebo WebP do 5 MB. Nahrávej jen fotky, které smíte použít.' : 'Prázdné pole vrátí výchozí text.'}</span><button class="btn btn-grad">Uložit</button></div>
      </form>`;
    })();
    return `<section>
      ${pageHead('Obsah webu', 'Texty na webu Queero. Změny se projeví po obnovení stránky.', open)}
      <nav class="a-subnav" aria-label="Části webu">${sections.map(([k, t]) => `<button type="button" class="${st.ctab === k ? 'on' : ''}" data-a="ctab" data-k="${k}" aria-pressed="${st.ctab === k}">${t}${st.content.some((x) => x.key === k) ? '<i class="a-edited" title="Upravený text"></i>' : ''}</button>`).join('')}</nav>
      ${form}
      <p class="muted small a-foot-note">Slevy Queero+ na akce (−20 %, akce Queero −10 %) jsou zatím pevné.</p>
    </section>`;
  }

  /* ================= TESTOVÁNÍ ================= */
  function testingView() {
    if (st.testers === null) { load('testers', () => rpc('tester_list')); return pageHead('Testování') + loadingView('Načítám testovací účty…'); }
    const plan = st.account.plan;
    return `<section>
      ${pageHead('Testování', 'Vyzkoušej Queero očima člena a připrav si účty pro testy.')}
      <div class="a-test-grid">
        <div class="a-card">
          <h2>Můj tarif</h2>
          <p class="muted small">Přepni si tarif a vyzkoušej web i seznamku očima člena. Ostatních se to netýká.</p>
          <div class="a-seg">${Object.entries(PLANS).map(([k, l]) => `<button class="${plan === k ? 'on' : ''}" data-a="my-plan" data-k="${k}">${l}</button>`).join('')}</div>
        </div>
        <div class="a-card">
          <h2>Vyčistit moje data</h2>
          <p class="muted small">Smaže tvoje swipy, matche, tapy, zprávy a vstupenky, ať můžeš testovat znovu od začátku. Profil a fotky zůstanou.</p>
          <button class="btn btn-ghost a-danger" data-a="reset-me">Vyčistit moje data</button>
        </div>
        <form class="a-card d-form" id="aTestAcc">
          <h2>Testovací účet</h2>
          <p class="muted small">Účet, do kterého se dá přihlásit (např. pro test chatu mezi dvěma lidmi). Dostane profil a polohu v Praze.</p>
          <div class="a-two">
            <label class="field"><span>E-mail</span><input name="email" type="email" required placeholder="qa1@queero.test" /></label>
            <label class="field"><span>Heslo</span><input name="password" required minlength="8" placeholder="aspoň 8 znaků" /></label>
            <label class="field"><span>Jméno</span><input name="name" maxlength="30" placeholder="QA jedna" /></label>
            <label class="field"><span>Věk</span><input name="age" type="number" min="18" max="99" value="28" /></label>
          </div>
          <button class="btn btn-grad btn-sm">Vytvořit testovací účet</button>
        </form>
        <form class="a-card d-form" id="aDemo">
          <h2>Ukázkový profil</h2>
          <p class="muted small">Profil v seznamce, do kterého se přihlásit nejde. Lajkuje zpět a v chatu automaticky odpovídá.</p>
          <div class="a-two">
            <label class="field"><span>Jméno</span><input name="name" required maxlength="30" /></label>
            <label class="field"><span>Věk</span><input name="age" type="number" min="18" max="99" value="30" required /></label>
            <label class="field"><span>Pozice</span><select name="position"><option value="">Neuvedeno</option>${Object.entries(POSITIONS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
          </div>
          <fieldset class="a-check-chips"><legend>Hledá</legend>${Object.entries(LOOKING).map(([k, l]) => `<label><input type="checkbox" name="looking" value="${k}" ${k === 'date' ? 'checked' : ''}/><span>${l}</span></label>`).join('')}</fieldset>
          <label class="field"><span>O mně</span><input name="bio" maxlength="300" /></label>
          <button class="btn btn-grad btn-sm">Vytvořit ukázkový profil</button>
        </form>
      </div>
      <h2 class="a-group-title">Ukázkové a testovací účty <span class="muted">${st.testers.length}</span></h2>
      ${st.testers.length ? `<div class="a-table-wrap"><table class="a-table">
        <thead><tr><th>Typ</th><th>Jméno</th><th>E-mail</th><th>Věk</th><th>Vytvořen</th><th></th></tr></thead>
        <tbody>${st.testers.map((t) => `<tr>
          <td>${t.kind === 'demo' ? '<span class="a-pill">ukázkový</span>' : '<span class="a-pill plus">testovací</span>'}</td>
          <td><b>${esc(t.display_name || '–')}</b></td><td class="small">${esc(t.email || '–')}</td><td>${t.age ?? '–'}</td>
          <td class="small a-nowrap">${dmy(t.created_at)}</td>
          <td class="a-actions"><button class="btn btn-sm btn-ghost a-danger" data-a="tester-delete" data-id="${t.user_id}">Smazat</button></td>
        </tr>`).join('')}</tbody></table></div>` : emptyView('users', 'Zatím žádné testovací účty', 'Vytvoř je formuláři výše.')}
    </section>`;
  }

  /* ================= ZÁZNAM ZMĚN ================= */
  function auditView() {
    const search = searchForm('aASearch', st.aq, 'Osoba, akce nebo text', 'Hledat v záznamu', 'clear-audit-search');
    if (st.audit === null) { load('audit', () => rpc('admin_audit', { p_search: st.aq, p_limit: 300 })); return pageHead('Záznam změn', '', search) + loadingView('Načítám záznam…'); }
    const groups = [];
    for (const a of st.audit) {
      const label = dayLabel(a.at);
      if (groups.at(-1)?.label !== label) groups.push({ label, items: [] });
      groups.at(-1).items.push(a);
    }
    return `<section>
      ${pageHead('Záznam změn', 'Kdo, kdy a co v administraci změnil. Posledních 300 záznamů.', search)}
      ${groups.length ? groups.map((g) => `<section class="a-audit-group"><h2 class="a-group-title">${g.label}</h2><ol class="a-audit">${g.items.map((a) => `<li>
        <span class="a-person-avatar">${a.actor_email ? initial(a.actor_email) : I('refresh')}</span>
        <div class="a-audit-s"><p>${esc(a.summary)}</p><small>${esc(a.actor_email || 'Automaticky')}, ${hm(a.at)}</small>
          ${a.details && Object.keys(a.details).length ? `<details><summary>Podrobnosti</summary><pre>${esc(JSON.stringify(a.details, null, 2))}</pre></details>` : ''}</div>
      </li>`).join('')}</ol></section>`).join('')
        : emptyView('clock', st.aq ? 'Nic nenalezeno' : 'Zatím žádné změny', st.aq ? 'Zkus hledat jinak.' : '')}
    </section>`;
  }

  /* ---------- Načítání ---------- */
  const loading = {};
  async function load(key, fn) {
    if (loading[key]) return;
    const owner=st.session?.user?.id, token=Symbol(key);
    loading[key]=token;delete errors[key];
    try{const data=await fn();if(loading[key]===token&&owner===st.session?.user?.id)st[key]=data;}
    catch{if(loading[key]===token&&owner===st.session?.user?.id){errors[key]=true;st[key]=null;}}
    finally{if(loading[key]===token){delete loading[key];draw();}}
  }
  const reload = (...keys) => { keys.forEach(k=>{delete errors[k];delete loading[k];st[k]=null;});draw(); };

  /* ---------- Události ---------- */
  document.addEventListener('click', async (ev) => {
    const el = ev.target.closest('[data-a]');
    if (!el || !sb) return;
    const a = el.dataset.a, id = el.dataset.id;
    switch (a) {
      case 'close': closeModal(); break;
      case 'logout': await QCircle.push(sb,'off').catch(()=>{});await sb.auth.signOut(); break;
      case 'reload-stats': reload('stats','access','operations'); break;
      case 'reload-operations': reload('operations');break;
      case 'runtime-feature': {if(!can('admin')||el.disabled||!['voice','moments'].includes(id))break;el.disabled=true;try{await rpc('queero_admin_set_feature',{p_name:id,p_enabled:el.dataset.enabled==='true'});reload('operations');toast('Funkce aktualizována.');}catch{el.disabled=false;}break;}
      case 'nav-toggle': navOpen(!st.navOpen);break;
      case 'retry-section': if(el.dataset.key===sectionData[st.tab])reload(el.dataset.key);break;
      case 'clear-member-search': st.q='';reload('members');break;
      case 'edit-member': memberEditModal(id);break;
      case 'access-reload': if(can('admin'))reload('access'); break;
      case 'access-change': {
        if(!can('admin')||el.disabled)break;
        const closed=el.dataset.closed==='1';
        if(!closed&&!confirm('Opravdu umožnit veřejný přístup a nové registrace?'))break;
        el.disabled=true;
        try{st.access=await rpc('queero_admin_set_access',{p_closed:closed});toast(closed?'Queero je uzamčené.':'Queero je otevřené veřejnosti.');draw();}
        catch{el.disabled=false;}
        break;
      }
      case 'events-range': st.past = el.dataset.k === 'past'; reload('events'); break;
      case 'ctab': st.ctab = el.dataset.k; draw(); break;
      case 'clear-profile-search': st.pq = ''; reload('profiles'); break;
      case 'clear-audit-search': st.aq = ''; reload('audit'); break;
      case 'new-event': eventForm(); break;
      case 'edit-event': eventForm((st.events || []).find((x) => x.id === id)); break;
      case 'tickets': ticketsModal(id); break;
      case 'delete-event': {
        const e = (st.events || []).find((x) => x.id === id);
        const sold = e ? e.reserved + e.paid + e.checked_in : 0;
        if (!confirmTwice(el, sold ? `Smazat i ${sold} vstupenek?` : 'Opravdu smazat?')) break;
        const { error } = await sb.from('events').delete().eq('id', id);
        if (error) { toast(esc(errText(error))); break; }
        closeModal(); toast('Akce smazána'); reload('events', 'stats');
        break;
      }
      case 'member-number': memberNumberModal(id); break;
      case 'delete-user': {
        if (!confirmTwice(el, 'Opravdu smazat účet?')) break;
        try { await rpc('admin_delete_user', { p_user: id }); closeModal(); toast('Účet smazán'); reload('members', 'reports', 'profiles', 'stats'); } catch { /* toast */ }
        break;
      }
      case 'hide': {
        try { await rpc('admin_hide_profile', { p_user: id, p_hidden: el.dataset.hidden === '1' }); toast(el.dataset.hidden === '1' ? 'Profil skryt' : 'Profil zobrazen'); reload('reports', 'profiles'); } catch { /* toast */ }
        break;
      }
      case 'list-member': {
        try { await rpc('admin_set_listed', { p_user: id, p_listed: el.dataset.v === '1' }); toast(el.dataset.v === '1' ? `${I('check')} Přidáno do členů` : 'Odebráno z členů'); reload('profiles', 'members'); } catch { /* toast */ }
        break;
      }
      case 'verify': {
        try { await rpc('admin_set_verified', { p_user: id, p_verified: el.dataset.v === '1' }); toast(el.dataset.v === '1' ? `${I('check')} Profil ověřen` : 'Ověření zrušeno'); reload('profiles'); } catch { /* toast */ }
        break;
      }
      case 'remove-photo': {
        if (!confirmTwice(el, '?')) { el.title = 'Klikni znovu pro odebrání'; break; }
        const path = el.dataset.path;
        await sb.storage.from('photos').remove([path, window.QueeroPhotos.thumb(path)]);
        try { await rpc('admin_remove_photo', { p_user: id, p_path: path }); toast('Fotka odebrána'); reload('profiles'); } catch { /* toast */ }
        break;
      }
      case 'pfilter': st.pfilter = el.dataset.k; reload('profiles'); break;
      case 'reports-range': st.reportsAll = el.dataset.k === 'all'; reload('reports'); break;
      case 'my-plan': {
        try { await rpc('tester_set_my_plan', { p_plan: el.dataset.k }); await loadAccount(); toast(`Tvůj tarif: ${PLANS[el.dataset.k]}`); draw(); } catch { /* toast */ }
        break;
      }
      case 'reset-me': {
        if (!confirmTwice(el, 'Opravdu smazat moje swipy, zprávy a vstupenky?')) break;
        try {
          const r = await rpc('tester_reset_me');
          toast(`Vyčištěno: ${r.swipes} swipů, ${r.matches} matchů, ${r.messages} zpráv, ${r.tickets} vstupenek`);
          el.textContent = 'Vyčistit moje data'; delete el.dataset.confirm;
        } catch { /* toast */ }
        break;
      }
      case 'tester-delete': {
        if (!confirmTwice(el, 'Opravdu?')) break;
        try { await rpc('tester_delete', { p_user: id }); toast('Smazáno'); reload('testers', 'stats'); } catch { /* toast */ }
        break;
      }
    }
  });

  document.addEventListener('change', async (ev) => {
    const el = ev.target;
    if (el.dataset.a === 'tstatus') {
      try {
        await rpc('admin_set_ticket', { p_ticket: el.dataset.id, p_status: el.value });
        toast(`${I('check')} ${TSTATUS[el.value]}`);
        el.closest('tr').classList.toggle('is-off', el.value === 'cancelled');
        st.events = null;
      } catch { ticketsModal(el.dataset.event); }
    }
  });

  document.addEventListener('submit', async (ev) => {
    const f = ev.target;
    if (!sb) return;
    const known = ['aLogin', 'aEvent', 'aSearch', 'aPSearch', 'aASearch', 'aTestAcc', 'aDemo', 'aMemberNumber', 'aMemberNumberApply', 'aMemberEdit'];
    if (!known.includes(f.id) && !f.classList.contains('a-content') && !f.classList.contains('a-resolve')) return;
    ev.preventDefault();
    const fd = new FormData(f);
    const btn = f.querySelector('button.btn-grad, button.btn');
    if (f.id === 'aLogin') {
      if(btn?.disabled)return;
      if(btn)btn.disabled=true;
      try{
        const {error}=await sb.auth.signInWithPassword({email:String(fd.get('email')).trim().toLowerCase(),password:String(fd.get('password'))});
        if(error)throw error;
      }catch(error){const m=f.querySelector('.w-err');m.textContent=errText(error);m.hidden=false;}
      finally{if(btn)btn.disabled=false;}
      return;
    }
    if(f.id==='aMemberEdit'){
      const save=f.querySelector('button[type=submit]');
      if(!can('admin')||save?.disabled)return;
      if(save)save.disabled=true;
      const user=f.dataset.user, until=String(fd.get('plan_until')||'');
      try{
        await rpc('admin_set_member',{p_user:user,p_plan:String(fd.get('plan')),p_plan_until:until?new Date(until+'T23:59:59').toISOString():null,p_roles:fd.getAll('role')});
        closeModal();toast(`${I('check')} Změny uloženy`);
        if(user===st.account.user_id)await loadAccount();
        reload('members','stats','audit');
      }catch{if(save)save.disabled=false;}
      return;
    }
    if (f.id === 'aMemberNumber') {
      const n = Number(fd.get('number'));
      if (!Number.isSafeInteger(n) || n < 1 || n > 1000000000 || !can('admin')) return;
      if (btn) btn.disabled = true;
      try { await memberNumberPreview(f.dataset.id,n); } catch { if (btn) btn.disabled = false; }
      return;
    }
    if (f.id === 'aMemberNumberApply') {
      if (!can('admin') || btn?.disabled) return;
      if (btn) btn.disabled = true;
      try {
        await rpc('admin_member_number',{p_user:f.dataset.id,p_number:Number(f.dataset.number),p_apply:true,p_expected_old:Number(f.dataset.old),p_expected_occupant:f.dataset.occupant || null});
        closeModal(); toast('Členské číslo uloženo'); await loadAccount(); reload('members','audit');
      } catch { if (btn) btn.disabled = false; }
      return;
    }
    if (f.id === 'aSearch') { st.q = String(fd.get('q') || '').trim(); reload('members'); return; }
    if (f.id === 'aPSearch') { st.pq = String(fd.get('q') || '').trim(); reload('profiles'); return; }
    if (f.id === 'aASearch') { st.aq = String(fd.get('q') || '').trim(); reload('audit'); return; }
    if (f.classList.contains('a-resolve')) {
      try { await rpc('admin_resolve_report', { p_id: Number(f.dataset.id), p_resolution: String(fd.get('note') || '').trim() }); toast(`${I('check')} Vyřešeno`); reload('reports', 'stats'); } catch { /* toast */ }
      return;
    }
    if (f.classList.contains('a-content')) {
      const key = f.dataset.key;
      let value;
      if (key === 'faq') {
        const qs = fd.getAll('q'), as = fd.getAll('a');
        value = { items: qs.map((q, i) => ({ q: String(q).trim(), a: String(as[i] || '').trim() })).filter((x) => x.q && x.a) };
      } else if (key === 'photos') {
        btn.disabled = true;
        value = {};
        try {
          for (const [name, file] of fd.entries()) {
            if (name.startsWith('file_') || name.startsWith('remove_')) continue;
            const added = fd.get('file_' + name);
            value[name] = fd.get('remove_' + name) ? '' : String(file);
            if (!added?.size) continue;
            const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[added.type];
            if (!ext || added.size > 5242880) throw new Error('Fotka musí být JPG, PNG nebo WebP do 5 MB.');
            const path = `${name}-${Date.now()}.${ext}`;
            const { error } = await sb.storage.from('venues').upload(path, added, { contentType: added.type });
            if (error) throw error;
            value[name] = sb.storage.from('venues').getPublicUrl(path).data.publicUrl;
          }
        } catch (e) { toast(esc(e.message || 'Fotku se nepodařilo nahrát.')); btn.disabled = false; return; }
      } else {
        value = {};
        for (const [k, v] of fd.entries()) value[k] = f.querySelector(`[name=${k}]`).type === 'number' ? (v === '' ? null : Number(v)) : String(v).trim();
      }
      btn.disabled = true;
      try { await rpc('admin_set_content', { p_key: key, p_value: value }); toast(`${I('check')} Uloženo, na webu po obnovení`); reload('content'); } catch { btn.disabled = false; }
      return;
    }
    if (f.id === 'aTestAcc') {
      btn.disabled = true;
      try {
        await rpc('tester_create_account', { p_email: String(fd.get('email')).trim(), p_password: String(fd.get('password')), p_name: String(fd.get('name') || '').trim(), p_age: Number(fd.get('age') || 28) });
        toast(`${I('check')} Testovací účet vytvořen`); reload('testers', 'stats');
      } catch { btn.disabled = false; }
      return;
    }
    if (f.id === 'aDemo') {
      btn.disabled = true;
      try {
        await rpc('tester_create_demo', { p_name: String(fd.get('name')).trim(), p_age: Number(fd.get('age')), p_bio: String(fd.get('bio') || ''),
          p_position: fd.get('position') || null, p_tribes: [], p_looking: fd.getAll('looking'), p_tags: [] });
        toast(`${I('check')} Ukázkový profil vytvořen`); reload('testers', 'stats');
      } catch { btn.disabled = false; }
      return;
    }
    if (f.id === 'aEvent') {
      const err = f.querySelector('.w-err');
      const row = {
        title: String(fd.get('title')).trim(), venue: fd.get('venue'), category: String(fd.get('category')).trim() || 'Party',
        description: String(fd.get('description') || '').trim(),
        starts_at: fromLocalInput(fd.get('starts_at')), ends_at: fromLocalInput(fd.get('ends_at')),
        price_czk: Number(fd.get('price_czk') || 0), capacity: fd.get('capacity') ? Number(fd.get('capacity')) : null,
        members_only: !!fd.get('members_only'), priority_until: fromLocalInput(fd.get('priority_until')), published: !!fd.get('published'),
      };
      if (row.ends_at && row.ends_at <= row.starts_at) { err.textContent = 'Konec musí být po začátku.'; err.hidden = false; return; }
      if (row.priority_until && row.priority_until >= row.starts_at) { err.textContent = 'Přednost pro členy musí skončit před začátkem akce.'; err.hidden = false; return; }
      // Vstupenky se přes Queero prodávají jen do klubů, jinde se platí na místě.
      if (!['heaven', 'pitch', 'friends', 'nexo'].includes(row.venue)) row.bookable = false;
      const q = f.dataset.id ? sb.from('events').update(row).eq('id', f.dataset.id) : sb.from('events').insert(row);
      const { error } = await q;
      if (error) { err.textContent = errText(error); err.hidden = false; return; }
      closeModal(); toast(`${I('check')} ${f.dataset.id ? 'Akce uložena' : 'Akce vytvořena'}`);
      reload('events', 'stats');
    }
  });

  // Sekce se přepínají bez nových záznamů v historii prohlížeče, takže Zpět vede rovnou ven z administrace.
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest('a[href^="#"]');
    if (!a || ev.defaultPrevented || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
    const tab = a.getAttribute('href').slice(1);
    if (!TABS.some((t) => t[0] === tab)) return;
    ev.preventDefault();
    if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
    st.tab = tab; navOpen(false); closeModal(); draw(); window.scrollTo(0, 0);
  });
  document.addEventListener('keydown', (ev) => { if (ev.key !== 'Escape') return; if ($('#modal.open')) closeModal(); else if (st.navOpen) navOpen(false); });
  $('#tabs').addEventListener('click',ev=>{if(ev.target.closest('a'))navOpen(false);});
  window.addEventListener('hashchange', () => { st.tab = (location.hash || '').slice(1); navOpen(false);closeModal();draw();window.scrollTo(0,0); });

  /* ---------- Start ---------- */
  async function loadAccount() {
    const user=st.session?.user;
    if(!user){st.account=null;return;}
    try{
      const {data,error}=await sb.rpc('my_account');
      if(st.session?.user?.id!==user.id)return;
      if(error)toast(esc(errText(error)));
      st.account=!error&&data?.[0]?data[0]:{email:user.email,roles:[]};
    }catch{if(st.session?.user?.id===user.id)st.account={email:user.email,roles:[]};}
  }
  async function boot() {
    draw();
    if(!sb){st.ready=true;return;}
    try{const {data}=await sb.auth.getSession();st.session=data.session;}
    catch{st.session=null;}
    window.QueeroPhotos.session(sb,st.session?.user?.id||null);
    await loadAccount();
    st.ready=true;draw();
    sb.auth.onAuthStateChange((event,session)=>{
      if(event==='INITIAL_SESSION')return;
      const changed=(session?.user?.id||null)!==(st.session?.user?.id||null);
      st.session=session;
      window.QueeroPhotos.session(sb,session?.user?.id||null);
      if(!changed)return;
      Object.keys(loading).forEach(k=>delete loading[k]);
      Object.keys(errors).forEach(k=>delete errors[k]);
      Object.assign(st,{support:null,stats:null,operations:null,events:null,members:null,profiles:null,reports:null,content:null,biz:null,testers:null,audit:null,access:null,account:null,navOpen:false,imports:undefined});
      closeModal();draw();
      setTimeout(async()=>{await loadAccount();draw();},0);
    });
  }
  boot();
})();
