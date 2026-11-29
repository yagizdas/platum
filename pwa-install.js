'use strict';
(() => {
  // Remove the old install-hint counter; installation does not require visit tracking.
  try {localStorage.removeItem('plato-visit-count');localStorage.removeItem('plato-ios-install-dismissed');sessionStorage.removeItem('plato-visit-counted');}catch(_){}
  if ('serviceWorker' in navigator) {
    addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js'));
  }
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (standalone) return;
  // The browser's own install command remains available through its menu.
  addEventListener('beforeinstallprompt',event=>event.preventDefault());
})();
