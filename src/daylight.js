// The times of day to drive at: where the sun stands and what color everything takes from it. Pure data.
// Colors as the light adds up, before the tone mapping. fog: the haze on the horizon, near and far in m; blues: the sky straight up
// and halfway down; hues: light from above, from the ground and from the sun; shine: how strongly the sky shows in things.
export const TIMES = {
  morning: {
    name: 'Morning', night: false, low: true, way: [88, 31, 34], fog: '#e4d3c0', near: 110, far: 860, sun: 2.7, sky: 1.2, exposure: 1.08, shine: 1, bright: 0.55,
    blues: ['#2c67ab', '#a3bfd6'], hues: ['#cddcf6', '#85795a', '#ffd09a'], glare: '#ffc98a', clouds: '#fff0e0',
  },
  noon: {
    name: 'Noon', night: false, low: false, way: [-60, 85, 45], fog: '#d9dccf', near: 170, far: 910, sun: 3.1, sky: 1.45, exposure: 1.06, shine: 1, bright: 0.62,
    blues: ['#1d62ad', '#7fb4dc'], hues: ['#cfe4ff', '#86825c', '#ffeccb'], glare: '#ffdca0', clouds: '#ffffff',
  },
  evening: {
    name: 'Evening', night: false, low: true, way: [-88, 25, 38], fog: '#e2b28c', near: 120, far: 880, sun: 2.6, sky: 1.05, exposure: 1.1, shine: 1, bright: 0.48,
    blues: ['#2f5490', '#b9a0ae'], hues: ['#c3c8ea', '#80694e', '#ffb06a'], glare: '#ff9c50', clouds: '#ffd9bd',
  },
  night: { name: 'Night', night: true, low: false, fog: '#0c1526', near: 60, far: 700, sun: 0.75, sky: 0.42, exposure: 1.6, shine: 1, bright: 1, blues: ['#040813', '#070e1d'] },
};
export const HOURS = Object.keys(TIMES);
export const nextHour = (id) => HOURS[(HOURS.indexOf(id) + 1) % HOURS.length];
