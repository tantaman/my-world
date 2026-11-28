// The rear-view mirror's view: a small second camera at the back of the
// roof looking down the road behind, drawn into a texture every other frame
// and shown in the mirror's glass (car/cabin.js). At night it is mostly
// black, until a pair of headlights comes up behind you.
//
// It sees layer 0 only: the cabin is on CABIN_LAYER, so the mirror does not
// see the inside of the car (there is no back seat to see).
import { PerspectiveCamera, RenderTarget, HalfFloatType, LinearFilter } from 'three/webgpu';

export const CABIN_LAYER = 2;
export const MIRROR = {
  size: [320, 80],
  fov: 11,              // degrees, vertical: a mirror's narrow view
  share: 0.08,          // a night mirror's prism returns a few per cent
  every: 2,             // frames between draws
};

export function createMirror({ renderer, scene, carObject }) {
  const target = new RenderTarget(MIRROR.size[0], MIRROR.size[1], { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: true });
  const cam = new PerspectiveCamera(MIRROR.fov, MIRROR.size[0] / MIRROR.size[1], 0.5, 2500);
  // At the back of the roof, looking back (car-local -X), a touch down.
  cam.position.set(-1.6, 1.42, -0.1);
  cam.rotation.order = 'YXZ';
  cam.rotation.set(-0.012, Math.PI / 2, 0);
  cam.layers.set(0);
  carObject.add(cam);
  let frame = 0;
  return {
    texture: target.texture,
    share: MIRROR.share,
    draw() {
      if (frame++ % MIRROR.every) return;
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      renderer.render(scene, cam);
      renderer.setRenderTarget(was);
    },
  };
}
