// Draws the Mississippi railroad crossing: track, gates, warning lights and the signal cabinet. The train is in trainsystem.js.
// When any of it moves is decided in hazards.js.
import * as THREE from 'three';
import { glowing, reflective } from './nightview.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, lambert } from './surfaces.js';
import { createRailroadTrack } from './track.js';
import { signText } from './world.js';
import { box, paint } from './vehicles.js';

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

const CABINET = { size: [0.9, 2.1, 1.05], out: 3.4 }; // out: m beyond the first post
/** The new one behind the first post, and an old one behind the other. */
const cabinets = (net) => posts(net).map((at) => ({ x: at.x - at.dz * CABINET.out, z: at.z + at.dx * CABINET.out, yaw: -Math.atan2(at.dz, at.dx) }));

/** Everything of it that never moves. Returns update(position), which keeps the ties near the camera there. */
export function buildTrack(scene, net, solids) {
  const { west, east, z, h, road, s } = net.rail;
  const p = net.sample(road, s);
  const skew = Math.abs(p.dx / p.dz); // the road does not cross it quite squarely
  const line = new THREE.LineCurve3(new THREE.Vector3(west, h, z), new THREE.Vector3(east, h, z));
  const track = createRailroadTrack(scene, line, {
    groundAt: net.getTerrainHeight,
    crossings: [{ s: p.x - west, half: road.paved + 0.5 + skew * 1.4 }],
    bare: (x, at) => net.clearance(x, at) < 3,
  });
  for (const at of posts(net)) solids.push({ x: at.x, z: at.z, hx: 0.2, hz: 0.2, what: 'a crossing signal' });
  for (const at of track.posts) solids.push({ x: at.x, z: at.z, hx: 0.06, hz: 0.06, height: 1.6, what: 'a sign' });
  for (const { x, z: at } of cabinets(net)) solids.push({ x, z: at, hx: 0.55, hz: 0.55, height: 2.2, what: 'a signal cabinet' });
  return track.update;
}

function crossbuck() {
  const map = canvasTexture(512, 512, (ctx, w) => {
    ctx.clearRect(0, 0, w, w);
    ctx.translate(w / 2, w / 2);
    for (const [turn, left, right] of [[-0.72, 'RAIL', 'ROAD'], [0.72, 'CROSS', 'ING']]) {
      ctx.save();
      ctx.rotate(turn);
      for (const [fill, by] of [['#111', 0], ['#fff', w * 0.012]]) { ctx.fillStyle = fill; ctx.fillRect(-w * 0.49 + by, -w * 0.095 + by, w * 0.98 - 2 * by, w * 0.19 - 2 * by); }
      ctx.fillStyle = '#111';
      signText(ctx, left, -w * 0.285, w * 0.01, w * 0.14, w * 0.34);
      signText(ctx, right, w * 0.285, w * 0.01, w * 0.14, w * 0.34);
      ctx.restore();
    }
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), reflective(lambert('#ffffff', { map, alphaTest: 0.5, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.2 })));
}

/** Gates and flashing lights; update() copies them from Hazards. */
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
    // The relays that work it all, in a silver cabinet and, from the days before, in a rusty one
    cabinets(net).forEach(({ x, z, yaw }, old) => {
      const [skin, lid, trim] = old ? ['#7d4a30', '#5f3724', '#4a2c1e'] : ['#c3c8c9', '#aab0b2', '#6f7577'];
      const [w, h, d] = CABINET.size.map((v) => v * (old ? 0.72 : 1));
      const hut = [
        box(w, h, d, 0, h / 2 + 0.12, 0, skin), box(w + 0.12, 0.1, d + 0.15, 0, h + 0.16, 0, lid), box(w + 0.2, 0.16, d + 0.25, 0, 0.08, 0, '#8f8a80'),
        box(0.03, h * 0.8, 0.03, -w / 2 - 0.01, h * 0.55, 0, trim), box(0.05, 0.16, 0.05, -w / 2 - 0.02, h * 0.55, 0.12, '#33383a'),
        paint(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 10).translate(-0.8, 0.55, 0.4), '#e8b01e'),
      ];
      if (old) hut.push(box(0.06, h * 0.3, d * 0.5, -w / 2 - 0.01, h * 0.3, -0.1, '#93593a'), box(0.09, 2.6, 0.09, 0.1, 1.3, d / 2 + 0.12, '#8a8f90'));
      standing.push(...hut.map((g) => g.rotateY(yaw).translate(x, net.height(x, z), z)));
    });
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

  update({ gate }, alpha, dt) {
    this.clock += dt;
    const side = Math.floor(this.clock * 1.8) % 2;
    this.flashers.forEach((mesh, i) => { mesh.material = this.rail.active && i === side ? this.lit : this.dark; });
    if (gate !== this.gate) this.turn(gate);
  }
}
