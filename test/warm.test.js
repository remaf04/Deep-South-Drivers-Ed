import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { samples, warmUp } from '../src/warm.js';

const scene = () => {
  const all = new THREE.Scene();
  const [wood, leaf] = [new THREE.MeshLambertMaterial(), new THREE.MeshLambertMaterial()];
  const box = new THREE.BoxGeometry();
  for (let i = 0; i < 5; i++) all.add(new THREE.Mesh(box, wood), new THREE.InstancedMesh(box, wood, 2), new THREE.Mesh(box, [wood, leaf]));
  const hidden = new THREE.Mesh(box, new THREE.MeshBasicMaterial());
  hidden.layers.mask = 0;
  all.add(hidden);
  return all;
};

test('each kind of surface once, however many things have it', () => {
  assert.equal(samples(scene()).length, 3);
});

test('programs are made for every target, and no more once a drive has begun', async () => {
  const made = [];
  let target = 'screen';
  const renderer = { getRenderTarget: () => target, setRenderTarget: (t) => { target = t; }, compile: (one) => one.traverse(() => made.push(target)) };
  await warmUp(renderer, scene(), null, [null, 'mirror']);
  assert.deepEqual(made, [null, null, null, 'mirror', 'mirror', 'mirror']);
  assert.equal(target, 'screen');
  await warmUp(renderer, scene(), null, [null], () => true);
  assert.equal(made.length, 6);
});
