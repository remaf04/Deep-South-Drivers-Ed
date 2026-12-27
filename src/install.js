// The installable app: offline copy, automatic updates and the menu's install button.
const CHECK_EVERY = 60 * 60 * 1000; // ms between looks for a new version

/** isDriving: () => boolean, so that an update never interrupts a test. */
export function setUpInstall({ isDriving }) {
  // Only on the published site: not while developing, nor in a copy packed into a single file.
  if (!import.meta.env.PROD || !document.querySelector('link[rel="manifest"]') || !('serviceWorker' in navigator)) return;
  keepUpdated(isDriving);
  offerInstall();
}

/** A car model that arrived before the offline copy was there: ask for it once more then, so that it is kept too. */
export function keepModel(url) {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || navigator.serviceWorker.controller) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => { fetch(url).catch(() => {}); }, { once: true });
}

async function keepUpdated(isDriving) {
  let registration;
  try {
    registration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
  } catch { return; } // private windows may refuse; the game still plays online
  // Change over while the app is out of sight and no test is under way.
  let asked = false;
  const change = () => {
    if (!registration.waiting || !document.hidden || isDriving()) return;
    asked = true;
    registration.waiting.postMessage('update');
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (asked && !isDriving()) location.reload();
    asked = false;
  });
  let checked = Date.now();
  document.addEventListener('visibilitychange', () => {
    change();
    if (document.hidden || Date.now() - checked < CHECK_EVERY) return;
    checked = Date.now();
    registration.update().catch(() => {}); // offline
  });
}

function offerInstall() {
  const button = document.getElementById('install');
  const help = document.getElementById('install-help');
  const installed = ['standalone', 'fullscreen'].some((mode) => matchMedia(`(display-mode: ${mode})`).matches) || navigator.standalone;
  if (installed) return;
  // iPhones and iPads have no install prompt, only the Share menu.
  help.hidden = !(navigator.standalone === false && navigator.maxTouchPoints > 1);
  let prompt = null;
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    prompt = e;
    button.hidden = false;
  });
  button.addEventListener('click', () => {
    button.hidden = true; // each prompt works once
    prompt?.prompt();
    prompt = null;
  });
  addEventListener('appinstalled', () => { button.hidden = true; });
}
