// Runs before first paint, so the page never flashes the wrong theme.
(() => {
  const theme = localStorage.getItem('wiki:theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
})();
