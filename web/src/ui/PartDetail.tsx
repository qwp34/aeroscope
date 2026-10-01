import type { MappingEdge, MappingNode, ViewState } from '../types';
import type { DiagnosisState } from '../state/useDiagnosis';
import { ACTION, KIND_INFO, sensorMeasure, STATE_ICON, STATE_LABEL } from '../data/partInfo';
import { PartPreview } from '../scene/PartPreview';

/* 부품 상세 팝업 (부품 클릭 즉시 로드, 3D 화면 위에 뜸)
   - 순서: 제목 → 미리보기·기본 정보 → 권장 조치(결론) → Agent 판정(근거) → 계통 연결 → 부품 설명
   - 카드 배경은 상태 색 톤 (원인 장미빛 / 영향 황토 / 측정이상 네이비 / 정상 그린 / 미연동 그레이)
   - 연결 부품을 누르면 그 부품이 선택됨 → 3D 마커도 같이 이동 */

interface Props {
  node: MappingNode;
  nodes: MappingNode[];
  edges: MappingEdge[];
  diag: DiagnosisState;
  viewState: (id: string) => ViewState;               // 화면 상태 (미점검 포함, 3D와 같은 값)
  onSelect: (id: string | null) => void;
}

export function PartDetail({ node, nodes, edges, diag, viewState, onSelect }: Props) {
  const id = node.id;
  const byId = (x: string) => nodes.find(n => n.id === x);
  const state = viewState(id);
  const judged = state === 'pending' ? undefined : diag.components[id];   // 스캔이 닿기 전엔 판정도 숨김
  const info = KIND_INFO[node.kind];
  const action = ACTION[state];

  const upstream = edges.filter(e => e.to === id);
  const downstream = edges.filter(e => e.from === id);
  const hosts = nodes.filter(n => n.sensors?.includes(id));          // 센서라면 장착 부품
  const prop = diag.propagation;
  const inPath = prop && (prop.cause === id || prop.affected.includes(id));
  const showFlow = !(node.kind === 'sensor' && !upstream.length && !downstream.length);

  const partLink = (pid: string, verified?: boolean, extra?: string) => (
    <button key={pid} className="link-part" onClick={() => onSelect(pid)}>
      <i className={`dot dot-${viewState(pid)}`} />
      <span className="mono">{pid}</span>
      <span className="muted">{byId(pid)?.name}{extra ? ` · ${extra}` : ''}</span>
      {verified === false && <span className="pill pill-todo" title="ADAPT 계통도로 아직 확인 안 된 배선">미확인</span>}
    </button>
  );

  return (
    <section className={`detail tint-${state}`} aria-label={`${id} 상세`}>
      <header className="detail-head">
        <div>
          <div className="detail-kicker"><span className="mono">{id}</span> · {info.label}</div>
          <h2>{node.name}</h2>
        </div>
        <span className={`pill pill-${state}`}>{STATE_ICON[state]} {STATE_LABEL[state]}</span>
        <button className="icon-btn" onClick={() => onSelect(null)} aria-label="선택 해제" title="선택 해제 (Esc)">✕</button>
      </header>

      <div className="detail-top">
        <div className="preview">
          <PartPreview kind={node.kind} state={state} />
        </div>
        <dl className="kv">
          <dt>종류</dt><dd>{info.label}</dd>
          <dt>구역</dt><dd>{node.zone ?? '—'}{node.placeholder && <> <span className="pill pill-todo" title="좌표가 임시값입니다">임시</span></>}</dd>
          <dt>좌표</dt><dd className="mono">{node.pos.map(v => v.toFixed(2)).join(', ')}</dd>
        </dl>
      </div>

      <div className={`action action-${state}`}>
        <p className="section-label">권장 조치</p>
        <p className="action-title">{action.title}</p>
        <p className="small">{action.text}</p>
        {(state === 'cause' || state === 'suspect') && (
          <ul className="checks">
            {(state === 'suspect' ? KIND_INFO.sensor.checks : info.checks).map(c => <li key={c}>{c}</li>)}
          </ul>
        )}
      </div>

      <div className="detail-sec">
        <p className="section-label">Agent 판정</p>
        {judged ? (
          <>
            <p className="reason">{judged.reason}</p>
            <div className="conf">
              <span className="muted" title="이 부품이 불량 원인일 확률">원인 확률</span>
              <div className="conf-bar"><i style={{ width: `${judged.confidence * 100}%` }} /></div>
              <span className="mono">{judged.confidence.toFixed(2)}</span>
            </div>
            {judged.evidence.length > 0 && (
              <table className="ev-table">
                <thead><tr><th>센서</th><th>시각</th><th>변화</th></tr></thead>
                <tbody>
                  {judged.evidence.map(ev => (
                    <tr key={ev.sensor + ev.t} title={ev.note}>
                      <td className="mono">{ev.sensor}</td>
                      <td className="mono">{ev.t.toFixed(1)}s</td>
                      <td className="mono">{ev.from} → {ev.to} {ev.unit}{ev.note && <span className="ev-note">{ev.note}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        ) : (
          <p className="muted small">{state === 'pending'
            ? (diag.steps.length ? '점검 중입니다. 스캔이 이 부품에 닿으면 결과가 표시됩니다.' : '아직 진단 전입니다. 진단 실행을 누르면 판정 결과가 표시됩니다.')
            : '이상이 발견되지 않았습니다 (정상).'}</p>
        )}
        {inPath && prop && (
          <p className="path">
            전파 경로 {[prop.cause, ...prop.path.map(p => p[1])].map((p, i) => (
              <span key={p}>{i > 0 && ' → '}<b className={`mono${p === id ? ' here' : ''}`}>{p}</b></span>
            ))}
          </p>
        )}
      </div>

      <div className="detail-sec">
        <p className="section-label">계통 연결</p>
        <div className="links">
          {hosts.length > 0 && <div><span className="link-label">장착 부품</span>{hosts.map(h => partLink(h.id))}</div>}
          {showFlow && (
            <>
              <div>
                <span className="link-label">상류 (전원 쪽)</span>
                {upstream.length ? upstream.map(e => partLink(e.from, e.verified)) : <span className="muted small">—</span>}
              </div>
              <div>
                <span className="link-label">하류 (부하 쪽)</span>
                {downstream.length ? downstream.map(e => partLink(e.to, e.verified)) : <span className="muted small">—</span>}
              </div>
            </>
          )}
          {node.sensors && node.sensors.length > 0 && (
            <div>
              <span className="link-label">연결 센서</span>
              {node.sensors.map(s => partLink(s, undefined, `${sensorMeasure(s).what} (${sensorMeasure(s).unit})`))}
            </div>
          )}
        </div>
      </div>

      {/* 부품 설명은 맨 아래: 검사자는 부품을 이미 알고 있으니 결론(조치) → 근거(판정) → 연결 순으로 */}
      <p className="muted small detail-foot">{info.role} <span className="note">형상은 대표 형상이며, 실제 KF-21 탑재 부품이 아닙니다.</span></p>
    </section>
  );
}
