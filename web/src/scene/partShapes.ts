import * as THREE from 'three';
import type { PartKind } from '../types';

/* 부품 7종 형상 (부품 도감과 동일)
   원래 1 단위 크기로 만들고 SCALE로 기체 안 표시 크기(미터)에 맞춤.
   실물보다 크게 과장함: 실제 차단기는 2~3 cm라 기체 전체 뷰에서 안 보이기 때문 */

type Rot = 'x' | 'y' | 'z' | undefined;
type G = THREE.BufferGeometry;
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0): G => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
function cyl(rt: number, rb: number, h: number, x = 0, y = 0, z = 0, seg = 20, rot?: Rot): G {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (rot === 'x') g.rotateX(Math.PI / 2);
  if (rot === 'z') g.rotateZ(Math.PI / 2);
  return g.translate(x, y, z);
}
function tor(r: number, t: number, x = 0, y = 0, z = 0, rot?: Rot): G {
  const g = new THREE.TorusGeometry(r, t, 8, 28);
  if (rot === 'x') g.rotateX(Math.PI / 2);
  if (rot === 'y') g.rotateY(Math.PI / 2);
  return g.translate(x, y, z);
}
const hex = (r: number, h: number, x = 0, y = 0, z = 0, rot?: Rot): G => cyl(r, r, h, x, y, z, 6, rot);

const BUILD: Record<PartKind, () => THREE.BufferGeometry[]> = {
  battery: () => {
    const g = [box(1.0, 0.7, 0.85), box(1.04, 0.12, 0.89, 0, 0.41, 0), box(0.96, 0.12, 0.55, 0, 0.53, -0.13),
      box(0.9, 0.04, 0.35, 0, 0.61, -0.2), cyl(0.03, 0.03, 0.08, 0, 0.53, 0.18, 12, 'x')];
    for (const x of [-0.36, 0.36]) g.push(cyl(0.08, 0.09, 0.05, x, 0.49, 0.3), cyl(0.05, 0.05, 0.1, x, 0.56, 0.3, 14), hex(0.065, 0.05, x, 0.63, 0.3));
    return g;
  },
  breaker: () => {
    const g = [box(0.62, 0.95, 0.42), box(0.74, 0.03, 0.52, 0, 0.49, 0), hex(0.2, 0.07, 0, 0.54, 0),
      cyl(0.16, 0.16, 0.22, 0, 0.66, 0), cyl(0.13, 0.13, 0.22, 0, 0.88, 0), tor(0.135, 0.015, 0, 0.96, 0, 'x')];
    for (const y of [0.6, 0.67, 0.74]) g.push(tor(0.165, 0.012, 0, y, 0, 'x'));
    for (const x of [-0.2, 0.2]) g.push(cyl(0.07, 0.07, 0.06, x, -0.53, 0.2, 14, 'x'), box(0.14, 0.04, 0.3, x, -0.57, 0.05));
    return g;
  },
  relay: () => {
    const g = [cyl(0.3, 0.3, 0.6, 0, 0, 0, 28, 'x'), cyl(0.31, 0.31, 0.03, 0, 0, 0.31, 28, 'x'),
      box(0.9, 0.04, 0.5, 0, -0.32, 0), box(0.04, 0.2, 0.5, -0.43, -0.22, 0), box(0.04, 0.2, 0.5, 0.43, -0.22, 0)];
    for (const sx of [-1, 1]) g.push(cyl(0.08, 0.08, 0.08, sx * 0.34, 0, 0, 14, 'z'), cyl(0.035, 0.035, 0.36, sx * 0.5, 0, 0, 10, 'z'), hex(0.07, 0.05, sx * 0.42, 0, 0, 'z'));
    for (const x of [-0.1, 0.1]) g.push(cyl(0.025, 0.025, 0.16, x, 0.38, 0, 8), hex(0.05, 0.035, x, 0.36, 0));
    return g;
  },
  inverter: () => {
    const g = [box(1.3, 0.03, 1.0, 0, -0.2, 0), box(1.1, 0.25, 0.9, 0, -0.06, 0),
      cyl(0.11, 0.11, 0.12, -0.3, -0.06, 0.51, 18, 'x'), tor(0.11, 0.015, -0.3, -0.06, 0.57)];
    for (let i = 0; i < 14; i++) g.push(box(1.1, 0.18, 0.015, 0, 0.15, -0.42 + i * 0.065));
    return g;
  },
  fan: () => {
    const g = [box(1.0, 0.2, 0.9), box(1.1, 0.02, 0.95, 0, -0.11, 0), box(1.0, 0.26, 0.03, 0, 0.12, -0.46),
      tor(0.24, 0.02, 0, 0.1, 0, 'x'), cyl(0.1, 0.1, 0.03, 0, 0.12, 0)];
    for (let i = 0; i < 5; i++) { const z = -0.3 + i * 0.15; g.push(cyl(0.055, 0.055, 0.26, -0.62, 0, z, 12, 'z'), tor(0.058, 0.012, -0.72, 0, z, 'y')); }
    return g;
  },
  load: () => {
    const g = [box(0.06, 0.7, 0.6, -0.55, 0, 0), box(0.06, 0.7, 0.6, 0.55, 0, 0)];
    for (const y of [0.14, -0.14]) for (const z of [-0.16, 0, 0.16]) g.push(cyl(0.055, 0.055, 1.04, 0, y, z, 12, 'z'));
    return g;
  },
  sensor: () => [tor(0.26, 0.09, 0, 0.12, 0), box(0.7, 0.18, 0.3, 0, -0.26, 0), box(0.14, 0.32, 0.22, 0, -0.05, 0)],
};

/** 기체 안 표시 크기 (미터, 과장값) */
export const SCALE: Record<PartKind, number> = {
  battery: 0.5, inverter: 0.46, fan: 0.44, load: 0.48, relay: 0.32, breaker: 0.26, sensor: 0.16,
};

const cache = new Map<PartKind, THREE.BufferGeometry[]>();
export function partGeometries(kind: PartKind): THREE.BufferGeometry[] {
  if (!cache.has(kind)) cache.set(kind, BUILD[kind]().map(g => g.scale(SCALE[kind], SCALE[kind], SCALE[kind])));
  return cache.get(kind)!;
}

/** 부품 형상의 바운딩 박스 (부품 원점 기준, 미터). 줌인 거리 계산용 */
const boxCache = new Map<PartKind, THREE.Box3>();
export function partBox(kind: PartKind): THREE.Box3 {
  if (!boxCache.has(kind)) {
    const box = new THREE.Box3();
    for (const g of partGeometries(kind)) {
      g.computeBoundingBox();
      box.union(g.boundingBox!);
    }
    boxCache.set(kind, box);
  }
  return boxCache.get(kind)!.clone();
}
