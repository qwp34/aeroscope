import { useEffect, useRef } from 'react';
import type { MappingEdge, MappingNode } from '../types';
import { stateOf, type DiagnosisState } from '../state/useDiagnosis';
import { ACTION, KIND_INFO, sensorMeasure, STATE_LABEL } from '../data/partInfo';
import { PartPreview } from '../scene/PartPreview';

interface Props {
  id: string;
  nodes: MappingNode[];
  edges: MappingEdge[];
  diag: DiagnosisState;
  onClose: () => void;
  onJump: (id: string) => void;        // 연결 부품 클릭 → 그 부품 상세로 이동
}

export function PartDetailModal({ id, nodes, edges, diag, onClose, onJump }: Props) {
  const closeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {                                    // Esc로 닫기, 열리면 닫기 버튼에 포커스
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const node = nodes.find(n => n.id === id);
  if (!node) return null;

  const byId = (x: string) => nodes.find(n => n.id === x);
  const state = stateOf(diag, id);
  const judged = diag.components[id];
  const info = KIND_INFO[node.kind];
  const action = ACTION[state];

  const upstream = edges.filter(e => e.to === id);
  const downstream = edges.filter(e => e.from === id);
  const hosts = nodes.filter(n => n.sensors?.includes(id));          // 센서라면 장착 부품
  const prop = diag.propagation;
  const inPath = prop && (prop.cause === id || prop.affected.includes(id));

  const partLink = (pid: string, verified?: boolean) => {
    const n = byId(pid);
    const s = stateOf(diag, pid);
    return (
      <button key={pid} className="link-part" onClick={() => onJump(pid)}>
        <i className={`dot dot-${s}`} />
        <span className="mono">{pid}</span>
        <span className="muted">{n?.name}</span>
        {verified === false && <span className="pill pill-todo" title="ADAPT 계통도로 아직 확인 안 된 배선">미확인</span>}
      </button>
    );
  };

  return (
    <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal modal-${state}`} role="dialog" aria-modal="true" aria-labelledby="detail-title">
        <header className="modal-head">
          <div>
            <div className="modal-kicker mono">{node.id} · {info.label}</div>
            <h2 id="detail-title">{node.name}</h2>
          </div>
          <span className={`pill pill-${state}`}>{STATE_LABEL[state]}</span>
          <button ref={closeBtn} className="icon-btn" onClick={onClose} aria-label="닫기">✕</button>
        </header>

        <div className="modal-grid">
          {/* 왼쪽: 형상 + 기본 정보 */}
          <div className="modal-side">
            <div className="preview">
              <PartPreview kind={node.kind} state={state} />
              <span className="preview-note">대표 형상 · 실제 부품 아님</span>
            </div>
            <dl className="kv">
              <dt>종류</dt><dd>{info.label}</dd>
              <dt>구역</dt><dd>{node.zone ?? '—'}</dd>
              <dt>좌표</dt><dd className="mono">{node.pos.map(v => v.toFixed(2)).join(', ')} m</dd>
              <dt>배치</dt><dd>{node.placeholder ? <span className="pill pill-todo">임시</span> : '1차 배치안'}</dd>
            </dl>
            <p className="muted small">{info.role}</p>
          </div>

          {/* 오른쪽: 판정 · 연결 · 조치 */}
          <div className="modal-main">
            <section>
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
                      <thead><tr><th>센서</th><th>시각</th><th>변화</th><th>비고</th></tr></thead>
                      <tbody>
                        {judged.evidence.map(ev => (
                          <tr key={ev.sensor + ev.t}>
                            <td className="mono">{ev.sensor}</td>
                            <td className="mono">{ev.t.toFixed(1)} s</td>
                            <td className="mono">{ev.from} → {ev.to} {ev.unit}</td>
                            <td className="muted">{ev.note ?? ''}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </>
              ) : (
                <p className="muted">{diag.steps.length ? '이상 없음 (정상)' : '아직 진단 전이야. 진단 실행을 누르면 여기에 판정이 떠.'}</p>
              )}
              {inPath && prop && (
                <p className="path mono">
                  전파 경로 {[prop.cause, ...prop.path.map(p => p[1])].map((p, i) => (
                    <span key={p}>{i > 0 && ' → '}<b className={p === id ? 'here' : ''}>{p}</b></span>
                  ))}
                </p>
              )}
            </section>

            <section className={`action action-${state}`}>
              <p className="section-label">권장 조치</p>
              <p className="action-title">{action.title}</p>
              <p className="small">{action.text}</p>
              {(state === 'cause' || state === 'suspect') && (
                <ul className="checks">
                  {(state === 'suspect' ? KIND_INFO.sensor.checks : info.checks).map(c => <li key={c}>{c}</li>)}
                </ul>
              )}
            </section>

            <section>
              <p className="section-label">계통 연결</p>
              <div className="links">
                {hosts.length > 0 && (
                  <div><span className="link-label">장착 부품</span>{hosts.map(h => partLink(h.id))}</div>
                )}
                {!(node.kind === 'sensor' && !upstream.length && !downstream.length) && (<>
                <div>
                  <span className="link-label">상류 (전원 쪽)</span>
                  {upstream.length ? upstream.map(e => partLink(e.from, e.verified)) : <span className="muted small">—</span>}
                </div>
                <div>
                  <span className="link-label">하류 (부하 쪽)</span>
                  {downstream.length ? downstream.map(e => partLink(e.to, e.verified)) : <span className="muted small">—</span>}
                </div>
                </>)}
                {node.sensors && node.sensors.length > 0 && (
                  <div>
                    <span className="link-label">연결 센서</span>
                    {node.sensors.map(s => (
                      <button key={s} className="link-part" onClick={() => onJump(s)}>
                        <i className={`dot dot-${stateOf(diag, s)}`} />
                        <span className="mono">{s}</span>
                        <span className="muted">{byId(s)?.name} · {sensorMeasure(s).what} ({sensorMeasure(s).unit})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
