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

export function DiagnosisPanel({ diag }: { diag: DiagnosisState }) {
  return (
    <div className="panel-body">
      <h2 className="panel-title">에이전트 실행</h2>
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

      {diag.report && <ReportView report={diag.report} />}
    </div>
  );
}
