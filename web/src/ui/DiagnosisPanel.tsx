import type { MappingNode } from '../types';
import type { DiagnosisState } from '../state/useDiagnosis';

const TOOL_LABEL: Record<string, string> = {
  load_test_data: '시험 데이터 적재',
  detect_anomaly: '이상 탐지',
  isolate_fault: '원인 부품 격리',
  propagate_effect: '영향 범위 분석',
  check_sensor_consistency: '불량 / 측정 이상 판별',
  recommend_inspection: '점검 순서 권고',
  generate_report: '검사성적서 작성',
};

const STATE_LABEL = { cause: '원인', affect: '영향', suspect: '측정 이상', ok: '정상', off: '미연동' } as const;

interface Props {
  diag: DiagnosisState;
  nodes: MappingNode[];
  selectedId: string | null;
  onDetail: (id: string) => void;
}

export function DiagnosisPanel({ diag, nodes, selectedId, onDetail }: Props) {
  const sel = selectedId ? nodes.find(n => n.id === selectedId) : undefined;
  const judged = selectedId ? diag.components[selectedId] : undefined;

  return (
    <div className="panel-body">
      {sel && (
        <section className="card">
          <div className="card-head">
            <span className="mono">{sel.id}</span>
            <span className={`pill pill-${judged?.state ?? 'ok'}`}>{STATE_LABEL[judged?.state ?? 'ok']}</span>
          </div>
          <h3>{sel.name}</h3>
          {judged ? (
            <>
              <p className="muted">{judged.reason} · 원인 확률 {judged.confidence.toFixed(2)}</p>
              {judged.evidence.length > 0 && (
                <ul className="evidence">
                  {judged.evidence.map(ev => (
                    <li key={ev.sensor} className="mono">{ev.sensor} @{ev.t}s · {ev.from} → {ev.to} {ev.unit}{ev.note ? ` (${ev.note})` : ''}</li>
                  ))}
                </ul>
              )}
            </>
          ) : <p className="muted">판정 없음 (정상)</p>}
          {sel.sensors && <p className="muted">연결 센서: <span className="mono">{sel.sensors.join(', ')}</span></p>}
          <button className="btn btn-detail" onClick={() => onDetail(sel.id)}>상세보기 →</button>
        </section>
      )}

      <p className="section-label">에이전트 실행</p>
      {diag.steps.length === 0 && <p className="hint">위의 <b>진단 실행</b>을 누르면 도구 호출이 여기에 쌓여.</p>}
      <ol className="trace">
        {diag.steps.map(s => (
          <li key={s.seq} className={`step step-${s.status}`}>
            <div className="step-head">
              <span className="mono">{s.tool}()</span>
              {s.elapsed_ms != null && <span className="muted mono">{(s.elapsed_ms / 1000).toFixed(2)}s</span>}
            </div>
            <div className="muted">{TOOL_LABEL[s.tool]}</div>
            {s.summary && <div className="step-out">{s.summary}</div>}
          </li>
        ))}
      </ol>
    </div>
  );
}
