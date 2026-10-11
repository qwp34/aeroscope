import { useEffect, useRef } from 'react';
import type { DiagnosisState } from '../state/useDiagnosis';
import type { MappingNode } from '../types';
import { AIRCRAFT_TYPE, TEST_INFO, type Scenario } from '../data/scenarios';
import { highlight, severityOf } from './highlight';
import { ReportView } from './ReportView';

/* 사이드바: 에이전트 트레이스 + 성적서 초안. 부품 상세는 3D 화면 위 팝업(App.tsx)으로 */

const TOOL_LABEL: Record<string, string> = {
  load_test_data: '시험 데이터 적재',
  detect_anomaly: '이상 탐지',
  isolate_fault: '원인 부품 격리',
  propagate_effect: '영향 범위 분석',
  check_sensor_consistency: '불량 / 측정 이상 판별',
  recommend_inspection: '점검 순서 권고',
  search_standard: '기준 조항 검색',
  generate_report: '검사성적서 작성',
};

type Upload = { name: string; size: number; ok: boolean } | null;
interface Props { diag: DiagnosisState; scenario: Scenario; nodes: MappingNode[]; upload?: Upload; onRetry: () => void; onMock: () => void }

/* 진단 전: 지금 고른 호기의 시험 정보 카드 (뭘 진단하는지 먼저 보이게). 정답(고장 종류)은 안 보여 줌 */
function TestCard({ scenario, nodes, upload }: { scenario: Scenario; nodes: MappingNode[]; upload?: Upload }) {
  const parts = nodes.filter(n => n.kind !== 'sensor').length;
  const sensors = nodes.filter(n => n.kind === 'sensor').length;
  return (
    <section className="test-card">
      <div className="test-card-head">
        <div>
          <div className="test-card-kicker">{AIRCRAFT_TYPE} · <span className="mono">{scenario.testId}</span></div>
          <h3>{scenario.label} {TEST_INFO.name}</h3>
        </div>
        <span className="pill pill-pending">… 대기</span>
      </div>
      <dl className="kv">
        <dt>시험대</dt><dd>{TEST_INFO.station}</dd>
        <dt>기록</dt><dd><span className="mono">{TEST_INFO.duration_s} s</span> · <span className="mono">{TEST_INFO.channels} ch</span> · {TEST_INFO.rate}</dd>
        <dt>대상</dt><dd>부품 <span className="mono">{parts}</span> · 센서 <span className="mono">{sensors}</span></dd>
        <dt>데이터</dt><dd>NASA {scenario.source}</dd>
        {upload && <><dt>파일</dt><dd className={upload.ok ? '' : 'upload-bad'}><span className="mono">{upload.name}</span>{upload.ok ? ' · 등록된 시험 기록' : ' · 등록되지 않은 기록입니다 (샘플 4건만 지원)'}</dd></>}
      </dl>
      <p className="hint">상단의 <b>진단 실행</b>을 누르면 Agent가 시험 기록을 읽고 원인 부품을 찾는 과정이 여기에 표시됩니다.</p>
    </section>
  );
}

export function DiagnosisPanel({ diag, scenario, nodes, upload, onRetry, onMock }: Props) {
  const end = useRef<HTMLDivElement>(null);
  const last = diag.steps[diag.steps.length - 1];
  // 새 단계가 뜨거나 상태가 바뀌면 트레이스 끝으로 따라 내려감 (진단 중에만 — 끝난 뒤 위로 올려 볼 때 방해 안 하게)
  useEffect(() => {
    if (diag.running || diag.error || last?.status === 'done') end.current?.scrollIntoView({ block: 'end' });   // 부드러움은 .panel 의 scroll-behavior
  }, [diag.steps.length, last?.status, last?.summary, diag.running, diag.error]);

  return (
    <div className="panel-body">
      <h2 className="panel-title">에이전트 실행
        {diag.mock && diag.steps.length > 0 && <span className="pill pill-todo mock-tag">목업</span>}
        {diag.stopped && <span className="pill pill-cause mock-tag">중지됨</span>}
      </h2>
      {diag.steps.length === 0 && !diag.error && <TestCard scenario={scenario} nodes={nodes} upload={upload} />}
      <ol className="trace">
        {diag.steps.map(s => {
          const sev = s.status === 'done' && s.summary ? severityOf(s.summary, id => diag.components[id]?.state) : null;
          return (
          <li key={s.seq} className={`step step-${s.status}${sev ? ` sev-${sev}` : ''}`}>
            <div className="step-head">
              <span className="mono step-tool">{s.tool}()</span>
              {s.elapsed_ms != null && <span className="mono step-time">{(s.elapsed_ms / 1000).toFixed(2)}s</span>}
            </div>
            <div className="step-label">{TOOL_LABEL[s.tool] ?? s.tool}</div>
            {s.summary && <div className="step-out">{highlight(s.summary, id => diag.components[id]?.state)}</div>}
          </li>
          );
        })}
      </ol>

      {diag.error && (
        <div className="trace-error" role="alert">
          <p className="trace-error-title">✕ 백엔드 연결 실패</p>
          <p className="small">{diag.error}</p>
          <div className="trace-error-btns">
            <button className="btn" onClick={onRetry}>다시 시도</button>
            <button className="btn btn-primary" onClick={onMock}>목업으로 보기</button>
          </div>
        </div>
      )}

      {diag.report && <ReportView report={diag.report} />}
      <div ref={end} />
    </div>
  );
}
