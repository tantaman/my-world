// Photo-scanned surfaces (CC0, from Poly Haven), for what code alone draws
// too clean: asphalt, grass and leaves, gravel, bark, concrete.
//
//   const t = pbr('asphalt_04');                    // 1k
//   const t = pbr('asphalt_04', { res: '2k' });     // when it fills the frame
//   t.map, t.normal, t.arm                          // Textures, wrapping
//   t.mean                                          // a uniform: the map's mean colour, linear
//
// As in the abduction study, a photo gives a surface its pattern, not its
// colour: materials divide by `mean` (measured from the picture once it has
// loaded) and multiply by a colour of their own, so the night's exposure is
// set in code and not by the photographer's.
//
// The files are not committed: `node nightdrive/tools/assets.mjs` finds every
// pbr('id') call under src/ and fetches what is missing into public/tex/.
// A texture that has not been fetched loads as nothing, and says so once.
import { TextureLoader, SRGBColorSpace, NoColorSpace, RepeatWrapping, LinearMipmapLinearFilter, Vector3 } from 'three/webgpu';
import { uniform } from 'three/tsl';

const loader = new TextureLoader();
const cache = new Map();
const pending = [];
const ANISOTROPY = 8;
let warned = false;

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

function load(url, srgb, onImage) {
  const t = loader.load(url, (tex) => onImage?.(tex.image), undefined, () => {
    if (!warned) console.warn(`texture missing: ${url} (node nightdrive/tools/assets.mjs)`);
    warned = true;
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.anisotropy = ANISOTROPY;
  t.minFilter = LinearMipmapLinearFilter;
  pending.push(new Promise((done) => {
    const check = () => (t.image && (t.image.width || t.image.naturalWidth) ? done() : setTimeout(check, 30));
    check();
    setTimeout(done, 20000);
  }));
  return t;
}

// The mean of an image's colour, linear, from a small copy of it.
function meanOf(image, out) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(image, 0, 0, 32, 32);
    const d = g.getImageData(0, 0, 32, 32).data;
    let r = 0, gr = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) {
      r += toLinear(d[i] / 255);
      gr += toLinear(d[i + 1] / 255);
      b += toLinear(d[i + 2] / 255);
    }
    const n = d.length / 4;
    out.set(r / n, gr / n, b / n);
  } catch {
    // (leave it at grey)
  }
}

export function pbr(id, { res = '1k' } = {}) {
  const key = `${id}/${res}`;
  if (!cache.has(key)) {
    const base = `./tex/${id}/${res}/`;
    const mean = uniform(new Vector3(0.2, 0.2, 0.2));
    cache.set(key, {
      map: load(`${base}diff.jpg`, true, (img) => meanOf(img, mean.value)),
      normal: load(`${base}nor_gl.jpg`, false),
      arm: load(`${base}arm.jpg`, false),
      mean,
    });
  }
  return cache.get(key);
}

// Resolves when every texture asked for so far has loaded (or given up).
export function texturesReady() {
  return Promise.all(pending);
}
