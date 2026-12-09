/* 明暗主题：默认浅色，选择记在 localStorage */
(function () {
  var KEY = 'harmonica-theme';
  var root = document.documentElement;

  function apply(theme) {
    var dark = theme === 'dark';
    root.dataset.theme = dark ? 'dark' : 'light';
    var btn = document.getElementById('themeBtn');
    if (btn) {
      btn.textContent = dark ? '☀ 浅色' : '🌙 深色';
      btn.setAttribute('aria-label', dark ? '切换到浅色主题' : '切换到深色主题');
      btn.title = dark ? '切换到浅色主题' : '切换到深色主题';
    }
    try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch (e) { /* 无痕模式 */ }
  }

  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* ignore */ }
  apply(saved === 'dark' ? 'dark' : 'light');

  function bind() {
    var btn = document.getElementById('themeBtn');
    if (!btn) return;
    apply(root.dataset.theme);
    btn.addEventListener('click', function () {
      apply(root.dataset.theme === 'dark' ? 'light' : 'dark');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();

  window.HarmonicaTheme = { apply: apply };
})();
