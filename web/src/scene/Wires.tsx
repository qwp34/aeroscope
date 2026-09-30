import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import type { MappingEdge, MappingNode, PropagationEvent } from '../types';
import { DRAFT_DIM, STATE_COLOR } from './xray';

interface Props {
  nodes: MappingNode[];
  edges: MappingEdge[];
  propagation: PropagationEvent | null;
}

const key = (a: string, b: string) => `${a}>${b}`;

/* 배선 + 원인→영향 전파 펄스
   - 확인 안 된 배선(verified=false)은 점선
   - propagation 이벤트가 오면 경로를 따라 펄스가 흐르고, 지나간 배선은 노란색으로 남음 */
export function Wires({ nodes, edges, propagation }: Props) {
  const pos = useMemo(() => new Map(nodes.map(n => [n.id, new THREE.Vector3(...n.pos)])), [nodes]);
  const [lit, setLit] = useState<Set<string>>(new Set());
  const pulse = useRef<THREE.Mesh>(null);
  const anim = useRef<{ path: [string, string][]; i: number; t0: number } | null>(null);

  useEffect(() => {
    setLit(new Set());
    anim.current = propagation?.path.length ? { path: propagation.path, i: 0, t0: performance.now() } : null;
  }, [propagation]);

  useFrame(() => {
    const a = anim.current, m = pulse.current;
    if (!m) return;
    if (!a) { m.visible = false; return; }
    const [from, to] = a.path[a.i];
    const pa = pos.get(from), pb = pos.get(to);
    if (!pa || !pb) { anim.current = null; return; }
    const p = Math.min(1, (performance.now() - a.t0) / 600);
    m.visible = true;
    m.position.lerpVectors(pa, pb, p);
    if (p >= 1) {
      setLit(s => new Set(s).add(key(from, to)));
      a.i += 1; a.t0 = performance.now();
      if (a.i >= a.path.length) anim.current = null;
    }
  });

  return (
    <>
      {edges.map(e => {
        const a = pos.get(e.from), b = pos.get(e.to);
        if (!a || !b) return null;
        const on = lit.has(key(e.from, e.to));
        return (
          <Line key={key(e.from, e.to)} points={[a, b]}
            color={on ? STATE_COLOR.affect : DRAFT_DIM} lineWidth={on ? 2.6 : 1.1}
            transparent opacity={on ? 1 : 0.5}
            dashed={!e.verified} dashSize={0.08} gapSize={0.06} />
        );
      })}
      <mesh ref={pulse} visible={false}>
        <sphereGeometry args={[0.07, 16, 12]} />
        <meshBasicMaterial color={STATE_COLOR.affect} />
      </mesh>
    </>
  );
}
