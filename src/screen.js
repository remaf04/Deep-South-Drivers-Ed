// The size of the screen that the picture has to fill. A game opened from the Home Screen of an iPhone is sometimes told a
// height that is short by the status bar, and the page's own background shows below it. The picture then reaches down over
// that strip. Buttons and menus stay within the height it was told, where a touch is sure to arrive.

const MOST = 80; // px: no status bar is taller

/** How much is missing at the bottom, px. told: the window's size; real: the screen's, as an iPhone gives it: held upright. */
export function shortfall(installed, told, real) {
  if (!installed || told.width > told.height || Math.abs(told.width - real.width) > 1) return 0;
  const gap = real.height - told.height;
  return gap > 0 && gap <= MOST ? gap : 0;
}

export const picture = { width: 0, height: 0 };

/** Measures again, for the canvas and for style.css. */
export function measure() {
  const gap = shortfall(navigator.standalone === true, { width: innerWidth, height: innerHeight }, screen);
  Object.assign(picture, { width: innerWidth, height: innerHeight + gap });
  document.documentElement.style.setProperty('--below', `${gap}px`);
}
