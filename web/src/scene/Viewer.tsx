import { Suspense } from 'react';
import { Canvas, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import type { ComponentState, MappingEdge, MappingNode, PropagationEvent } from '../types';
import { Airframe } from './Airframe';
import { Parts } from './Parts';
import { Wires } from './Wires';

interface Props {
  nodes: MappingNode[];
  edges: MappingEdge[];
  stateOf: (id: string) => ComponentState;
  propagation: PropagationEvent | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onDetail?: (id: string) => void;
  onSurfaceClick?: (e: ThreeEvent<MouseEvent>) => void;
}

const TARGET: [number, number, number] = [0, 2.3, 2.4];   // 전력계통이 모인 구역

export function Viewer({ nodes, edges, stateOf, propagation, selectedId, onSelect, onDetail, onSurfaceClick }: Props) {
  return (
    <Canvas
      camera={{ position: [9, 7, 12], fov: 38, near: 0.05, far: 200 }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true }}
      onPointerMissed={() => onSelect(null)}>
      <Suspense fallback={<Html center><div className="loading">기체 모델 불러오는 중…</div></Html>}>
        <Airframe onSurfaceClick={onSurfaceClick} />
        <Wires nodes={nodes} edges={edges} propagation={propagation} />
        <Parts nodes={nodes} stateOf={stateOf} selectedId={selectedId} onSelect={onSelect} onDetail={onDetail} />
      </Suspense>
      <OrbitControls target={TARGET} enableDamping minDistance={3} maxDistance={40} />
    </Canvas>
  );
}
