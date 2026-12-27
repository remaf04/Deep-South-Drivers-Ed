// Draws the Mississippi railroad crossing: track, gates, warning lights and the train.
// When any of it moves is decided in hazards.js.
import * as THREE from 'three';
import { glowing, reflective } from './nightview.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, lambert } from './surfaces.js';
import { addMesh, signText } from './world.js';
import { box, paint } from './vehicles.js';
import { TRAIN } from './hazards.js';

const GAUGE = 1.44;
const GATE = 5; // m from the track to each gate
const POST = 1.35; // m from the pavement to its post

/** Where the two gate posts stand, with the direction of travel they face. */
function posts(net) {
  const { road, s } = net.rail;
  return [1, -1].map((dir) => {
    const p = net.sample(road, s - dir * GATE);
    const lat = dir * (road.paved + POST);
    return { x: p.x - p.dz * lat, z: p.z + p.dx * lat, dx: p.dx * dir, dz: p.dz * dir };
  });
}

/** The bed, ties and rails, which never move. */
export function buildTrack(scene, net, solids) {
  const { west, east, z, h, road, s } = net.rail;
  const length = east - west;
  const middle = (east + west) / 2;
  const map = canvasTexture(128, 256, (ctx, w, t) => {
    ctx.fillStyle = '#8d8880';
    ctx.fillRect(0, 0, w, t);
    for (let i = 0; i < 700; i++) {
      const g = 95 + ((i * 53) % 80);
      ctx.fillStyle = `rgb(${g},${g - 4},${g - 12})`;
      ctx.fillRect((i * 37) % w, (i * 91) % t, 3, 3);
    }
    ctx.fillStyle = '#4b3a2d';
    ctx.fillRect(w * 0.3, t * 0.16, w * 0.4, t * 0.68);
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(length / 0.65, 1);
  addMesh(scene, new THREE.PlaneGeometry(length, 3.8).rotateX(-Math.PI / 2).translate(middle, h - 0.1, z), lambert('#ffffff', { map })).receiveShadow = true;
  const bank = (side) => new THREE.PlaneGeometry(length, 2).rotateX(-Math.PI / 2 + side * 0.6).translate(middle, h - 0.1 - Math.sin(0.6), z + side * (1.9 + Math.cos(0.6)));
  addMesh(scene, mergeGeometries([bank(1), bank(-1)]), lambert('#8d8880'));
  const rail = (side) => new THREE.BoxGeometry(length, 0.16, 0.08).translate(middle, h - 0.04, z + side * GAUGE / 2);
  addMesh(scene, mergeGeometries([rail(1), rail(-1)]), lambert('#a9a39b'));
  // Level panels between the rails where the road goes over
  const p = net.sample(road, s);
  addMesh(scene, new THREE.BoxGeometry(road.paved * 2, 0.06, 2.7).rotateY(-Math.atan2(p.dx, -p.dz)).translate(p.x, h - 0.01, z), lambert('#77736c')).receiveShadow = true;
  for (const at of posts(net)) solids.push({ x: at.x, z: at.z, hx: 0.2, hz: 0.2, what: 'a crossing signal' });
}

function crossbuck() {
  const map = canvasTexture(256, 256, (ctx, w) => {
    ctx.clearRect(0, 0, w, w);
    ctx.translate(w / 2, w / 2);
    for (const [turn, text] of [[-0.72, 'RAIL ROAD'], [0.72, 'CROSSING']]) {
      ctx.save();
      ctx.rotate(turn);
      ctx.fillStyle = '#fff';
      ctx.fillRect(-w * 0.49, -w * 0.09, w * 0.98, w * 0.18);
      ctx.fillStyle = '#111';
      signText(ctx, text, 0, w * 0.01, w * 0.13, w * 0.86);
      ctx.restore();
    }
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), reflective(lambert('#ffffff', { map, alphaTest: 0.5, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.2 })));
}

/** One engine and eight cars, nose towards +x. */
function buildTrain() {
  const L = TRAIN.length;
  const W = TRAIN.width;
  const truck = (x) => [
    box(2.6, 0.5, 2.2, x, 0.55, 0, '#26282a'),
    ...[-0.9, 0.9].map((dx) => paint(new THREE.CylinderGeometry(0.46, 0.46, 1.7, 12).rotateX(Math.PI / 2).translate(x + dx, 0.5, 0), '#3b3d3f')),
  ];
  const under = [...truck(-L / 2 + 2.6), ...truck(L / 2 - 2.6), box(L - 0.4, 0.3, 2.4, 0, 1.05, 0, '#1d1f21')];
  const wheels = () => under.map((g) => g.clone());
  const tank = (r, w, color) => paint(new THREE.CylinderGeometry(r, r, w, 18).rotateZ(Math.PI / 2).translate(0, 2.65, 0), color);
  const boxcar = (color, dark) => mergeGeometries([...wheels(), box(L - 0.3, 3.1, W, 0, 2.75, 0, color), box(2.6, 2.7, W + 0.06, 0, 2.65, 0, dark), box(L - 0.2, 0.12, W + 0.1, 0, 4.35, 0, dark)]);
  const engine = mergeGeometries([
    ...wheels(), box(L - 0.6, 0.35, W, 0, 1.3, 0, '#c9781c'), box(8.6, 2.3, 2.1, -2.4, 2.6, 0, '#23406b'), box(2.5, 2.9, W - 0.1, 3.2, 2.9, 0, '#23406b'),
    box(2.52, 0.75, W - 0.4, 3.22, 3.7, 0, '#1a2329'), box(1.8, 0.7, W - 0.05, 3.2, 3.7, 0, '#1a2329'), box(2.4, 1.5, 1.9, 5.8, 2.2, 0, '#23406b'),
    box(0.3, 0.9, W, L / 2 - 0.2, 0.9, 0, '#c9781c'), box(0.12, 0.3, 0.7, 4.5, 4.25, 0, '#fff3c4'), box(8.62, 0.3, 2.12, -2.4, 2.9, 0, '#c9781c'),
  ]);
  const hopper = mergeGeometries([...wheels(), box(L - 0.6, 2.2, W, 0, 3.1, 0, '#8f959a'), box(4.2, 1, 2, -3.6, 1.7, 0, '#7f858a'), box(4.2, 1, 2, 3.6, 1.7, 0, '#7f858a')]);
  const tanker = mergeGeometries([...wheels(), tank(1.45, L - 1.4, '#22252a'), paint(new THREE.CylinderGeometry(0.6, 0.6, 0.5, 12).translate(0, 4.2, 0), '#22252a')]);
  return [engine, boxcar('#8a3324', '#74291c'), hopper, tanker, boxcar('#3f5f47', '#334e3a'), hopper, boxcar('#a5803d', '#8d6c32'), tanker, boxcar('#8a3324', '#74291c')];
}

/** Gates, flashing lights and the train; update() copies them from Hazards. */
export class CrossingView {
  constructor(scene, net) {
    this.rail = net.rail;
    const arm = net.rail.road.paved + POST - 0.35;
    const metal = reflective(lambert('#ffffff', { vertexColors: true }), 0.45);
    const post = mergeGeometries([
      box(0.14, 4.4, 0.14, 0, 2.2, 0, '#b9bec1'), box(0.5, 1, 0.45, 0, 0.75, 0.05, '#9aa0a3'), box(0.1, 0.1, 1.3, 0, 2.75, 0, '#2a2d2f'),
      ...[-0.5, 0.5].map((z) => paint(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 18).rotateZ(Math.PI / 2).translate(0, 2.75, z), '#15181a')),
    ]);
    const stripes = Math.round(arm / 0.8);
    const bar = mergeGeometries([
      box(0.08, 0.35, 0.9, 0, 0, 0.5, '#6d7378'),
      ...Array.from({ length: stripes }, (_, i) => box(0.05, 0.13, arm / stripes, 0, 0, -((i + 0.5) * arm) / stripes, i % 2 ? '#ffffff' : '#c81e1e')),
    ]);
    const disc = new THREE.CircleGeometry(0.21, 18);
    this.lit = glowing(new THREE.MeshBasicMaterial({ color: '#ff2a1c', toneMapped: false }));
    this.dark = new THREE.MeshBasicMaterial({ color: '#3a1210', toneMapped: false });
    this.lamps = []; // { at, i, small }: all that flash together are one mesh
    const [standing, signs] = [[], []];
    const buck = crossbuck();
    const lamp = (parent, i, x, y, z, turn, small = false) => {
      const at = new THREE.Object3D();
      at.position.set(x, y, z);
      at.rotation.y = turn;
      if (small) at.scale.setScalar(0.45);
      parent.add(at);
      this.lamps.push({ at, i, small });
    };
    const arms = posts(net).map((at) => {
      const group = new THREE.Group();
      group.position.set(at.x, net.height(at.x, at.z), at.z);
      group.rotation.y = -Math.atan2(at.dz, at.dx); // +x the way the drivers go
      const pivot = new THREE.Group();
      pivot.position.set(-0.12, 1.15, 0);
      group.add(pivot);
      for (const face of [-1, 1]) for (const [i, z] of [-0.5, 0.5].entries()) lamp(group, i, face * 0.05, 2.75, z, (face * Math.PI) / 2);
      // Two small lights ride on the arm
      for (const [i, share] of [0.45, 0.95].entries()) lamp(pivot, i, -0.05, 0.14, -arm * share, -Math.PI / 2, true);
      group.updateMatrixWorld();
      standing.push(post.clone().applyMatrix4(group.matrixWorld));
      signs.push(buck.geometry.clone().rotateY(-Math.PI / 2).translate(-0.1, 3.85, 0).applyMatrix4(group.matrixWorld));
      return { group, pivot };
    });
    this.gates = arms.map((o) => o.pivot);
    this.groups = arms.map((o) => o.group);
    const whole = (mesh) => { mesh.castShadow = true; mesh.frustumCulled = true; scene.add(mesh); return mesh; };
    whole(new THREE.Mesh(mergeGeometries(standing), metal));
    whole(new THREE.Mesh(mergeGeometries(signs), buck.material));
    const many = (g, material, count) => {
      const mesh = whole(new THREE.InstancedMesh(g, material, count));
      mesh.userData.moves = true;
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(arms[0].group.position.x, arms[0].group.position.y + 3, arms[0].group.position.z), 60);
      return mesh;
    };
    this.bars = many(bar, metal, arms.length);
    this.flashers = [0, 1].map((i) => many(disc, this.dark, this.lamps.filter((l) => l.i === i).length));
    this.gate = null;
    const shapes = buildTrain();
    this.cars = shapes.map((g) => {
      const mesh = new THREE.Mesh(g, metal);
      mesh.castShadow = true;
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    });
    this.clock = 0;
    this.spot = new THREE.Vector3();
  }

  glow(glows) {
    for (const { at, i, small } of this.lamps) {
      if (this.flashers[i].material !== this.lit) continue;
      const { x, y, z } = this.spot.setFromMatrixPosition(at.matrixWorld);
      glows.add(x, y, z, '#ff2a1c', small ? 0.9 : 2.2, 0.9);
      if (!small) glows.halo(x, y, z, '#ff2a1c', 2.2, 0.9);
    }
    const [engine] = this.cars;
    if (!engine.visible) return;
    const dir = Math.cos(engine.rotation.y);
    glows.add(engine.position.x + dir * 7.9, engine.position.y + 4.2, engine.position.z, '#fff3c4', 7, 1.4);
  }

  /** The arms and what rides on them. gate: 0 up, 1 down. */
  turn(gate) {
    this.gate = gate;
    for (const pivot of this.gates) pivot.rotation.x = (1 - gate) * 1.5;
    for (const group of this.groups) group.updateMatrixWorld(true);
    this.gates.forEach((pivot, i) => this.bars.setMatrixAt(i, pivot.matrixWorld));
    const count = [0, 0];
    for (const { at, i } of this.lamps) this.flashers[i].setMatrixAt(count[i]++, at.matrixWorld);
    for (const mesh of [this.bars, ...this.flashers]) mesh.instanceMatrix.needsUpdate = true;
  }

  update({ gate, trainCars }, alpha, dt) {
    this.clock += dt;
    const side = Math.floor(this.clock * 1.8) % 2;
    this.flashers.forEach((mesh, i) => { mesh.material = this.rail.active && i === side ? this.lit : this.dark; });
    if (gate !== this.gate) this.turn(gate);
    this.cars.forEach((mesh, i) => {
      const c = trainCars[i];
      mesh.visible = !!c;
      if (!c) return;
      mesh.position.set(c.prev.x + (c.x - c.prev.x) * alpha, c.y, c.z);
      mesh.rotation.y = -c.heading;
    });
  }
}
