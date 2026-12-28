// The yellow marks on the windshield that a tip talks about: thin strips that, from the driver's eye, lie on a spot of
// the road. src/aims.js says which spots.
import * as THREE from 'three';
import { marks } from './aims.js';
import { EYE } from './cabin.js';
import { CAR } from './garage.js';

const AWAY = 0.9; // m from the eye
const THICK = 0.0045; // m

export class SightMarks {
  constructor() {
    this.root = new THREE.Group(); // goes into the car, from the ground up
    const strip = (color, opacity, order) => { const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, fog: false, toneMapped: false, depthWrite: false, side: THREE.DoubleSide }); m.order = order; return m; };
    this.materials = [strip('#1a1400', 0.55, 6), strip('#ffd92e', 0.95, 7)];
    this.all = Object.fromEntries(['tail', 'line', 'left', 'right'].map((name) => {
      const group = new THREE.Group();
      for (const material of this.materials) {
        const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
        mesh.renderOrder = material.order;
        group.add(mesh);
      }
      group.visible = false;
      this.root.add(group);
      return [name, group];
    }));
    this.fit();
  }

  /** For the vehicle in use. */
  fit() {
    const eye = new THREE.Vector3(EYE.x, EYE.y + CAR.rideHeight, EYE.z);
    for (const [name, [from, to]] of Object.entries(marks())) {
      const ends = [from, to].map(([x, z]) => new THREE.Vector3(x, 0, z).sub(eye).normalize().multiplyScalar(AWAY));
      const line = ends[1].clone().sub(ends[0]);
      const across = line.clone().normalize().cross(ends[0].clone().add(ends[1]).normalize());
      this.all[name].children.forEach((mesh, i) => {
        const [w, more] = i ? [THICK / 2, 0] : [THICK, THICK / 2]; // a dark edge round the yellow
        const out = line.clone().normalize().multiplyScalar(more);
        const [a, b] = [ends[0].clone().sub(out), ends[1].clone().add(out)];
        const p = [a.clone().addScaledVector(across, w), a.clone().addScaledVector(across, -w), b.clone().addScaledVector(across, w), b.clone().addScaledVector(across, -w)];
        mesh.geometry.dispose();
        mesh.geometry = new THREE.BufferGeometry().setFromPoints(p.map((v) => v.add(eye)));
        mesh.geometry.setIndex([0, 1, 2, 2, 1, 3]);
      });
    }
  }

  show(names = []) { for (const [name, group] of Object.entries(this.all)) group.visible = names.includes(name); }
}
