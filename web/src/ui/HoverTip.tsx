import { useEffect, useRef } from 'react';
import type { MappingNode, ViewState } from '../types';
import { STATE_ICON, STATE_LABEL } from '../data/partInfo';

/* 마우스를 올린 부품 이름을 커서 옆에 띄우는 툴팁
   - 위치는 React 상태 대신 DOM 스타일을 직접 바꿔서 마우스 따라 움직여도 리렌더 없음 */
export function HoverTip({ node, state }: { node: MappingNode | null; state: ViewState }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    const host = el?.parentElement;
    if (!el || !host) return;
    const move = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      let x = e.clientX - r.left + 14, y = e.clientY - r.top + 16;
      if (x + el.offsetWidth > r.width - 8) x = e.clientX - r.left - el.offsetWidth - 10;   // 오른쪽 끝이면 왼쪽에
      if (y + el.offsetHeight > r.height - 8) y = e.clientY - r.top - el.offsetHeight - 10;
      el.style.transform = `translate(${x}px, ${y}px)`;
    };
    host.addEventListener('pointermove', move);
    return () => host.removeEventListener('pointermove', move);
  }, []);

  return (
    <div ref={ref} className={`hover-tip${node ? ' is-on' : ''}`} role="tooltip" aria-hidden={!node}>
      {node && (
        <>
          <i className={`dot dot-${state}`} />
          <span className="mono">{node.id}</span>
          <span className="hover-name">{node.name}</span>
          {state !== 'ok' && <span className={`hover-state st-${state}`}>{STATE_ICON[state]} {STATE_LABEL[state]}</span>}
        </>
      )}
    </div>
  );
}
