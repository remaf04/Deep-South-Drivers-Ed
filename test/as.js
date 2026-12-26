// Loaded before the tests to run them in another vehicle: VEHICLE=ford-f150 node --import ./test/as.js --test
import { useVehicle, vehicleOf } from '../src/garage.js';

const slug = process.env.VEHICLE;
if (slug) {
  if (!vehicleOf(slug)) throw new Error(`No such vehicle: ${slug}`);
  useVehicle(slug);
}
