import { useCallback, useRef, useState } from 'react';

/* 떠 있는 창(미니맵, 부품 상세 팝업)을 마우스로 끌어 옮기기
   - handle 안에서 누르고 끌면 창 전체가 따라옴. 버튼·입력칸 위에서 시작한 건 무시
   - 부모(3D 화면) 밖으로 못 나가게 가둠
   - 손잡이를 더블클릭하면 원래 자리로 */

interface Opt { handle?: string }                  // 손잡이 선택자 (없으면 창 어디서나)
type Pt = { x: number; y: number };

export function useDrag({ handle }: Opt = {}) {
  const [off, setOff] = useState<Pt>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ p: Pt; off: Pt; min: Pt; max: Pt } | null>(null);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const t = e.target as HTMLElement;
    if (t.closest('button, a, input, select, textarea, canvas')) return;
    if (handle && !t.closest(handle)) return;
    const el = e.currentTarget;
    const parent = el.offsetParent as HTMLElement | null;
    if (!parent) return;
    const r = el.getBoundingClientRect(), pr = parent.getBoundingClientRect();
    // 지금 위치에서 더 움직여도 되는 범위 (부모 안에 머물도록)
    start.current = {
      p: { x: e.clientX, y: e.clientY }, off,
      min: { x: off.x - (r.left - pr.left), y: off.y - (r.top - pr.top) },
      max: { x: off.x + (pr.right - r.right), y: off.y + (pr.bottom - r.bottom) },
    };
    el.setPointerCapture(e.pointerId);
    setDragging(true);
    e.preventDefault();
  }, [handle, off]);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const s = start.current;
    if (!s) return;
    const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
    setOff({
      x: clamp(s.off.x + e.clientX - s.p.x, s.min.x, s.max.x),
      y: clamp(s.off.y + e.clientY - s.p.y, s.min.y, s.max.y),
    });
  }, []);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (!start.current) return;
    start.current = null;
    setDragging(false);
    e.currentTarget.releasePointerCapture(e.pointerId);
  }, []);

  const onDoubleClick = useCallback((e: React.MouseEvent<HTMLElement>) => {
    const t = e.target as HTMLElement;
    if (t.closest('button, a, input, select, canvas')) return;
    if (handle && !t.closest(handle)) return;
    setOff({ x: 0, y: 0 });
  }, [handle]);

  const moved = off.x !== 0 || off.y !== 0;
  return {
    moved, dragging,
    props: {
      onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onDoubleClick,
      style: { transform: moved ? `translate(${off.x}px, ${off.y}px)` : undefined } as React.CSSProperties,
    },
  };
}
