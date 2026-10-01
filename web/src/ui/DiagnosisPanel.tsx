import type { MappingEdge, MappingNode, ViewState } from '../types';
import type { DiagnosisState } from '../state/useDiagnosis';
import { PartDetail } from './PartDetail';
import { highlight } from './highlight';
import { ReportView } from './ReportView';

const TOOL_LABEL: Record<string, string> = {
  load_test_data: '시험 데이터 적재',
  detect_anomaly: '이상 탐지',
  isolate_fault: '원인 부품 격리',
  propagate_effect: '영향 범위 분석',
  check_sensor_consistency: '불량 / 측정 이상 판별',
  recommend_inspection: '점검 순서 권고',
  generate_report: '검사성적서 작성',
};

interface Props {
  diag: DiagnosisState;
  nodes: MappingNode[];
  edges: MappingEdge[];
  selectedId: string | null;
  viewState: (id: string) => ViewState;
  onSelect: (id: string | null) => void;
}

export function DiagnosisPanel({ diag, nodes, edges, selectedId, viewState, onSelect }: Props) {
  const sel = selectedId ? nodes.find(n => n.id === selectedId) : undefined;

  return (
    <div className="panel-body">
      {sel
        /* key = 부품 ID → 다른 부품을 누르면 카드가 새로 떠오름(로드 애니메이션) */
        ? <PartDetail key={sel.id} node={sel} nodes={nodes} edges={edges} diag={diag} viewState={viewState} onSelect={onSelect} />
        : <p className="hint">3D 화면에서 부품을 <b>클릭</b>하면 상세 정보가 표시됩니다. <b>더블클릭</b>하면 확대됩니다.</p>}

      <p className="section-label">에이전트 실행</p>
      {diag.steps.length === 0 && <p className="hint">상단의 <b>진단 실행</b>을 누르면 Agent의 도구 호출 과정이 여기에 표시됩니다.</p>}
      <ol className="trace">
        {diag.steps.map(s => (
          <li key={s.seq} className={`step step-${s.status}`}>
            <div className="step-head">
              <span className="mono step-tool">{s.tool}()</span>
              {s.elapsed_ms != null && <span className="mono step-time">{(s.elapsed_ms / 1000).toFixed(2)}s</span>}
            </div>
            <div className="step-label">{TOOL_LABEL[s.tool]}</div>
            {s.summary && <div className="step-out">{highlight(s.summary, id => diag.components[id]?.state)}</div>}
          </li>
        ))}
      </ol>

      {diag.report && <ReportView report={diag.report} />}
    </div>
  );
}
