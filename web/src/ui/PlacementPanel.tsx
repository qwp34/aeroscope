import { useState } from 'react';
import type { Mapping, MappingNode } from '../types';

/* 배치 도구 (주소 뒤에 ?place 붙이면 켜짐)
   1) 목록에서 부품 선택 → 2) 기체 표면 클릭 → 그 지점에서 '안쪽 깊이'만큼 들어간 곳으로 이동
   3) 다 옮기면 "JSON 복사" → src/data/mapping.json 에 붙여넣기 */

interface Props {
  mapping: Mapping;
  nodes: MappingNode[];
  activeId: string | null;
  setActiveId: (id: string) => void;
  depth: number;
  setDepth: (d: number) => void;
}

export function PlacementPanel({ mapping, nodes, activeId, setActiveId, depth, setDepth }: Props) {
  const [copied, setCopied] = useState(false);
  const todo = nodes.filter(n => n.placeholder).length;

  async function copy() {
    const json = JSON.stringify({ ...mapping, nodes }, null, 2);
    try { await navigator.clipboard.writeText(json); setCopied(true); setTimeout(() => setCopied(false), 1500); }
    catch { console.log(json); alert('클립보드 복사에 실패했습니다. 콘솔(F12)에 JSON을 출력했습니다.'); }
  }

  return (
    <div className="panel-body">
      <p className="section-label">배치 도구</p>
      <p className="hint">부품을 고른 뒤 기체를 클릭하세요. 표면에서 <b>안쪽 깊이</b>만큼 들어간 위치에 배치됩니다. 남은 임시 좌표 <b>{todo}</b>개.</p>

      <label className="field" htmlFor="depth">
        <span>안쪽 깊이 <output>{depth.toFixed(2)} m</output></span>
        <input id="depth" type="range" min={0} max={1.5} step={0.05} value={depth} onChange={e => setDepth(+e.target.value)} />
      </label>

      <ul className="place-list">
        {nodes.map(n => (
          <li key={n.id}>
            <button className={`place-item${n.id === activeId ? ' is-active' : ''}`} onClick={() => setActiveId(n.id)}>
              <span className="mono">{n.id}</span>
              <span className="muted">{n.name}</span>
              <span className={`pill ${n.placeholder ? 'pill-todo' : 'pill-done'}`}>{n.placeholder ? '임시' : '확정'}</span>
            </button>
          </li>
        ))}
      </ul>

      <button className="btn btn-primary" onClick={copy}>{copied ? '복사됨' : 'JSON 복사'}</button>
    </div>
  );
}
