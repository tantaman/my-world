/** How far a drawn prop spreads: the corners of a box round each of its nodes. */
import type { PropNode } from '../ir/prop-nodes.ts';
import type { V3 } from '../ir/direction.ts';
import { cornersOf } from './framing.ts';
import { apply, eulerMat } from './math3.ts';

const DEG = Math.PI / 180;

function half(node: PropNode): readonly [V3, V3] | null {
  const box = (x: number, y: number, z: number): readonly [V3, V3] => [[-x, -y, -z], [x, y, z]];
  if (node.type === 'face') return box(node.size[0] / 2, node.size[1] / 2, 0.005);
  if (node.type === 'form') {
    const lo: [number, number, number] = [Infinity, Infinity, Infinity];
    const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (const sdf of node.parts) {
      const o = sdf.root * 6;
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i], sdf.bounds[o + i]);
        hi[i] = Math.max(hi[i], sdf.bounds[o + i + 3]);
      }
    }
    return lo[0] <= hi[0] ? [lo, hi] : null;
  }
  if (node.type !== 'solid') return null;
  const [a, b, c] = node.dims;
  if (node.shape === 'box') return box(a / 2, b / 2, c / 2);
  if (node.shape === 'sphere') return box(a, a, a);
  if (node.shape === 'cyl') return box(Math.max(a, b), c / 2, Math.max(a, b));
  if (node.shape === 'cone') return box(a, b / 2, a);
  return box(a + b, a + b, b); // torus, lying in the XY plane
}

export function nodePoints(nodes: readonly PropNode[]): V3[] {
  const out: V3[] = [];
  for (const node of nodes) {
    const own = node.type === 'group' ? null : half(node);
    const points = node.type === 'group' ? nodePoints(node.children) : own ? cornersOf(own[0], own[1]) : [];
    const frame = { m: eulerMat(node.rot[0] * DEG, node.rot[1] * DEG, node.rot[2] * DEG), p: node.at };
    for (const p of points) out.push(apply(frame, [p[0] * node.scale[0], p[1] * node.scale[1], p[2] * node.scale[2]]));
  }
  return out;
}
