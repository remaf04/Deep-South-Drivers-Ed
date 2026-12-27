// What the parts of a car model are, by the names that modelers give them. Pure text, no rendering.
// Names come from many tools: WheelFL_tires, wheel_fl, front_left, lights_brakes_glows, bone_caliper_BL_cargo, windiws.

/** 'WheelFL_tires' -> 'wheel_fl_tires', so that words can be told apart. */
export const words = (name = '') => name
  .replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/([A-Z])([A-Z][a-z])/g, '$1_$2')
  .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/_?\d+(?=_|$)/g, '').replace(/^_|_$/g, '');

const word = (list) => new RegExp(`(?:^|_)(?:${list})(?=_|$)`);
const PARTS = '(?:wheels?|tires?|tyres?|rims?|hubs?|calipers?|callipers?|brakes?|dis[ck]s?)';
const CORNERS = [
  [new RegExp('(?:^|_)(front|rear|back|fr?ont)_?(left|right|l|r)(?=_|$)'), 1, 2],
  [new RegExp('(?:^|_)(left|right)_?(front|rear|back)(?=_|$)'), 2, 1],
  [new RegExp(`(?:^|_|${PARTS})([frb])_?([lr])(?=_|$)`), 1, 2],
  [new RegExp(`(?:^|_|${PARTS})([lr])_?([fb])(?=_|$)`), 2, 1],
  [new RegExp('(?:^|_)(l)_?(r)(?=_|$)'), 2, 1], // LR: left rear
];

/** Which wheel a name belongs to: 0 front left, 1 front right, 2 rear left, 3 rear right, or null. */
export function cornerOf(name) {
  const text = words(name);
  for (const [pattern, end, side] of CORNERS) {
    const found = pattern.exec(text);
    if (found) return (found[end][0] === 'f' ? 0 : 2) + (found[side][0] === 'r' ? 1 : 0);
  }
  return null;
}

const CALIPER = /call?iper|pastilla/;
const WHEEL = new RegExp(`${word('(?:alloy|spare)?wheels?[a-z]?|tires?|tyres?|rims?|wheel[a-z]*(?:tire|tyre|rim)|hubcaps?').source}|(?:^|_)(?:wheel|tire|tyre|rim)[frb][lr](?=_|$)`);
const NOT_WHEEL = /steer|spare|arch|house|housing|well|liner|fender|cover_?spare/;
const INTERIOR = /interior|(?:^|_)(?:int|seats?|dash(?:board)?|steering|cockpit|carpet|leather|pedals?|console|gauges?|headrests?|floor|sw)(?=_|$)|seat_?belt/;
const BODYWORK = /door|window|glass|light|lamp|seat|mirror|fender|bumper|panel|handle|wiper|glow|vent/;

/**
 * What a part is: 'caliper', 'wheel', 'interior' or null for bodywork. names: its own name first, then those of what it
 * hangs in, then its material's. A bare front_left is a wheel unless a name speaks of a door or the like.
 */
export function kindOf(names) {
  const all = names.map(words);
  if (all.some((n) => CALIPER.test(n))) return 'caliper';
  if (all.some((n) => INTERIOR.test(n))) return 'interior';
  if (all.some((n) => WHEEL.test(n) && !NOT_WHEEL.test(n))) return 'wheel';
  if (all.some((n) => /^(front|rear|back)_(left|right)$|^[frb][lr]$/.test(n)) && !all.some((n) => BODYWORK.test(n))) return 'wheel';
  return null;
}

/** 'windiws' is how some files spell it. */
const GLASS = /wind(?:ow|iw|sh[ie]+ld|screen)|win_?sh[ie]+ld|glass|wwindow/;
export const isGlass = (material, { transmission = 0 } = {}) => transmission > 0 || GLASS.test(words(material));

const LIGHT = /light|lamp|glow|(?:^|_)leds?(?=_|$)|blinker|indicator|(?:^|_)drl(?=_|$)/;
const LIGHTS = [
  ['brake', /brakes?|stop/],
  ['reverse', /revers|back_?up/],
  ['turn', /turn|blink|indicator|signal|orange|amber|yellow/],
  ['tail', /position|tail|parking|running|(?:^|_)(?:rear|red|r)_|red_?(?:light|lamp)/],
  ['head', /head|front|low_?beam|high_?beam|drl|fog/],
  ['tail', /back|glow/],
];

/** What a light is for: 'brake', 'reverse', 'turn', 'tail', 'head', 'light' if its name doesn't say, or null for no light. */
export function lightOf(names) {
  const all = names.map(words).filter((n) => LIGHT.test(n) && !/black|(?:^|_)(?:light|lamp)_(?:gr[ea]y|blue|brown|metal)(?=_|$)/.test(n));
  for (const n of all) for (const [role, pattern] of LIGHTS) if (pattern.test(n)) return role;
  return all.length ? 'light' : null;
}

/** 1 for something that is at the front of a car, -1 for the back, 0 if the names don't say. For finding out which way it faces. */
export function endOf(names) {
  const all = names.map(words);
  if (all.some((n) => /head_?(?:light|lamp)|grill|(?:^|_)(?:hood|bonnet|engine|dash(?:board)?|steering|steer)(?=_|$)|front_?(?:light|lamp|bumper)/.test(n))) return 1;
  if (all.some((n) => /tail_?(?:light|lamp|gate)|trunk|exhaust|muffler|tail_?pipe|red_?(?:glass|light|lamp)|(?:^|_)r_(?:lights?|glass)|rear_?(?:light|lamp|bumper|window)|lights?_(?:brake|revers)/.test(n))) return -1;
  return 0;
}
