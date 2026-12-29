// The loading screen of index.html, from the first line of the game to its first picture.
const el = (id) => document.getElementById(id);

/** Let the browser draw what is on the page. A page out of sight draws nothing, and goes on all the same. */
export const breathe = () => new Promise((go) => {
  const late = setTimeout(go, 60);
  globalThis.requestAnimationFrame?.(() => setTimeout(() => { clearTimeout(late); go(); }));
});

/** What is being made now, and how much is done: 0..1. */
export async function loading(text, share) {
  if (el('loading')) {
    el('loading-text').textContent = text;
    el('loading-bar').style.transform = `scaleX(${share})`;
    el('loading').setAttribute('aria-valuenow', Math.round(share * 100));
  }
  await breathe();
}

/** Run a builder that pauses between its parts: a generator that yields what comes next, and how far along it is. */
export async function inParts(steps, from, to) {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
    await loading(value[0], from + (to - from) * value[1]);
  }
}

/** Everything is there: show the menu. */
export function loaded() {
  const screen = el('loading');
  if (!screen) return;
  document.documentElement.classList.remove('loading');
  screen.classList.add('done');
  setTimeout(() => screen.remove(), 450); // once it has faded
}
