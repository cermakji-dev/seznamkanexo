/* Staff shortcuts are presentation only. Every destination enforces its own DB roles. */
(() => {
  'use strict';
  function access(account) {
    const roles = new Set(Array.isArray(account?.roles) ? account.roles : []);
    if (account?.is_admin === true) roles.add('admin');
    return {
      admin: ['admin','moderator','tester'].some((role) => roles.has(role)),
      door: ['admin','tester','door'].some((role) => roles.has(role)),
    };
  }
  // Poslední známá práva přihlášeného uživatele: lišta je hned na místě a po načtení účtu neposkočí.
  const KEY = 'nexo-staff';
  function sessionUser() {
    try {
      for (const key of Object.keys(localStorage)) {
        if (!/^sb-.+-auth-token$/.test(key)) continue;
        const value = JSON.parse(localStorage.getItem(key));
        return value?.user?.id || value?.currentSession?.user?.id || null;
      }
    } catch {}
    return null;
  }
  function remember(account, permissions) {
    try {
      const user = account?.user_id || sessionUser();
      if (account && user) localStorage.setItem(KEY, JSON.stringify({ user, ...permissions }));
      else localStorage.removeItem(KEY);
    } catch {}
  }
  function cached() {
    try {
      const c = JSON.parse(localStorage.getItem(KEY) || 'null');
      return c && c.user && c.user === sessionUser() ? c : null;
    } catch { return null; }
  }
  function update(account) {
    const permissions = access(account);
    remember(account, permissions);
    paint(permissions);
  }
  function paint(permissions) {
    const nav = document.getElementById('staffNav');
    if (!nav) return;
    nav.querySelectorAll('[data-staff-role]').forEach((link) => {
      link.hidden = !permissions[link.dataset.staffRole];
      const icon = link.querySelector('.staff-icon');
      if (icon && !icon.firstChild && window.ICONS) icon.innerHTML = window.ICONS(link.dataset.staffRole === 'admin' ? 'shield' : 'qr');
    });
    nav.hidden = !permissions.admin && !permissions.door;
  }
  const early = cached();
  if (early) paint(early);
  window.NexoStaffNav = Object.freeze({access,update,sessionUser});
})();
