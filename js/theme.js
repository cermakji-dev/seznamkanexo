/* Apply the cached appearance before the first paint. Account syncing lives in dating.js. */
(() => {
  const values = ['light', 'dark', 'color'];
  const key = 'nexo-appearance';
  const colors = { dark: '#101012', light: '#f7f5f2', color: '#fff1ed' };
  const valid = value => values.includes(value);
  let current = 'dark';
  function apply(value) {
    if (!valid(value)) return false;
    current = value;
    document.documentElement.dataset.nexoTheme = value;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = colors[value];
    try { localStorage.setItem(key, value); } catch {}
    document.querySelectorAll('[data-d="appearance"]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.theme === value)));
    return true;
  }
  try { const saved = localStorage.getItem(key); if (valid(saved)) current = saved; } catch {}
  window.NexoTheme = Object.freeze({ valid, apply, get: () => current });
  apply(current);
})();
