// Every vehicle ready to be drawn before the first drive, so that none has to be put together when it comes up the road.
import { VEHICLES } from './garage.js';
import { fetchSculpted } from './sculpted.js';
import { LOOKS, useSculpted, wholeOf } from './vehicles.js';

const PATIENCE = 4000; // ms: with a slower connection the drawn bodies stand in, and the sculpted ones take over as they arrive

/**
 * Starts to fetch the sculpted bodies, first's before the others. Returns make(tell): it waits for them, but not for long,
 * and then puts together those that are there. tell(share) is awaited after each, 0..1.
 */
export function readyBodies(first, { fetch = fetchSculpted, use = useSculpted, patience = PATIENCE } = {}) {
  const there = new Set();
  const slugs = [first, ...VEHICLES.map((v) => v.slug).filter((slug) => slug !== first)];
  const all = Promise.allSettled(slugs.map((slug) => Promise.resolve(fetch(slug)).then(() => there.add(slug))));
  return async (tell = () => {}) => {
    let late;
    await Promise.race([all, new Promise((go) => { late = setTimeout(go, patience); })]);
    clearTimeout(late);
    for (const look of LOOKS) wholeOf('truck', look);
    const list = slugs.filter((slug) => there.has(slug));
    for (const [i, slug] of list.entries()) {
      await use(slug);
      await tell((i + 1) / list.length);
    }
    return list;
  };
}
