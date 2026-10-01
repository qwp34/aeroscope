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
  const onHandle = useRef(false);                   // 마지막 pointerdown 이 손잡이 위였는지 (더블클릭 판정용)

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => {
    onHandle.current = false;
    if (e.button !== 0) return;
    const t = e.target as HTMLElement;
    if (t.closest('button, a, input, select, textarea, canvas')) return;
    if (handle && !t.closest(handle)) return;
    onHandle.current = true;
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
    // preventDefault 는 하지 않음: 하면 click/dblclick 이 안 올라와서 더블클릭 제자리가 안 됨 (글자 선택 방지는 CSS user-select 로)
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

  // 포인터 캡처 중엔 click/dblclick 의 target 이 창 자체로 바뀌므로, 손잡이 여부는 pointerdown 때 기록한 값으로 판단
  const onDoubleClick = useCallback(() => {
    if (!onHandle.current) return;
    setOff({ x: 0, y: 0 });
  }, []);

  const moved = off.x !== 0 || off.y !== 0;
  return {
    moved, dragging,
    props: {
      onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onDoubleClick,
      style: { transform: moved ? `translate(${off.x}px, ${off.y}px)` : undefined } as React.CSSProperties,
    },
  };
}
