import { Suspense } from 'react';
import { Canvas, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import type { MappingEdge, MappingNode, PropagationEvent, ViewState } from '../types';
import { Airframe } from './Airframe';
import { Parts } from './Parts';
import { Wires } from './Wires';
import { CameraRig } from './CameraRig';
import { MinimapBridge } from './MinimapBridge';
import { HOME_VIEW } from './minimapStore';
import { ScanSweep, type ScanPlan } from './ScanSweep';

interface Props {
  nodes: MappingNode[];
  edges: MappingEdge[];
  stateOf: (id: string) => ViewState;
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


export function Viewer({ nodes, edges, stateOf, propagation, selectedId, onSelect, hoverId, onHover, zoomId, onZoom, dimOthers, scan, onSurfaceClick }: Props) {
  const zoomNode = zoomId ? nodes.find(n => n.id === zoomId) ?? null : null;
  return (
    <Canvas
      camera={{ position: HOME_VIEW.pos, fov: 38, near: 0.05, far: 200 }}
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
      {/* zoomToCursor: 휠 확대·축소가 화면 가운데(기체 앞머리)가 아니라 마우스 커서 쪽으로 들어감 */}
      <OrbitControls makeDefault target={HOME_VIEW.target} enableDamping minDistance={0.6} maxDistance={40} zoomToCursor />
      <CameraRig node={zoomNode} />
      <MinimapBridge />
    </Canvas>
  );
}
