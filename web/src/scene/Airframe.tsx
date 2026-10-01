import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { DRAFT, DRAFT_DIM, edgeLines, fresnelMaterial, lineMaterial, wireLines } from './xray';
import { minimap } from './minimapStore';

const MODEL_URL = '/models/kf21a_xray.glb';
const HIDDEN = new Set(['stores']);            // 무장은 숨김

/* 양자화(KHR_mesh_quantization)된 GLB → 기체 좌표(미터)의 float 지오메트리 */
function toWorldGeometry(mesh: THREE.Mesh): THREE.BufferGeometry {
  const src = mesh.geometry.attributes.position;
  const out = new Float32Array(src.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < src.count; i++) {
    v.fromBufferAttribute(src, i).applyMatrix4(mesh.matrixWorld);
    out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(out, 3));
  if (mesh.geometry.index) g.setIndex(mesh.geometry.index.clone());
  g.computeVertexNormals();
  return g;
}

export function useLineResolution(mats: LineMaterial[]) {
  const size = useThree(s => s.size);
  useEffect(() => { mats.forEach(m => m.resolution.set(size.width, size.height)); }, [mats, size]);
}

interface Props {
  angle?: number;                               // 꺾임 기준 각도 (도)
  onSurfaceClick?: (e: ThreeEvent<MouseEvent>) => void;   // 배치 도구용
}

export function Airframe({ angle = 28, onSurfaceClick }: Props) {
  const { scene } = useGLTF(MODEL_URL);

  const built = useMemo(() => {
    scene.updateMatrixWorld(true);
    const skin: THREE.BufferGeometry[] = [];
    const inner: THREE.BufferGeometry[] = [];
    scene.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || HIDDEN.has(m.name)) return;
      (m.name === 'skin' ? skin : inner).push(toWorldGeometry(m));
    });

    const group = new THREE.Group();
    // 기체는 배경 역할: 선을 가늘고 옅게 → 부품이 한눈에 튀어나오게 (고스팅)
    // 디지털 도면 느낌: 면 발광은 최소, 선은 가산 합성 없이 또렷하게
    const skinFill = fresnelMaterial(0x9aa6ac, 0.05);                    // 기체는 배경: 부품이 묻히지 않게 옅게
    const innerFill = fresnelMaterial(0x9aa6ac, 0.02);
    skin.forEach(g => group.add(Object.assign(new THREE.Mesh(g, skinFill), { name: 'skin' })));
    inner.forEach(g => group.add(Object.assign(new THREE.Mesh(g, innerFill), { name: 'inner' })));

    group.add(wireLines([...skin, ...inner], 0.02));                     // 3단계: 옅은 면 (질감)
    const innerMat = lineMaterial(DRAFT_DIM, 0.8, 0.12, false);
    const skinMat = lineMaterial(DRAFT, 1.0, 0.32, false);
    group.add(edgeLines(inner, angle, innerMat));                        // 2단계: 가는 내부
    group.add(edgeLines(skin, angle, skinMat));                          // 1단계: 굵은 외피
    return { group, mats: [innerMat, skinMat], skin };
  }, [scene, angle]);

  useLineResolution(built.mats);

  useEffect(() => {                                     // 미니맵용: 외피 삼각형을 위에서 본 (x, z) 로
    const out: number[] = [];
    for (const g of built.skin) {
      const p = g.attributes.position;
      const idx = g.index;
      const n = idx ? idx.count : p.count;
      for (let i = 0; i < n; i++) { const k = idx ? idx.getX(i) : i; out.push(p.getX(k), p.getZ(k)); }
    }
    minimap.setSilhouette(new Float32Array(out));
  }, [built]);

  return <primitive object={built.group} onClick={onSurfaceClick} />;
}

useGLTF.preload(MODEL_URL);
