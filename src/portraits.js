// Pictures of the ten vehicles for the menu, taken with the game's own models and sky, one per frame.
import * as THREE from 'three';
import { VEHICLES, vehicleOf } from './garage.js';
import { lenswork, paintwork, shade, shadePlane, trimwork } from './surfaces.js';
import { buildModel } from './vehicles.js';

const SIZE = [300, 132]; // px
const COLORS = ['#971d22', '#b9bdc1', '#1f3c6b', '#f2f2ee', '#454b51'];
const BACKDROP = '#c9d8d6';

export class Portraits {
  /** onPicture(slug, canvas) is told of each one. */
  constructor(renderer, onPicture) { Object.assign(this, { renderer, onPicture, left: [], taken: 0 }); }

  /** A vehicle whose body is ready for its picture. */
  add(slug) { this.left.push(vehicleOf(slug)); }

  /** Take the next one, if any is missing, just before a frame is drawn over it. sky: the picture that shows in the paint. */
  update(sky) {
    const v = this.left.shift();
    if (!v || !sky) { if (v) this.left.unshift(v); return; }
    const { renderer } = this;
    this.set ??= this.build();
    const { scene, camera, trim, ground } = this.set;
    const model = buildModel(v);
    const paint = paintwork(COLORS[(VEHICLES.indexOf(v) + 1) % COLORS.length]);
    const meshes = [[model.shell, paint], ...['fixed', 'head', 'brake', 'left', 'right'].map((k) => [model[k], trim]), [model.cover, lenswork()]].map(([g, m]) => new THREE.Mesh(g, m));
    scene.add(...meshes);
    scene.environment = sky;
    ground.scale.set(v.length * 1.12, 1, v.width * 1.25);
    const ratio = renderer.getPixelRatio();
    const [w, h] = SIZE.map((n) => n / ratio);
    const full = renderer.getSize(new THREE.Vector2());
    const { toneMappingExposure: exposure } = renderer;
    const { autoUpdate } = renderer.shadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMappingExposure = 1.05;
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, w, h);
    renderer.setViewport(0, 0, w, h);
    renderer.render(scene, camera);
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = SIZE;
    const { domElement } = renderer;
    canvas.getContext('2d').drawImage(domElement, 0, domElement.height - SIZE[1], ...SIZE, 0, 0, ...SIZE);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, full.x, full.y);
    renderer.toneMappingExposure = exposure;
    renderer.shadowMap.autoUpdate = autoUpdate;
    scene.remove(...meshes);
    paint.dispose();
    this.onPicture(v.slug, canvas);
    this.taken++;
    if (!this.left.length) this.set = null;
  }

  build() {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BACKDROP);
    const sun = new THREE.DirectionalLight('#fff1d6', 2.6);
    sun.position.set(3, 7, 5);
    scene.add(sun, new THREE.HemisphereLight('#cfe4ff', '#86825c', 1.3));
    const ground = new THREE.Mesh(shadePlane(1, 1), shade());
    ground.position.y = 0.01;
    scene.add(ground);
    const camera = new THREE.PerspectiveCamera(11.4, SIZE[0] / SIZE[1], 1, 60);
    camera.position.set(10.5, 3.6, 13.2);
    camera.lookAt(0, 0.78, 0);
    return { scene, camera, ground, trim: trimwork() };
  }
}
