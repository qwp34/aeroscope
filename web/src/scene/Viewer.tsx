import { Suspense } from 'react';
import { Canvas, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import type { ComponentState, MappingEdge, MappingNode, PropagationEvent } from '../types';
import { Airframe } from './Airframe';
import { Parts } from './Parts';
import { Wires } from './Wires';
import { CameraRig } from './CameraRig';
import { MinimapBridge } from './MinimapBridge';
import { ScanSweep, type ScanPlan } from './ScanSweep';

interface Props {
  nodes: MappingNode[];
  edges: MappingEdge[];
  stateOf: (id: string) => ComponentState;
  propagation: PropagationEvent | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  hoverId: string | null;
  onHover: (id: string | null) => void;
  zoomId: string | null;                                  // 줌인한 부품 (null = 전체 뷰)
  onZoom: (id: string | null) => void;
  dimOthers?: boolean;
  scan?: { key: number; plan: ScanPlan; reached: Set<string>; onReach: (id: string) => void; onDone: () => void } | null;
  onSurfaceClick?: (e: ThreeEvent<MouseEvent>) => void;
}

const TARGET: [number, number, number] = [0, 2.3, 2.4];   // 전력계통이 모인 구역

export function Viewer({ nodes, edges, stateOf, propagation, selectedId, onSelect, hoverId, onHover, zoomId, onZoom, dimOthers, scan, onSurfaceClick }: Props) {
  const zoomNode = zoomId ? nodes.find(n => n.id === zoomId) ?? null : null;
  return (
    <Canvas
      camera={{ position: [9, 7, 12], fov: 38, near: 0.05, far: 200 }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true }}
      onPointerMissed={e => {                           // 배경 클릭 = 선택 해제, 배경 더블클릭 = 줌 해제
        if (e.type === 'dblclick') onZoom(null);
        else onSelect(null);
      }}>
      <Suspense fallback={<Html center><div className="loading">기체 모델 불러오는 중…</div></Html>}>
        <Airframe onSurfaceClick={onSurfaceClick} />
        <Wires nodes={nodes} edges={edges} propagation={propagation} />
        {scan && <ScanSweep key={scan.key} plan={scan.plan} onReach={scan.onReach} onDone={scan.onDone} />}
        <Parts nodes={nodes} stateOf={stateOf} selectedId={selectedId} hoverId={hoverId} scanned={scan?.reached ?? null} dimOthers={dimOthers}
          onSelect={onSelect} onHover={onHover} onZoom={id => { onSelect(id); onZoom(id); }} />
      </Suspense>
      <OrbitControls makeDefault target={TARGET} enableDamping minDistance={0.6} maxDistance={40} />
      <CameraRig node={zoomNode} />
      <MinimapBridge />
    </Canvas>
  );
}
