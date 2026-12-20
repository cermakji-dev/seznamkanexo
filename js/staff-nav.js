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
  function update(account) {
    const nav = document.getElementById('staffNav');
    if (!nav) return;
    const permissions = access(account);
    nav.querySelectorAll('[data-staff-role]').forEach((link) => {
      link.hidden = !permissions[link.dataset.staffRole];
      const icon = link.querySelector('.staff-icon');
      if (icon && !icon.firstChild && window.ICONS) icon.innerHTML = window.ICONS(link.dataset.staffRole === 'admin' ? 'shield' : 'qr');
    });
    nav.hidden = !permissions.admin && !permissions.door;
  }
  window.NexoStaffNav = Object.freeze({access,update});
})();
