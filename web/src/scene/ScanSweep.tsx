import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { MappingNode } from '../types';
import { glowMaterial } from './xray';

/* 점검 스캔 애니메이션
   - 진단을 시작하면 레이더(AC483)에서 흰 빛 하나가 출발해 기체 뒤쪽(아래)으로 내려감
   - 내려가다가 바로 아래 층에 부품이 여러 개 있으면 → 그 개수만큼 빛이 갈라짐
     (지금 배치에선 배터리에서 CB236 / CB262 / CB280 세 갈래)
   - 센서는 따로 가지를 치지 않고, 달린 부품에 빛이 닿을 때 같이 번쩍임
   - 지나간 자리엔 흰 선이 남고 머리 쪽이 가장 밝음
   - 부품에 닿을 때마다 onReach(id) → 그 부품이 번쩍 + 판정이 나 있으면 그때 불이 켜짐
   - 끝까지 가면 선이 천천히 사라짐 */

export const SCAN_SEC = 5.2;                            // 가장 먼 부품까지 닿는 시간
const FADE_SEC = 1.4;                                   // 다 훑은 뒤 선이 사라지는 시간
const RADIUS = 0.02;                                    // 선 굵기 (미터)
const ROOT = 'AC483';                                   // 출발점: 레이더
const LEVEL = 0.3;                                      // 같은 층으로 보는 앞뒤(z) 폭 (미터)
const ENTRY = 1.0;                                      // 다음 부품까지 이만큼 넘게 떨어져 있으면 → 한 줄기로 먼저 들어감
const SENSOR_LAG = 0.25;                                // 센서는 부품보다 살짝 늦게 번쩍 (거리 단위)
const noRaycast = () => null;

type V3 = THREE.Vector3;
interface Seg { a: V3; b: V3; t0: number; t1: number }  // 선 한 토막 (t0 에 a 출발 → t1 에 b 도착)
export interface ScanPlan { segs: Seg[]; reach: { id: string; t: number }[] }

/* ───────── 경로 짜기 (거리 단위로 짠 뒤 마지막에 초로 환산) ───────── */

/** 층 나누기 방식
    머리(지금 빛이 있는 부품)에서 아래(기체 뒤쪽, z 작아지는 쪽)를 봄
    1) 남은 부품이 멀리 떨어져 있으면 (ENTRY 초과) → 제일 위 부품으로 한 줄기로 이동
    2) 가까우면 바로 아래 층(맨 위 부품에서 LEVEL 폭)을 봄
       - 1개 → 그 부품으로 이동
       - 여러 개 → 그 개수만큼 갈라짐. 나머지 부품은 가장 가까운 갈래가 맡아서 계속 내려감 */
function levelPlan(nodes: MappingNode[], pos: Map<string, V3>, rootId: string): ScanPlan {
  const plan: ScanPlan = { segs: [], reach: [] };
  const z = (id: string) => pos.get(id)!.z;
  const main = nodes.filter(n => n.kind !== 'sensor' && n.id !== rootId).map(n => n.id);
  const sensorsOf = new Map(nodes.map(n => [n.id, (n.sensors ?? []).filter(s => pos.has(s))]));

  const arrive = (id: string, t: number) => {
    plan.reach.push({ id, t });
    sensorsOf.get(id)?.forEach(s => plan.reach.push({ id: s, t: t + SENSOR_LAG }));
  };
  const move = (from: string, to: string, t: number) => {
    const t1 = t + pos.get(from)!.distanceTo(pos.get(to)!);
    plan.segs.push({ a: pos.get(from)!, b: pos.get(to)!, t0: t, t1 });
    arrive(to, t1);
    return t1;
  };

  const grow = (head: string, t: number, parts: string[]) => {
    if (!parts.length) return;
    const top = Math.max(...parts.map(z));
    const closest = (ids: string[]) => ids.reduce((b, id) => (pos.get(head)!.distanceTo(pos.get(id)!) < pos.get(head)!.distanceTo(pos.get(b)!) ? id : b));

    if (z(head) - top > ENTRY) {                                  // 1) 멀다 → 입구 부품으로 한 줄기
      const entry = closest(parts.filter(id => z(id) === top));
      grow(entry, move(head, entry, t), parts.filter(id => id !== entry));
      return;
    }
    const level = parts.filter(id => z(id) >= top - LEVEL);       // 2) 바로 아래 층
    if (level.length === 1) {
      grow(level[0], move(head, level[0], t), parts.filter(id => id !== level[0]));
      return;
    }
    const rest = parts.filter(id => !level.includes(id));         // 여러 개 → 갈라짐
    const share = new Map(level.map(id => [id, [] as string[]]));
    for (const id of rest) {                                      // 나머지는 가장 가까운 갈래 담당
      const p = pos.get(id)!;
      const owner = level.reduce((b, l) => (pos.get(l)!.distanceTo(p) < pos.get(b)!.distanceTo(p) ? l : b));
      share.get(owner)!.push(id);
    }
    for (const l of level) grow(l, move(head, l, t), share.get(l)!);
  };

  arrive(rootId, 0);
  grow(rootId, 0, main);
  // 어느 부품에도 안 달린 센서는 마지막에 같이 번쩍
  const seen = new Set(plan.reach.map(r => r.id));
  const last = Math.max(0, ...plan.reach.map(r => r.t));
  nodes.forEach(n => { if (!seen.has(n.id)) plan.reach.push({ id: n.id, t: last }); });
  return plan;
}

export function planScan(nodes: MappingNode[]): ScanPlan {
  const pos = new Map(nodes.map(n => [n.id, new THREE.Vector3(...n.pos)]));
  const rootId = pos.has(ROOT) ? ROOT : nodes[0]?.id;
  if (!rootId) return { segs: [], reach: [] };
  const plan = levelPlan(nodes, pos, rootId);

  // 거리 → 초: 가장 늦게 닿는 부품이 SCAN_SEC 에 도착하게
  const end = Math.max(1e-6, ...plan.reach.map(r => r.t), ...plan.segs.map(s => s.t1));
  const k = SCAN_SEC / end;
  return {
    segs: plan.segs.map(s => ({ ...s, t0: s.t0 * k, t1: s.t1 * k })),
    reach: plan.reach.map(r => ({ id: r.id, t: r.t * k })).sort((a, b) => a.t - b.t),
  };
}

/* ───────── 그리기 ───────── */

interface Props {
  plan: ScanPlan;
  onReach: (id: string) => void;
  onDone: () => void;
}

export function ScanSweep({ plan, onReach, onDone }: Props) {
  const heads = useRef<(THREE.Group | null)[]>([]);
  const t = useRef(0);
  const next = useRef(0);
  const finished = useRef(false);

  const built = useMemo(() => {
    const uNow = { value: 0 }; const uFade = { value: 1 };       // 모든 토막이 같은 시계를 봄
    const parts = plan.segs.map(s => {
      const curve = new THREE.LineCurve3(s.a, s.b);
      const geo = new THREE.TubeGeometry(curve, 16, RADIUS, 6, false);
      const mat = new THREE.ShaderMaterial({
        uniforms: { uNow, uFade, uT0: { value: s.t0 }, uT1: { value: s.t1 } },
        vertexShader: /* glsl */ `
          varying float vU;
          void main() { vU = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uNow; uniform float uFade; uniform float uT0; uniform float uT1;
          varying float vU;
          void main() {
            float pass = mix(uT0, uT1, vU);                   // 빛이 이 지점을 지나는 시각
            if (pass > uNow) discard;                         // 아직 안 지나감
            float age = uNow - pass;
            float a = (0.45 + 0.55 * exp(-age * 3.0)) * uFade; // 방금 지나간 곳일수록 밝음 (토막이 바뀌어도 이어짐)
            gl_FragColor = vec4(vec3(1.0), a);
          }`,
        transparent: true, depthWrite: false, depthTest: false,
      });
      return { geo, mat, curve };
    });
    const headGlow = glowMaterial(0xffffff);
    const headMat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true });
    return { uNow, uFade, parts, headGlow, headMat };
  }, [plan]);

  useEffect(() => () => {
    built.parts.forEach(p => { p.geo.dispose(); p.mat.dispose(); });
    built.headGlow.dispose(); built.headMat.dispose();
  }, [built]);

  useFrame(({ camera }, dt) => {
    if (finished.current) return;
    t.current += Math.min(dt, 0.1);                       // 프레임이 한 번 크게 밀려도(탭 전환·초기 컴파일) 스캔이 순간이동하지 않게
    const now = t.current;
    built.uNow.value = now;

    while (next.current < plan.reach.length && now >= plan.reach[next.current].t) onReach(plan.reach[next.current++].id);

    plan.segs.forEach((s, i) => {                          // 달리는 중인 토막마다 빛 머리 하나 → 갈래 수만큼 보임
      const h = heads.current[i];
      if (!h) return;
      const on = now >= s.t0 && now < s.t1;
      h.visible = on;
      if (on) { h.position.copy(built.parts[i].curve.getPointAt((now - s.t0) / Math.max(1e-6, s.t1 - s.t0))); h.lookAt(camera.position); }
    });

    if (now >= SCAN_SEC) {
      const f = Math.max(0, 1 - (now - SCAN_SEC) / FADE_SEC);
      built.uFade.value = f;
      if (f === 0) { finished.current = true; onDone(); }
    }
  });

  return (
    <>
      {built.parts.map((p, i) => <mesh key={i} geometry={p.geo} material={p.mat} renderOrder={5} raycast={noRaycast} />)}
      {plan.segs.map((_, i) => (
        <group key={i} ref={el => { heads.current[i] = el; }} visible={false}>
          <mesh material={built.headGlow} raycast={noRaycast} renderOrder={25}><planeGeometry args={[0.6, 0.6]} /></mesh>
          <mesh material={built.headMat} raycast={noRaycast} renderOrder={26}><sphereGeometry args={[0.042, 14, 14]} /></mesh>
        </group>
      ))}
    </>
  );
}
