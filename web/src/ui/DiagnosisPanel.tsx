import { useEffect, useRef } from 'react';
import type { DiagnosisState } from '../state/useDiagnosis';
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
  generate_report: '검사성적서 작성',
};

interface Props { diag: DiagnosisState; onRetry: () => void; onMock: () => void }

export function DiagnosisPanel({ diag, onRetry, onMock }: Props) {
  const end = useRef<HTMLDivElement>(null);
  const last = diag.steps[diag.steps.length - 1];
  // 새 단계가 뜨거나 상태가 바뀌면 트레이스 끝으로 따라 내려감 (진단 중에만 — 끝난 뒤 위로 올려 볼 때 방해 안 하게)
  useEffect(() => {
    if (diag.running || diag.error) end.current?.scrollIntoView({ block: 'end' });   // 부드러움은 .panel 의 scroll-behavior
  }, [diag.steps.length, last?.status, last?.summary, diag.running, diag.error]);

  return (
    <div className="panel-body">
      <h2 className="panel-title">에이전트 실행{diag.mock && diag.steps.length > 0 && <span className="pill pill-todo mock-tag">목업</span>}</h2>
      {diag.steps.length === 0 && (
        <p className="hint">상단의 <b>진단 실행</b>을 누르면 Agent의 도구 호출 과정이 여기에 표시됩니다. 3D 화면에서 부품을 <b>클릭</b>하면 상세 정보가 뜹니다.</p>
      )}
      <ol className="trace">
        {diag.steps.map(s => {
          const sev = s.status === 'done' && s.summary ? severityOf(s.summary, id => diag.components[id]?.state) : null;
          return (
          <li key={s.seq} className={`step step-${s.status}${sev ? ` sev-${sev}` : ''}`}>
            <div className="step-head">
              <span className="mono step-tool">{s.tool}()</span>
              {s.elapsed_ms != null && <span className="mono step-time">{(s.elapsed_ms / 1000).toFixed(2)}s</span>}
            </div>
            <div className="step-label">{TOOL_LABEL[s.tool]}</div>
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
