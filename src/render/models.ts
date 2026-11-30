// 3D models of real things, for what code can't make look real: a ship, a
// barrel, a boulder. All CC0 (Poly Haven), fetched by `npm run models`
// (tools/models.mjs) into public/models/<id>/ and committed; there is no list
// to keep: ask for one in code, run it.
//
//   const ship = model('dutch_ship_medium');   // nothing is fetched yet
//
//   const m = ship.want();     // the model if it's here; if not, null, and it's sent for
//   if (m) group.add(fitModel(m, { length: 26 }));   // (a clone: its geometry is shared)
//
// A model is fetched when it is first wanted, as core/lazy.ts does for code,
// so nothing about one makes the page's first load longer. `want()` is always
// null in Node (the tests), where there is nothing to fetch from: so whatever
// uses a model keeps a stand-in made in code for when it isn't here, and the
// tests see that.
//
// What a model is is its scene, as it came: metres, y up, with its own PBR
// textures. Its size and orientation are never trusted (`fitModel` measures
// them) and the colour of the place it stands in (a lake's green, the sea's
// brown) goes on it as a tint (`tint`), not by editing it: the geometry and
// the materials are shared by every instance.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Lazy } from '../core/lazy.ts';

const BASE: string = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
const RES = '1k';

export type Model = {
  id: string;
  // The model's scene, if it's here; else null, and it's sent for.
  want(): THREE.Object3D | null;
  // ...or wait for it.
  ready(): Promise<THREE.Object3D>;
};

let loader: GLTFLoader | null = null;
function fetchScene(id: string): Promise<THREE.Object3D> {
  // (nothing to fetch from in Node)
  if (typeof document === 'undefined') return Promise.reject(new Error(`model ${id}: no browser`));
  loader ??= new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader!.load(
      `${BASE}models/${id}/${id}_${RES}.gltf`,
      (gltf) => resolve(gltf.scene),
      undefined,
      (err) => {
        console.warn(`model missing: ${id} (npm run models)`);
        reject(err);
      },
    );
  });
}

const cache = new Map<string, Model>();
export function model(id: string): Model {
  let m = cache.get(id);
  if (!m) {
    const it = new Lazy<THREE.Object3D>(() => fetchScene(id));
    m = { id, want: () => it.want(), ready: () => it.ready() };
    cache.set(id, m);
  }
  return m;
}

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _mid = new THREE.Vector3();

// A clone of a model's scene, wrapped so that it stands on y = 0, centred on
// x and z, with its long horizontal side along z, at the size asked for: the
// largest of its sides is `length` m, or its height is `height` m (whichever
// is given). The geometry and materials are the model's, shared.
export function fitModel(scene: THREE.Object3D, { length, height }: { length?: number; height?: number }): THREE.Group {
  const inner = scene.clone(true);
  const wrap = new THREE.Group();
  wrap.add(inner);
  _box.setFromObject(inner);
  _box.getSize(_size);
  // the long side along z
  if (_size.x > _size.z) {
    inner.rotation.y = Math.PI / 2;
    inner.updateMatrixWorld(true);
    _box.setFromObject(inner);
    _box.getSize(_size);
  }
  const k = height !== undefined ? height / Math.max(_size.y, 1e-6) : (length ?? 1) / Math.max(_size.x, _size.y, _size.z, 1e-6);
  inner.scale.multiplyScalar(k);
  inner.updateMatrixWorld(true);
  _box.setFromObject(inner);
  _box.getCenter(_mid);
  inner.position.set(-_mid.x, -_box.min.y, -_mid.z);
  return wrap;
}

// What a model, once fitted, measures (m): [x, y, z].
export function sizeOf(obj: THREE.Object3D): [number, number, number] {
  _box.setFromObject(obj);
  _box.getSize(_size);
  return [_size.x, _size.y, _size.z];
}

// Give a fitted model the colour of where it lies: every material it has is
// copied (once, so that the model's own are left alone) and its colour
// multiplied by `colour`. `hide(mesh)` says which meshes to leave out (sails
// under water).
export function tint(obj: THREE.Object3D, colour: THREE.ColorRepresentation, hide: (mesh: THREE.Mesh) => boolean = () => false): void {
  const c = new THREE.Color(colour);
  const copies = new Map<THREE.Material, THREE.Material>();
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (hide(mesh)) {
      mesh.visible = false;
      return;
    }
    const one = (mat: THREE.Material) => {
      let copy = copies.get(mat);
      if (!copy) {
        copy = mat.clone();
        (copy as THREE.MeshStandardMaterial).color?.multiply(c);
        copies.set(mat, copy);
      }
      return copy;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(one) : one(mesh.material);
  });
}
