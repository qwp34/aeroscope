import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import mappingJson from './data/mapping.json';
import type { Mapping, MappingNode, ViewState } from './types';
import { Viewer } from './scene/Viewer';
import { planScan } from './scene/ScanSweep';
import { useDiagnosis, stateOf } from './state/useDiagnosis';
import { DiagnosisPanel } from './ui/DiagnosisPanel';
import { PartDetail } from './ui/PartDetail';
import { useDrag } from './ui/useDrag';
import { ControlsHint } from './ui/ControlsHint';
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
  const { state: diag, run, stop, chat, clear } = useDiagnosis();
  const popDrag = useDrag({ handle: '.detail-head' });        // 부품 상세 팝업은 제목줄을 잡고 끌기
  const popRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLElement>(null);
  const [testId, setTestId] = useState(SCENARIOS[SCENARIOS.length - 1].testId);
  const [nodes, setNodes] = useState<MappingNode[]>(mapping.nodes);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useEffect(() => { popRef.current?.scrollTo({ top: 0 }); }, [selectedId]);   // 다른 부품을 누르면 팝업 스크롤은 맨 위부터
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [depth, setDepth] = useState(0.4);
  const [hoverId, setHoverId] = useState<string | null>(null);       // 마우스 올린 부품 (툴팁)
  const [zoomId, setZoomId] = useState<string | null>(null);         // 더블클릭 줌인
  const [filter, setFilter] = useState<Set<ViewState> | null>(null); // 범례 필터 (켜진 상태들)
  /* 시험 기록 업로드 (데모): 파일 이름의 Exp 번호로 등록된 시험을 고름. 서버는 같은 원본 파일로 판정하므로 내용은 동일
     — 아직 임의 파일 업로드 엔드포인트는 없음. 등록 안 된 파일이면 안내 */
  const [upload, setUpload] = useState<{ name: string; size: number; ok: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const onUpload = (f: File | undefined) => {
    if (!f) return;
    const m = /Exp_(\d+(?:_\w+?)?)_pb|Exp_(\d+(?:_[0-9a-z]+)?)/i.exec(f.name);
    const key = (m?.[1] ?? m?.[2] ?? '').toLowerCase();
    const sc = key ? SCENARIOS.find(s => s.apiId.toLowerCase().includes(`exp_${key}`)) : undefined;
    setUpload({ name: f.name, size: f.size, ok: !!sc });
    if (sc) changeTest(sc.testId);
  };
  const toggleFilter = (s: ViewState) => setFilter(f => {
    const n = new Set(f ?? []);
    if (n.has(s)) n.delete(s); else n.add(s);
    return n.size ? n : null;
  });
  const [scan, setScan] = useState({ key: 0, reached: new Set<string>(), active: false });   // 점검 스캔 진행

  /* 점검 스캔: 경로는 배치가 바뀔 때만 다시 짬 */
  const plan = useMemo(() => planScan(nodes), [nodes]);
  const onReach = useCallback((id: string) => setScan(s => ({ ...s, reached: new Set(s.reached).add(id) })), []);
  const onScanDone = useCallback(() => setScan(s => ({ ...s, active: false })), []);
  const playScan = () => setScan(s => ({ key: s.key + 1, reached: new Set(), active: true }));
  const startRun = (mock = false) => { setFilter(null); playScan(); run(testId, mock); };
  const done = !diag.running && diag.steps.length > 0;
  const stopRun = () => { stop(); setScan(s => ({ ...s, active: false })); };   // 스캔 애니메이션도 같이 멈춤

  /* 전체 뷰 (미니맵 ⌂): 줌인 중이면 줌 해제(→ 처음 시점), 아니면 카메라를 처음 시점으로 */
  const resetView = () => {
    setHoverId(null);
    if (zoomId) setZoomId(null);
    else minimap.reset?.();
  };
  useEffect(() => { setHoverId(null); }, [zoomId]);    // 카메라가 날아가면 커서 밑 부품이 바뀌므로 툴팁 정리

  const changeTest = (id: string) => {                 // 기체 바꾸면 이전 판정·선택 지움
    clear();
    setTestId(id);
    setSelectedId(null);
    setZoomId(null);
    setFilter(null);
    setScan(s => ({ ...s, active: false }));
  };

  /* 단축키 (글자 입력 중엔 무시): Space 진단 실행 / 진단 중이면 중지 · Esc 선택·필터 해제 */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.key === 'Escape') { setSelectedId(null); setFilter(null); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Space') { e.preventDefault(); if (e.repeat) return; if (diag.running) stopRun(); else startRun(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /* 화면에 보여줄 상태
     - 진단 전: 전부 '미점검'(회색)
     - 스캔 중: 빛이 아직 안 지나간 부품은 '미점검', 지나간 부품부터 판정 색(정상 초록 / 이상 🔴🟡🔵)
     - 스캔 후: 판정 그대로 (판정이 없는 부품은 정상) */
  const started = diag.running || diag.steps.length > 0;
  const getState = useCallback((id: string): ViewState => {
    if (!started) return 'pending';
    if ((scan.active || diag.stopped) && !scan.reached.has(id)) return 'pending';   // 스캔 중이거나 중지됐으면 안 닿은 부품은 미점검
    return stateOf(diag, id);
  }, [diag, scan, started]);
  const shownPropagation = diag.propagation && (scan.active || diag.stopped) && !scan.reached.has(diag.propagation.cause)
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
          {diag.verdict && <span className={`verdict verdict-${diag.verdict.result}`}>{diag.verdict.text}</span>}
          <input ref={fileRef} type="file" accept=".txt" hidden onChange={e => { onUpload(e.target.files?.[0]); e.target.value = ''; }} />
          <button className="btn upload-btn" disabled={diag.running} onClick={() => fileRef.current?.click()} title="ADAPT 시험 기록(.txt) 업로드">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M8 11V3M4.5 6.5 8 3l3.5 3.5M2.5 11.5v2h11v-2" /></svg>
            시험 기록 업로드
          </button>
          {upload && (
            <span className={`upload-chip${upload.ok ? '' : ' is-bad'}`} title={upload.ok ? '업로드한 시험 기록으로 진단합니다' : '등록된 시험 기록이 아닙니다'}>
              <span className="mono">{upload.name}</span> · {(upload.size / 1024).toFixed(0)} KB
              <button className="chip-x" onClick={() => setUpload(null)} aria-label="업로드 해제">✕</button>
            </span>
          )}
          <label className="test-pick" title={`가상 호기 번호 · 데이터 ${scenarioOf(testId).source}`}>
            <span>{AIRCRAFT_TYPE}</span>
            <select value={testId} disabled={diag.running} onChange={e => changeTest(e.target.value)}>
              {SCENARIOS.map(s => <option key={s.testId} value={s.testId}>{s.label}</option>)}
            </select>
          </label>
          {PLACE_MODE && <span className="pill pill-todo">배치 모드</span>}
        </div>
        {!PLACE_MODE && (
          diag.running
            ? <button className="btn btn-primary is-busy" onClick={stopRun} title="진단 중지 (Space)">
                <i className="spinner" aria-hidden /> 진단 중… <span className="stop-x">■ 중지</span>
              </button>
            : <button className="btn btn-primary" onClick={() => startRun()}>{done ? '↻ 다시 실행' : '▶ 진단 실행'}</button>
        )}
      </header>

      <main className="main">
        <section className="viewport" ref={viewportRef}>
          <Viewer
            nodes={nodes}
            edges={mapping.edges}
            stateOf={getState}
            propagation={shownPropagation}
            selectedId={PLACE_MODE ? placeId : selectedId}
            onSelect={id => { if (PLACE_MODE) { if (id) setPlaceId(id); } else { setSelectedId(id); if (id === null) setFilter(null); } }}   // 빈 곳 클릭 = 선택·필터 해제
            hoverId={hoverId}
            onHover={setHoverId}
            zoomId={zoomId}
            onZoom={setZoomId}
            dimOthers={!PLACE_MODE}
            filter={filter}
            scan={scan.active ? { key: scan.key, plan, reached: scan.reached, onReach, onDone: onScanDone } : null}
            onSurfaceClick={onSurfaceClick}
          />
          <HoverTip node={hoverId ? nodes.find(n => n.id === hoverId) ?? null : null} state={hoverId ? getState(hoverId) : 'ok'} />
          <ControlsHint viewport={viewportRef} />
          {/* 부품 상세 팝업: 3D 화면 위 왼쪽에 떠 있음 (사이드바는 에이전트 트레이스만) */}
          {!PLACE_MODE && selectedId && nodes.find(n => n.id === selectedId) && (
            <div ref={popRef} className={`detail-pop${popDrag.dragging ? ' is-dragging' : ''}`} {...popDrag.props}>
              {/* key = 부품 ID → 다른 부품을 누르면 카드가 새로 떠오름. 옮긴 위치는 유지 */}
              <PartDetail key={selectedId} node={nodes.find(n => n.id === selectedId)!} nodes={nodes} edges={mapping.edges} diag={diag} viewState={getState} onSelect={setSelectedId} />
            </div>
          )}
          <Minimap nodes={nodes} stateOf={getState} selectedId={PLACE_MODE ? placeId : selectedId}
            onSelect={id => (PLACE_MODE ? setPlaceId(id) : setSelectedId(id))} onHome={resetView} zoomed={!!zoomId} filter={filter} />
          {/* 범례 = 필터 버튼: 진단이 끝난 뒤 누르면 그 상태의 부품만 또렷하게 (여러 개 토글, Esc·빈 곳 클릭으로 해제) */}
          <div className={`legend${filter ? ' is-filtering' : ''}`} aria-label="상태 범례 (클릭하면 그 상태만 보기)">
            {LEGEND.map(s => (
              <button key={s} type="button" className={`legend-chip${filter?.has(s) ? ' is-on' : ''}`} disabled={!done}
                onClick={() => toggleFilter(s)} aria-pressed={!!filter?.has(s)} title={done ? `${STATE_LABEL[s]} 부품만 보기` : '진단이 끝나면 상태별로 걸러 볼 수 있습니다'}>
                <i className={`badge badge-${s}`} aria-hidden>{STATE_ICON[s]}</i>{STATE_LABEL[s]}
              </button>
            ))}
          </div>
          <p className="disclaimer">부품 배치와 형상은 가상 매핑 · 기체: "KF-21A Boramae Fighter Jet" by Muhamad Mirza Arrafi, CC BY 4.0</p>
        </section>

        <aside className="side">
          <div className="panel">
            {PLACE_MODE
              ? <PlacementPanel mapping={mapping} nodes={nodes} activeId={placeId} setActiveId={setPlaceId} depth={depth} setDepth={setDepth} />
              : <DiagnosisPanel diag={diag} scenario={scenarioOf(testId)} nodes={nodes} upload={upload} onRetry={() => startRun()} onMock={() => startRun(true)} />}
          </div>
          {!PLACE_MODE && <ChatBox lines={diag.chat} busy={diag.chatBusy} ready={diag.steps.length > 0 && !diag.running} onSend={chat} />}
        </aside>
      </main>


    </div>
  );
}
