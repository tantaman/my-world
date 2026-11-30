// Photographs of real surfaces: scans of real ground, bark, stone, paint,
// all CC0 (Poly Haven), for the fine detail that code alone draws too clean.
//
//   const litter = photo('forrest_ground_03', 2); // its id, and how many metres one covers
//   litter.map, litter.normal, litter.arm        // textures, repeating
//   litter.metres                                // that, fitted to the world's period
//
// A photo is never what colour something is. The code still says that (the
// country's ground, a cabin's paint); the photo only says where it is a
// little lighter or darker, which way the light catches it, where it's in
// the shade of its own lumps. PHOTO_GLSL does that: it divides the photo by
// its own average (its smallest mipmap), so on average it changes nothing,
// and far off, where the mipmaps have averaged it away, nothing at all. That
// is also why a photo needs no fading out with distance, and why the same
// photo can lie under any country's colours.
//
// Each is three files in public/photos/<id>/: the colour (diff.jpg), the
// normal in OpenGL's convention (nor_gl.jpg), and Poly Haven's packed map
// (arm.jpg: ambient occlusion in red, roughness in green, metalness in blue).
// `npm run photos` (tools/photos.mjs) reads src/ for photo('id') calls and
// fetches whichever aren't there, so there is no list to keep: use a photo
// in code, run it, and commit what it fetched.
//
// Laid on the ground from above, a photo is sampled at worldXZ() (glsl.js),
// which repeats on the world's period: so `metres` is fitted to a whole
// number of repeats in the period, and nothing jumps when the origin moves.
//
// ?no=photos (config.js) leaves them out, to see what they do: a material
// asks photosOn() when it is made, and builds its shader without them.
// photosReady() resolves once every photo asked for has loaded (or failed),
// so a still is never taken half-dressed (tools/look.mjs).

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { PERIOD } from './glsl.js';

export type Photo = {
  id: string;
  map: THREE.Texture;
  normal: THREE.Texture;
  arm: THREE.Texture;
  // The normal and the ambient occlusion in one texture, for a shader short of
  // texture units (a photo then takes two of its 16, not three): occlusion in
  // red, the normal's x and y in green and blue. Made from `normal` and `arm`
  // once both are here (until then, flat and unshaded).
  pack: THREE.Texture;
  metres: number;
  // Fetch it now, if it was asked for lazily (photo(id, m, { lazy: true })):
  // the files are only fetched once something wants them, as a material
  // does the first time it is drawn.
  want(): void;
};

// Filtering for ground seen at a glancing angle (three.js keeps it to what
// the card can do).
const ANISOTROPY = 8;

const cache = new Map<string, Photo>();
const pending: Promise<void>[] = [];

export const photosOn = (): boolean => !CONFIG.no.has('photos');

// Metres per repeat, fitted to a whole number of repeats in the period.
export const fitMetres = (metres: number): number => PERIOD / Math.max(1, Math.round(PERIOD / metres));

// Where the files are served from (Vite's base; the page's own folder).
const BASE: string = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';

// A stand-in of one pixel, for where there is nothing to load from (Node, in
// the tests): mid grey, a flat normal, unshaded and fully rough.
function pixel(rgba: number[], srgb: boolean): THREE.Texture {
  const t = new THREE.DataTexture(new Uint8Array(rgba), 1, 1);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

let loader: THREE.TextureLoader | null = null;
function load(url: string, srgb: boolean, then?: () => void): THREE.Texture {
  if (typeof document === 'undefined') return pixel(srgb ? [128, 128, 128, 255] : [128, 128, 255, 255], srgb);
  loader ??= new THREE.TextureLoader();
  let done = () => {};
  pending.push(new Promise((r) => (done = r)));
  const t = loader.load(
    url,
    () => {
      done();
      then?.();
    },
    undefined,
    () => {
      console.warn(`photo missing: ${url} (npm run photos)`);
      done();
    },
  );
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = ANISOTROPY;
  return t;
}

// The packed texture's stand-in until its photo is here: flat, unshaded.
const flatPack = () => pixel([255, 128, 128, 255], false);

// Pack `normal` and `arm` (both loaded) into `into`: ambient occlusion in red,
// the normal's x and y in green and blue.
function pack(into: THREE.Texture, normal: THREE.Texture, arm: THREE.Texture): void {
  const n = normal.image as HTMLImageElement;
  const a = arm.image as HTMLImageElement;
  const w = n.width;
  const h = n.height;
  if (!w || !h || a.width !== w || a.height !== h) return;
  const read = (img: HTMLImageElement) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0);
    return g.getImageData(0, 0, w, h).data;
  };
  const nd = read(n);
  const ad = read(a);
  const out = new Uint8Array(w * h * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = ad[i];
    out[i + 1] = nd[i];
    out[i + 2] = nd[i + 1];
    out[i + 3] = 255;
  }
  into.image = { data: out, width: w, height: h };
  into.dispose();
  into.needsUpdate = true;
}

export function photo(id: string, metres: number, { lazy = false }: { lazy?: boolean } = {}): Photo {
  let p = cache.get(id);
  if (!p) {
    const dir = `${BASE}photos/${id}/`;
    // (a lazy photo has stand-ins to begin with, and its textures are made when it is wanted)
    const standIn = typeof document !== 'undefined' && lazy;
    const got: Photo = {
      id,
      map: standIn ? pixel([128, 128, 128, 255], true) : load(`${dir}diff.jpg`, true),
      normal: standIn ? pixel([128, 128, 255, 255], false) : load(`${dir}nor_gl.jpg`, false, () => again()),
      arm: standIn ? pixel([255, 255, 0, 255], false) : load(`${dir}arm.jpg`, false, () => again()),
      pack: flatPack(),
      metres: fitMetres(metres),
      want() {},
    };
    got.pack.wrapS = got.pack.wrapT = THREE.RepeatWrapping;
    got.pack.generateMipmaps = true;
    got.pack.minFilter = THREE.LinearMipmapLinearFilter;
    got.pack.anisotropy = ANISOTROPY;
    // (both normal and arm are in: pack them)
    let here = 0;
    function again() {
      if (++here === 2) pack(got.pack, got.normal, got.arm);
    }
    if (standIn) {
      let wanted = false;
      got.want = () => {
        if (wanted) return;
        wanted = true;
        // the real textures take the stand-ins' places, their images and all
        const take = (into: THREE.Texture, url: string, srgb: boolean, then?: () => void) => {
          const real = load(url, srgb, () => {
            into.image = real.image;
            into.dispose();
            into.needsUpdate = true;
            then?.();
          });
          into.wrapS = into.wrapT = THREE.RepeatWrapping;
          into.colorSpace = real.colorSpace;
          into.anisotropy = ANISOTROPY;
          into.generateMipmaps = true;
          into.minFilter = THREE.LinearMipmapLinearFilter;
        };
        take(got.map, `${dir}diff.jpg`, true);
        take(got.normal, `${dir}nor_gl.jpg`, false, again);
        take(got.arm, `${dir}arm.jpg`, false, again);
      };
    }
    p = got;
    cache.set(id, p);
  }
  return p;
}

// Resolves when every photo asked for so far has loaded, or given up.
export function photosReady(): Promise<void> {
  return Promise.all(pending).then(() => {});
}

// What a photo does to a surface, in GLSL (WebGL 2: textureLod).
//
//   photoShade(map, arm, uv, dx, dy, sat)
//                     what to multiply the surface's own colour by: the
//                     photo's light and dark round its average (and its hue,
//                     by sat, 0..1), in the shade of its own lumps
//   photoTilt(normal, uv, dx, dy)
//                     which way the photo's normal map leans, as (along u,
//                     along v): tip the surface's normal by it, in whatever
//                     frame u and v run
//   photoTiltPacked(pack, uv, dx, dy)
//                     the same from the photo's packed texture (Photo.pack),
//                     which photoShade also takes in place of the arm map
//
// dx and dy are dFdx(uv) and dFdy(uv), worked out before any branch the
// photo is read in (a pixel's neighbours may not have taken it, and then
// the card can't tell how far apart they are).
export const PHOTO_GLSL = /* glsl */ `
const vec3 PHOTO_LUMA = vec3(0.2126, 0.7152, 0.0722);
// (above any mipmap chain's length: what is read there is the average)
const float PHOTO_MEAN_LEVEL = 16.0;
// how much of the photo's own ambient occlusion darkens it (the rest of the
// shade in its hollows is the light's to give)
const float PHOTO_AO = 0.6;
vec3 photoShade(sampler2D map, sampler2D arm, vec2 uv, vec2 dx, vec2 dy, float sat) {
  vec3 c = textureGrad(map, uv, dx, dy).rgb;
  vec3 mean = max(textureLod(map, vec2(0.5), PHOTO_MEAN_LEVEL).rgb, vec3(0.002));
  float rel = dot(c, PHOTO_LUMA) / dot(mean, PHOTO_LUMA);
  vec3 shade = max(mix(vec3(rel), c / mean, sat), vec3(0.0));
  float ao = textureGrad(arm, uv, dx, dy).r;
  float aoMean = max(textureLod(arm, vec2(0.5), PHOTO_MEAN_LEVEL).r, 0.05);
  return shade * mix(1.0, min(ao / aoMean, 1.25), PHOTO_AO);
}
vec2 photoTilt(sampler2D normal, vec2 uv, vec2 dx, vec2 dy) {
  return textureGrad(normal, uv, dx, dy).xy * 2.0 - 1.0;
}
// ...from a photo's packed texture (Photo.pack): the normal is in green and blue
// (photoShade reads its occlusion in red, as it does an arm map's)
vec2 photoTiltPacked(sampler2D pack, vec2 uv, vec2 dx, vec2 dy) {
  return textureGrad(pack, uv, dx, dy).gb * 2.0 - 1.0;
}
`;
