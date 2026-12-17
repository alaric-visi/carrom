// Applies the saved colour theme ('light', 'dark' or 'system') before the page first paints.
// Kept as a separate classic script, not inline, so the Content Security
// Policy can forbid inline scripts entirely.
(function () {
  try {
    var saved = localStorage.getItem('carrom-theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (saved === 'dark' || (saved !== 'light' && prefersDark)) {
      document.documentElement.classList.add('dark');
    }
  } catch {
    // Storage can be blocked (private mode, strict settings); fall back to light.
  }
})();
