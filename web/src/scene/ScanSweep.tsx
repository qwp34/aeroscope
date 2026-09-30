import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { MappingEdge, MappingNode } from '../types';
import { glowMaterial } from './xray';

/* 점검 스캔 애니메이션
   - 진단을 시작하면 흰 빛이 배선을 따라 부품을 하나씩 훑고 지나감 (전원 → 부하 순서)
   - 지나간 자리엔 흰 선이 남고, 머리 쪽이 가장 밝음
   - 부품에 닿을 때마다 onReach(i) → 그 부품이 번쩍 + 판정이 나 있으면 그때 불이 켜짐
   - 끝까지 가면 선이 천천히 사라짐 */

export const SCAN_SEC = 5.2;                            // 전체 훑는 시간
const FADE_SEC = 1.4;                                   // 다 훑은 뒤 선이 사라지는 시간
const RADIUS = 0.02;                                    // 선 굵기 (미터)
const noRaycast = () => null;

/** 점검 순서: 전원(배터리)부터 배선 방향으로 깊이 우선, 부품마다 붙은 센서는 바로 뒤에 */
export function scanOrder(nodes: MappingNode[], edges: MappingEdge[]): string[] {
  const ids = new Set(nodes.map(n => n.id));
  const kids = new Map<string, string[]>();
  const hasParent = new Set<string>();
  for (const e of edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) continue;
    kids.set(e.from, [...(kids.get(e.from) ?? []), e.to]);
    hasParent.add(e.to);
  }
  const sensorsOf = new Map(nodes.map(n => [n.id, n.sensors ?? []]));
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id); order.push(id);
    for (const s of sensorsOf.get(id) ?? []) if (ids.has(s) && !seen.has(s)) { seen.add(s); order.push(s); }
    for (const k of kids.get(id) ?? []) visit(k);
  };
  nodes.filter(n => n.kind !== 'sensor' && !hasParent.has(n.id)).forEach(n => visit(n.id));
  nodes.forEach(n => { if (!seen.has(n.id)) { seen.add(n.id); order.push(n.id); } });   // 배선에 안 걸린 나머지
  return order;
}

interface Props {
  points: THREE.Vector3[];                               // 점검 순서대로의 부품 위치
  onReach: (i: number) => void;
  onDone: () => void;
}

export function ScanSweep({ points, onReach, onDone }: Props) {
  const head = useRef<THREE.Group>(null);
  const t = useRef(0);                                   // 경과 시간 (초)
  const next = useRef(0);                                // 다음에 닿을 부품 번호
  const finished = useRef(false);

  const built = useMemo(() => {
    const path = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < points.length - 1; i++) path.add(new THREE.LineCurve3(points[i], points[i + 1]));
    const total = path.getLength();
    const cum = [0, ...path.getCurveLengths().map(l => l / total)];   // 부품 i 에 닿는 진행률
    const geo = new THREE.TubeGeometry(path, Math.max(96, points.length * 24), RADIUS, 6, false);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uHead: { value: 0 }, uFade: { value: 1 } },
      vertexShader: /* glsl */ `
        varying float vU;
        void main() { vU = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uHead; uniform float uFade;
        varying float vU;
        void main() {
          if (vU > uHead) discard;                          // 아직 안 지나간 구간
          float d = uHead - vU;
          float a = (0.5 + 0.5 * exp(-d * 14.0)) * uFade;    // 머리 쪽 밝고 꼬리로 갈수록 옅게
          gl_FragColor = vec4(vec3(1.0), a);
        }`,
      transparent: true, depthWrite: false, depthTest: false,
    });
    const headGlow = glowMaterial(0xffffff);
    return { path, cum, geo, mat, headGlow };
  }, [points]);

  useEffect(() => () => { built.geo.dispose(); built.mat.dispose(); built.headGlow.dispose(); }, [built]);

  useFrame(({ camera }, dt) => {
    if (finished.current) return;
    t.current += dt;
    const p = Math.min(1, t.current / SCAN_SEC);
    built.mat.uniforms.uHead.value = p;

    while (next.current < built.cum.length && p >= built.cum[next.current] - 1e-6) onReach(next.current++);

    if (head.current) {
      head.current.position.copy(built.path.getPointAt(p));
      head.current.lookAt(camera.position);
      head.current.visible = p < 1;
    }
    if (p >= 1) {                                         // 다 훑음 → 선이 서서히 사라짐
      const f = Math.max(0, 1 - (t.current - SCAN_SEC) / FADE_SEC);
      built.mat.uniforms.uFade.value = f;
      if (f === 0) { finished.current = true; onDone(); }
    }
  });

  if (points.length < 2) return null;
  return (
    <>
      <mesh geometry={built.geo} material={built.mat} renderOrder={5} raycast={noRaycast} />
      <group ref={head} renderOrder={25}>
        <mesh material={built.headGlow} raycast={noRaycast} renderOrder={25}><planeGeometry args={[0.6, 0.6]} /></mesh>
        <mesh raycast={noRaycast} renderOrder={26}>
          <sphereGeometry args={[0.042, 14, 14]} />
          <meshBasicMaterial color="#ffffff" depthTest={false} transparent />
        </mesh>
      </group>
    </>
  );
}
