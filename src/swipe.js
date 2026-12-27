// Menus and cards scroll wherever a finger starts: also on the tabs, on the bar below a list or in the margin beside it,
// where the browser finds nothing to scroll by itself.

const SLOP = 8; // px before it is a swipe and not a tap
const canScroll = (e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY);

/** What the browser would scroll from here, or null. */
function native(from, top) {
  for (let e = from; e; e = e.parentElement) { if (canScroll(e)) return e; if (e === top) return null; }
  return null;
}

export function setUpSwipes() {
  let swipe = null; // { id, list, x, y, last, time, speed, moving }
  let gliding = 0;
  const glide = (list, speed, before) => {
    gliding = requestAnimationFrame((now) => {
      const dt = Math.min(50, now - before);
      list.scrollTop += speed * dt;
      const left = speed * Math.exp(-dt / 325);
      if (Math.abs(left) > 0.02) glide(list, left, now);
    });
  };
  addEventListener('touchstart', (e) => {
    cancelAnimationFrame(gliding);
    swipe = null;
    const top = e.target.closest?.('.overlay');
    if (!top || e.touches.length > 1 || e.target.matches('[type="range"]') || native(e.target, top)) return;
    const list = [...top.querySelectorAll('*')].find((o) => o.clientHeight && canScroll(o));
    if (!list) return;
    const [{ identifier: id, clientX: x, clientY: y }] = e.changedTouches;
    swipe = { id, list, x, y, last: y, time: e.timeStamp, speed: 0, moving: false };
  }, { passive: true });
  addEventListener('touchmove', (e) => {
    const touch = swipe && [...e.changedTouches].find((t) => t.identifier === swipe.id);
    if (!touch) return;
    const [dx, dy] = [touch.clientX - swipe.x, touch.clientY - swipe.y];
    if (!swipe.moving) {
      if (Math.hypot(dx, dy) < SLOP) return;
      if (Math.abs(dx) > Math.abs(dy)) { swipe = null; return; }
      swipe.moving = true;
    }
    const by = swipe.last - touch.clientY;
    swipe.list.scrollTop += by;
    swipe.speed = swipe.speed * 0.4 + (by / Math.max(1, e.timeStamp - swipe.time)) * 0.6;
    swipe.last = touch.clientY;
    swipe.time = e.timeStamp;
  }, { passive: true });
  addEventListener('touchend', (e) => {
    if (swipe?.moving && e.timeStamp - swipe.time < 60 && Math.abs(swipe.speed) > 0.1) glide(swipe.list, swipe.speed, performance.now());
    swipe = null;
  }, { passive: true });
  addEventListener('touchcancel', () => { swipe = null; }, { passive: true });
}
