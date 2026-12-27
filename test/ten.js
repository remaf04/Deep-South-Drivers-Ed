// For tests that drive a route through traffic: the others keep to the first ten vehicles, so that the same seed brings
// the same traffic, however many there are in vehicles.config.js.
import { DRIVEN } from '../src/garage.js';

export const TEN = ['ford-f150', 'chevrolet-silverado-1500', 'ram-1500', 'toyota-camry', 'honda-civic', 'honda-accord', 'toyota-corolla', 'toyota-rav4', 'honda-cr-v', 'chevrolet-equinox'];
DRIVEN.splice(0, Infinity, ...DRIVEN.filter((v) => TEN.includes(v.slug)));
