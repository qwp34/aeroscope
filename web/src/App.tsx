import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import mappingJson from './data/mapping.json';
import type { Mapping, MappingNode, ViewState } from './types';
import { Viewer } from './scene/Viewer';
import { planScan } from './scene/ScanSweep';
import { useDiagnosis, stateOf } from './state/useDiagnosis';
import { DiagnosisPanel } from './ui/DiagnosisPanel';
import { PlacementPanel } from './ui/PlacementPanel';
import { HoverTip } from './ui/HoverTip';
import { Minimap } from './ui/Minimap';
import { AIRCRAFT_TYPE, SCENARIOS, scenarioOf } from './data/scenarios';

const mapping = mappingJson as Mapping;
const PLACE_MODE = new URLSearchParams(location.search).has('place');

export default function App() {
  const { state: diag, run, clear } = useDiagnosis();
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
          <span className="brand-mark">◈</span>
          <div>
            <div className="brand-name">AEROSCOPE</div>
            <div className="brand-sub">최종조립 전력계통 통합시험 · AI 검사 Agent</div>
          </div>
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
          {zoomId && (
            <button className="zoom-out" onClick={() => setZoomId(null)} title="배경을 더블클릭해도 돌아갈 수 있습니다">
              <span aria-hidden>⤢</span> 전체 보기 <span className="mono muted">{zoomId}</span>
            </button>
          )}
          <Minimap nodes={nodes} stateOf={getState} selectedId={PLACE_MODE ? placeId : selectedId}
            onSelect={id => (PLACE_MODE ? setPlaceId(id) : setSelectedId(id))} />
          <div className="legend">
            <span><i style={{ background: 'var(--pending)' }} />미점검</span>
            <span><i style={{ background: 'var(--cause)' }} />원인</span>
            <span><i style={{ background: 'var(--affect)' }} />영향</span>
            <span><i style={{ background: 'var(--suspect)' }} />측정 이상</span>
            <span><i style={{ background: 'var(--ok)' }} />정상</span>
            <span><i style={{ background: 'var(--off)' }} />미연동</span>
          </div>
          <p className="disclaimer">부품 배치와 형상은 가상 매핑 · 기체: "KF-21A Boramae Fighter Jet" by Muhamad Mirza Arrafi, CC BY 4.0</p>
        </section>

        <aside className="panel">
          {PLACE_MODE
            ? <PlacementPanel mapping={mapping} nodes={nodes} activeId={placeId} setActiveId={setPlaceId} depth={depth} setDepth={setDepth} />
            : <DiagnosisPanel diag={diag} nodes={nodes} edges={mapping.edges} selectedId={selectedId} viewState={getState} onSelect={setSelectedId} />}
        </aside>
      </main>


    </div>
  );
}
