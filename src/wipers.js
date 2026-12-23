// How far a pair of windshield wipers may swing. Pure geometry, in metres on the glass:
// x to the car's right from its middle, y up from the bottom edge.

export const PIVOT_Y = 0.03;
const EDGE = 0.04; // m of glass left clear at the pillars and the top
const STEP = 0.01; // rad

/** Is a point on the glass and clear of its edges? glass: { foot, head, tall }: half widths and height. */
export function onGlass({ foot, head, tall }, x, y) {
  return y >= 0 && y <= tall - EDGE && Math.abs(x) <= foot + ((head - foot) * y) / tall - EDGE;
}

/** The angle to swing up to from rest, up to most, before the tip of either blade would leave the glass. */
export function swingLimit(glass, { pivots, reach, rest, most }) {
  let angle = rest;
  const fits = (a) => pivots.every((x) => onGlass(glass, x + reach * Math.cos(a), PIVOT_Y + reach * Math.sin(a)));
  while (angle + STEP <= most && fits(angle + STEP)) angle += STEP;
  return angle;
}

/** The driver's windshield: between the pillars, and as high as the header. */
export const DRIVER_WIPERS = { glass: { foot: 0.79, head: 0.68, tall: 0.885 }, pivots: [-0.5, 0.1], reach: 0.6, rest: 0.01, most: 1.85 };
/** The same car from outside. */
export const OUTSIDE_WIPERS = { glass: { foot: 0.74, head: 0.74, tall: 0.95 }, pivots: [-0.52, 0.06], reach: 0.54, rest: 0.06, most: 1.75 };
