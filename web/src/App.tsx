import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import mappingJson from './data/mapping.json';
import type { Mapping, MappingNode, ViewState } from './types';
import { Viewer } from './scene/Viewer';
import { planScan } from './scene/ScanSweep';
import { useDiagnosis, stateOf } from './state/useDiagnosis';
import { DiagnosisPanel } from './ui/DiagnosisPanel';
import { PartDetail } from './ui/PartDetail';
import { useDrag } from './ui/useDrag';
import { ChatBox } from './ui/ChatBox';
import { PlacementPanel } from './ui/PlacementPanel';
import { HoverTip } from './ui/HoverTip';
import { Minimap } from './ui/Minimap';
import { LEGEND, STATE_ICON, STATE_LABEL } from './data/partInfo';
import { minimap } from './scene/minimapStore';
import { AIRCRAFT_TYPE, SCENARIOS, scenarioOf } from './data/scenarios';

const mapping = mappingJson as Mapping;
const PLACE_MODE = new URLSearchParams(location.search).has('place');

export default function App() {
  const { state: diag, run, chat, clear } = useDiagnosis();
  const popDrag = useDrag({ handle: '.detail-head' });        // 부품 상세 팝업은 제목줄을 잡고 끌기
  const [testId, setTestId] = useState(SCENARIOS[SCENARIOS.length - 1].testId);
  const [nodes, setNodes] = useState<MappingNode[]>(mapping.nodes);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [depth, setDepth] = useState(0.4);
  const [hoverId, setHoverId] = useState<string | null>(null);       // 마우스 올린 부품 (툴팁)
  const [zoomId, setZoomId] = useState<string | null>(null);         // 더블클릭 줌인
  const [scan, setScan] = useState({ key: 0, reached: new Set<string>(), active: false });   // 점검 스캔 진행

  /* 점검 스캔: 경로는 배치가 바뀔 때만 다시 짬 */
  const plan = useMemo(() => planScan(nodes), [nodes]);
  const onReach = useCallback((id: string) => setScan(s => ({ ...s, reached: new Set(s.reached).add(id) })), []);
  const onScanDone = useCallback(() => setScan(s => ({ ...s, active: false })), []);
  const playScan = () => setScan(s => ({ key: s.key + 1, reached: new Set(), active: true }));
  const startRun = () => { playScan(); run(testId); };

  /* 전체 뷰: 줌인 중이면 줌 해제(→ 처음 시점), 아니면 카메라를 처음 시점으로 */
  const resetView = () => {
    setHoverId(null);
    if (zoomId) setZoomId(null);
    else minimap.reset?.();
  };
  useEffect(() => { setHoverId(null); }, [zoomId]);    // 카메라가 날아가면 커서 밑 부품이 바뀌므로 툴팁 정리

  useEffect(() => {                                    // Esc = 선택 해제
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelectedId(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const changeTest = (id: string) => {                 // 기체 바꾸면 이전 판정·선택 지움
    clear();
    setTestId(id);
    setSelectedId(null);
    setZoomId(null);
    setScan(s => ({ ...s, active: false }));
  };

  /* 화면에 보여줄 상태
     - 진단 전: 전부 '미점검'(회색)
     - 스캔 중: 빛이 아직 안 지나간 부품은 '미점검', 지나간 부품부터 판정 색(정상 초록 / 이상 🔴🟡🔵)
     - 스캔 후: 판정 그대로 (판정이 없는 부품은 정상) */
  const started = diag.running || diag.steps.length > 0;
  const getState = useCallback((id: string): ViewState => {
    if (!started) return 'pending';
    if (scan.active && !scan.reached.has(id)) return 'pending';
    return stateOf(diag, id);
  }, [diag, scan, started]);
  const shownPropagation = diag.propagation && scan.active && !scan.reached.has(diag.propagation.cause)
    ? null : diag.propagation;

  /* 배치 모드: 표면 클릭 지점에서 시선 방향으로 depth 만큼 들어간 곳에 부품 이동 */
  const onSurfaceClick = useMemo(() => {
    if (!PLACE_MODE) return undefined;
    return (e: ThreeEvent<MouseEvent>) => {
      if (!placeId) return;
      e.stopPropagation();
      const p = e.point.clone().addScaledVector(e.ray.direction, depth);
      const pos: [number, number, number] = [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)];
      setNodes(ns => ns.map(n => (n.id === placeId ? { ...n, pos, placeholder: false } : n)));
    };
  }, [placeId, depth]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden>
            {/* 흰 비행기 (전투기 실루엣) */}
            <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
              <path d="M12 1.5c.6 0 1.1 1.6 1.4 4.2l.3 3.2 8.3 5.1v2.3l-8.2-2.6-.3 3.9 2.4 1.8v1.6L12 19.6 8.1 21v-1.6l2.4-1.8-.3-3.9L2 16.3V14l8.3-5.1.3-3.2C10.9 3.1 11.4 1.5 12 1.5z" />
            </svg>
          </span>
          <span className="brand-name">AEROSCOPE</span>
          <span className="brand-sub">최종조립 전력계통 통합시험 · AI 검사 Agent</span>
        </div>
        <div className="meta">
          <label className="test-pick" title={`가상 호기 번호 · 데이터 ${scenarioOf(testId).source}`}>
            <span>{AIRCRAFT_TYPE}</span>
            <select className="mono" value={testId} disabled={diag.running} onChange={e => changeTest(e.target.value)}>
              {SCENARIOS.map(s => <option key={s.testId} value={s.testId}>{s.label}</option>)}
            </select>
          </label>
          {diag.verdict && <span className={`verdict verdict-${diag.verdict.result}`}>{diag.verdict.text}</span>}
          {PLACE_MODE && <span className="pill pill-todo">배치 모드</span>}
        </div>
        {!PLACE_MODE && (
          <button className="btn btn-primary" disabled={diag.running} onClick={startRun}>
            {diag.running ? '진단 중…' : '▶ 진단 실행'}
          </button>
        )}
      </header>

      <main className="main">
        <section className="viewport">
          <Viewer
            nodes={nodes}
            edges={mapping.edges}
            stateOf={getState}
            propagation={shownPropagation}
            selectedId={PLACE_MODE ? placeId : selectedId}
            onSelect={id => (PLACE_MODE ? id && setPlaceId(id) : setSelectedId(id))}
            hoverId={hoverId}
            onHover={setHoverId}
            zoomId={zoomId}
            onZoom={setZoomId}
            dimOthers={!PLACE_MODE}
            scan={scan.active ? { key: scan.key, plan, reached: scan.reached, onReach, onDone: onScanDone } : null}
            onSurfaceClick={onSurfaceClick}
          />
          <HoverTip node={hoverId ? nodes.find(n => n.id === hoverId) ?? null : null} state={hoverId ? getState(hoverId) : 'ok'} />
          {/* 부품 상세 팝업: 3D 화면 위 왼쪽에 떠 있음 (사이드바는 에이전트 트레이스만) */}
          {!PLACE_MODE && selectedId && nodes.find(n => n.id === selectedId) && (
            <div className={`detail-pop${popDrag.dragging ? ' is-dragging' : ''}`} {...popDrag.props}>
              {/* key = 부품 ID → 다른 부품을 누르면 카드가 새로 떠오름. 옮긴 위치는 유지 */}
              <PartDetail key={selectedId} node={nodes.find(n => n.id === selectedId)!} nodes={nodes} edges={mapping.edges} diag={diag} viewState={getState} onSelect={setSelectedId} />
            </div>
          )}
          <button className={`view-reset${zoomId ? ' is-zoomed' : ''}`} onClick={resetView}
            title={zoomId ? `${zoomId} 확대 해제 · 전체 뷰로 (배경 더블클릭도 가능)` : '처음 시점(전체 뷰)으로'} aria-label="전체 뷰">
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M2.5 7.5 8 3l5.5 4.5M4 6.5V13h8V6.5" />
            </svg>
            전체 뷰
          </button>
          <Minimap nodes={nodes} stateOf={getState} selectedId={PLACE_MODE ? placeId : selectedId}
            onSelect={id => (PLACE_MODE ? setPlaceId(id) : setSelectedId(id))} />
          <div className="legend" aria-label="상태 범례">
            {LEGEND.map(s => (
              <span key={s}><i className={`badge badge-${s}`} aria-hidden>{STATE_ICON[s]}</i>{STATE_LABEL[s]}</span>
            ))}
          </div>
          <p className="disclaimer">부품 배치와 형상은 가상 매핑 · 기체: "KF-21A Boramae Fighter Jet" by Muhamad Mirza Arrafi, CC BY 4.0</p>
        </section>

        <aside className="side">
          <div className="panel">
            {PLACE_MODE
              ? <PlacementPanel mapping={mapping} nodes={nodes} activeId={placeId} setActiveId={setPlaceId} depth={depth} setDepth={setDepth} />
              : <DiagnosisPanel diag={diag} />}
          </div>
          {!PLACE_MODE && <ChatBox lines={diag.chat} busy={diag.chatBusy} ready={diag.steps.length > 0 && !diag.running} onSend={chat} />}
        </aside>
      </main>


    </div>
  );
}
