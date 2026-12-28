// A vehicle's measures and outlines from the game, for the Python scripts: made/<id>/measures.json. node measures.mjs id
import { mkdirSync, writeFileSync } from 'node:fs';
import { vehicleOf } from '../../src/garage.js';
import { outlineOf } from '../../src/looks.js';

const v = vehicleOf(process.argv[2]);
const { length, width, height, wheelbase, wheelRadius, track, axle, front, half, id } = v;
const into = new URL(`made/${id}/`, import.meta.url);
mkdirSync(into, { recursive: true });
writeFileSync(new URL('measures.json', into), JSON.stringify({ v: { length, width, height, wheelbase, wheelRadius, track, axle, front, half, id, kind: v.class }, o: outlineOf(v) }));
