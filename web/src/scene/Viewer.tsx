import { Suspense, useEffect } from 'react';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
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
  filter?: Set<ViewState> | null;                         // 범례 필터
  scan?: { key: number; plan: ScanPlan; reached: Set<string>; onReach: (id: string) => void; onDone: () => void } | null;
  onSurfaceClick?: (e: ThreeEvent<MouseEvent>) => void;
}

/* 조작법 (웹 3D 뷰어 관례: Sketchfab · three.js 기본값과 같음)
   - 좌클릭 드래그: 회전          - 우클릭 드래그 / Shift+좌드래그: 상하좌우 이동(팬)
   - 휠: 커서 쪽으로 확대·축소      - 방향키: 이동 (글자 입력 중이 아니면 언제든)
   - 부품 더블클릭: 그 부품으로 날아감   - 빈 곳 더블클릭 / 미니맵 ⌂: 전체 뷰
   - 터치: 한 손가락 회전, 두 손가락 이동·확대 */
function KeyPan() {
  const controls = useThree(s => s.controls) as unknown as { listenToKeyEvents?: (el: HTMLElement) => void; stopListenToKeyEvents?: () => void; keyPanSpeed?: number } | null;
  const el = useThree(s => s.gl.domElement);
  useEffect(() => {
    if (!controls?.listenToKeyEvents) return;
    controls.keyPanSpeed = 14;
    controls.listenToKeyEvents(el);                       // OrbitControls 의 방향키 처리는 캔버스에 붙음
    const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
    const onKey = (e: KeyboardEvent) => {                 // 포커스가 어디 있든 방향키를 캔버스로 넘김 (글자 입력 중은 제외)
      if (!ARROWS.includes(e.code) || e.target === el) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();                                  // 페이지 스크롤 막기
      el.dispatchEvent(new KeyboardEvent('keydown', { code: e.code, key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey }));
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); controls.stopListenToKeyEvents?.(); };
  }, [controls, el]);
  return null;
}

export function Viewer({ nodes, edges, stateOf, propagation, selectedId, onSelect, hoverId, onHover, zoomId, onZoom, dimOthers, filter, scan, onSurfaceClick }: Props) {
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
        <Parts nodes={nodes} stateOf={stateOf} selectedId={selectedId} hoverId={hoverId} scanned={scan?.reached ?? null} dimOthers={dimOthers} filter={filter}
          onSelect={onSelect} onHover={onHover} onZoom={id => { onSelect(id); onZoom(id); }} />
      </Suspense>
      {/* zoomToCursor: 휠 확대·축소가 화면 가운데(기체 앞머리)가 아니라 마우스 커서 쪽으로 들어감 */}
      <OrbitControls makeDefault target={HOME_VIEW.target} enableDamping minDistance={0.6} maxDistance={40} zoomToCursor />
      <KeyPan />
      <CameraRig node={zoomNode} />
      <MinimapBridge />
    </Canvas>
  );
}
