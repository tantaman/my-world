// A photograph of a real surface over a plain, vertex-coloured material: for
// what is organic or soft and isn't drawn with the building material, which
// knows what each thing is made of (build/surfaces.js): bark, a rail's grain,
// plough and straw laid on the ground, the hide of an animal.
//
//   const bark = coat(plain, { photo: photo('bark_brown_01', 1), along: 'v', mask: true });
//
// returns a copy of `plain` that has the photo laid over it. As everywhere
// (render/photos.ts) the photo is detail round the colour the code gave each
// vertex, never the colour itself, and a photo needs no fading out with
// distance. It is laid in the *object's own frame*, not the world's: what is
// drawn is built round its own mesh (render/origin.js) so the numbers are small,
// and a thing that is instanced or skinned keeps its photo with it.
//
//   mode  'wrap'    all round, in the three planes an object's frame has (as
//                   triplanar mapping does), its grain along its own y: a
//                   trunk, a hide. Where a vertex gives a grain (the `aGrain`
//                   attribute, a vec3: Shapes.grain) its face is laid flat
//                   instead, the photo's grain along that: a rail at any angle.
//         'ground'  from above, over the object's x and z: a field, a bed.
//   along which way the photo's own grain runs, in the photo: 'u' (its x: boards
//         laid level) or 'v' (its y: bark, which grows up and down).
//   grain whether its geometry carries a grain at each vertex (aGrain, above): a
//         geometry with no such attribute mustn't be coated as if it did.
//   mask  only where a vertex says so (the `aSkin` attribute, 0..1), for
//         geometry that is bark in one place and leaf in another (Shapes.skin).
//         It, too, must have the attribute.
//
// Its lumps tip the normal as the photo's normal map says, by `bump`; none if
// it's 0 (and no normal needed, which a skinned hide doesn't give well).
// ?no=photos leaves the photo out: coat() then gives the material itself.

import * as THREE from 'three';
import { PHOTO_GLSL, photosOn, type Photo } from './photos.ts';

export type Coat = {
  photo: Photo;
  mode?: 'wrap' | 'ground';
  along?: 'u' | 'v';
  sat?: number; // how much of the photo's own hue comes through (0..1)
  contrast?: number; // how much its light and dark are deepened (over 1)
  bump?: number; // how far its lumps tip the normal
  grain?: boolean;
  mask?: boolean;
};

type Shader = { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string };

export function coat<M extends THREE.Material>(base: M, c: Coat): M {
  if (!photosOn()) return base;
  const { photo, mode = 'wrap', along = 'u', sat = 0.2, contrast = 1.1, bump = 0.6, grain = false, mask = false } = c;
  const m = base.clone() as M;
  m.userData = { ...m.userData, photos: { coat: photo.id } };
  const metres = photo.metres.toFixed(6);
  const f = (n: number) => n.toFixed(3);
  m.onBeforeCompile = (shader: Shader) => {
    Object.assign(shader.uniforms, {
      tCoat: { value: photo.map },
      tCoatArm: { value: photo.arm },
      tCoatNor: { value: photo.normal },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        ${grain ? 'attribute vec3 aGrain;' : ''}
        ${mask ? 'attribute float aSkin;' : ''}
        varying vec3 vCoatPos;
        varying vec3 vCoatNor;
        varying vec3 vCoatGrain;
        varying float vCoatSkin;
        flat varying vec3 vCoatX; // the object's axes, as the view sees them
        flat varying vec3 vCoatY;
        flat varying vec3 vCoatZ;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vCoatPos = position;
        vCoatNor = normal;
        vCoatGrain = ${grain ? 'aGrain' : 'vec3(0.0)'};
        vCoatSkin = ${mask ? 'aSkin' : '1.0'};
        {
          mat3 om = mat3(modelViewMatrix);
          #ifdef USE_INSTANCING
          om = om * mat3(instanceMatrix);
          #endif
          vCoatX = normalize(om[0]);
          vCoatY = normalize(om[1]);
          vCoatZ = normalize(om[2]);
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        ${PHOTO_GLSL}
        uniform sampler2D tCoat;
        uniform sampler2D tCoatArm;
        uniform sampler2D tCoatNor;
        varying vec3 vCoatPos;
        varying vec3 vCoatNor;
        varying vec3 vCoatGrain;
        varying float vCoatSkin;
        flat varying vec3 vCoatX;
        flat varying vec3 vCoatY;
        flat varying vec3 vCoatZ;
        vec3 coatBend = vec3(0.0); // how its lumps tip the normal, in the object's frame
        // (u, v) in the photo, from a place along the grain and one across it
        vec2 coatUV(float along, float across) { return ${along === 'u' ? 'vec2(along, across)' : 'vec2(across, along)'}; }
        // What to multiply the colour by from one plane: the photo laid at
        // (along, across) m, those changing from pixel to pixel by (dA, dC), its
        // lumps tipping the normal along dirA and dirC.
        vec3 coatPlane(float a, float c, vec2 dx, vec2 dy, vec3 dirA, vec3 dirC, float weight) {
          vec2 uv = coatUV(a, c) / ${metres};
          vec2 gx = coatUV(dx.x, dx.y) / ${metres};
          vec2 gy = coatUV(dy.x, dy.y) / ${metres};
          vec3 shade = photoShade(tCoat, tCoatArm, uv, gx, gy, ${f(sat)});
          ${bump > 0 ? `vec2 tip = photoTilt(tCoatNor, uv, gx, gy);
          ${along === 'u' ? 'coatBend += weight * (dirA * tip.x + dirC * tip.y);' : 'coatBend += weight * (dirA * tip.y + dirC * tip.x);'}` : ''}
          return weight * shade;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          // (every plane's neighbours are worked out before any branch)
          vec3 cdx = dFdx(vCoatPos);
          vec3 cdy = dFdy(vCoatPos);
          vec3 N = normalize(vCoatNor);
          vec3 shade = vec3(1.0);
          ${
            mode === 'ground'
              ? `shade = coatPlane(vCoatPos.x, -vCoatPos.z, vec2(cdx.x, -cdx.z), vec2(cdy.x, -cdy.z), vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, -1.0), 1.0);`
              : `
          float grained = step(0.25, dot(vCoatGrain, vCoatGrain));
          if (grained > 0.5) {
            // a flat face laid along its grain
            vec3 T = normalize(vCoatGrain);
            vec3 B = normalize(cross(N, T) + vec3(1e-6, 0.0, 0.0));
            shade = coatPlane(dot(vCoatPos, T), dot(vCoatPos, B), vec2(dot(cdx, T), dot(cdx, B)), vec2(dot(cdy, T), dot(cdy, B)), T, B, 1.0);
          } else {
            // all round: the grain along y; weighted by which way it faces
            vec3 w = pow(abs(N), vec3(4.0));
            w /= max(w.x + w.y + w.z, 1e-4);
            shade = coatPlane(vCoatPos.y, vCoatPos.z, vec2(cdx.y, cdx.z), vec2(cdy.y, cdy.z), vec3(0.0, 1.0, 0.0), vec3(0.0, 0.0, 1.0), w.x)
                  + coatPlane(vCoatPos.y, vCoatPos.x, vec2(cdx.y, cdx.x), vec2(cdy.y, cdy.x), vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0), w.z)
                  + coatPlane(vCoatPos.x, vCoatPos.z, vec2(cdx.x, cdx.z), vec2(cdy.x, cdy.z), vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0), w.y);
          }`
          }
          shade = pow(shade, vec3(${f(contrast)}));
          diffuseColor.rgb *= mix(vec3(1.0), shade, vCoatSkin);
          coatBend *= vCoatSkin * ${f(bump)};
        }`,
      );
    if (bump > 0) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize(normal + vCoatX * coatBend.x + vCoatY * coatBend.y + vCoatZ * coatBend.z);`,
      );
    }
  };
  const key = `coat(${photo.id}@${photo.metres},${mode},${along},${sat},${contrast},${bump},${grain},${mask})`;
  m.customProgramCacheKey = () => key;
  return m;
}
