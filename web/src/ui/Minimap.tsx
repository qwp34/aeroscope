import { useEffect, useRef } from 'react';
import type { MappingNode, ViewState } from '../types';
import { minimap } from '../scene/minimapStore';
import { useDrag } from './useDrag';

/* 미니맵 (LoL 미니맵처럼)
   - 기체를 위에서 본 평면도 + 부품 점(상태 색) + 지금 화면에 보이는 영역(사각형)
   - 클릭: 그 위치로 카메라가 부드럽게 이동 / 드래그: 따라 움직임 / 부품 점 클릭: 그 부품 선택
   - 아래 버튼: 좌우 회전 · 축소 · 확대 · 처음 시점 / 미니맵 위에서 휠 = 확대·축소
   - 시야 사각형은 카메라 각도와 상관없이 항상 반듯하게 (보이는 영역을 감싸는 사각형) + 바라보는 방향 화살표
   - 기수가 위. 위에서 내려다본 그대로라 기체 오른쪽(+x)이 화면 왼쪽에 옴 */

const W = 176, H = 236, PAD = 12;
/* 버튼 아이콘 (선 아이콘, currentColor) */
const svg = (d: string) => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);
const ICON = {
  left: svg('M3.5 6.5A5 5 0 1 1 3 9.5M3.5 2.5v4h4'),
  right: svg('M12.5 6.5A5 5 0 1 0 13 9.5M12.5 2.5v4h-4'),
  minus: svg('M3.5 8h9'),
  plus: svg('M3.5 8h9M8 3.5v9'),
  home: svg('M2.5 7.5 8 3l5.5 4.5M4 6.5V13h8V6.5'),
};

const STATE_HEX: Record<ViewState, string> = {
  pending: '#7c7c7c',
  cause: '#ff5c5c', affect: '#ffc53d', suspect: '#4f7dff', ok: '#3dd68c', off: '#5e7095',
};

interface Props {
  nodes: MappingNode[];
  stateOf: (id: string) => ViewState;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onHome: () => void;                 // ⌂: 줌 해제 + 처음 시점 (App 의 resetView)
  zoomed: boolean;
  filter?: Set<ViewState> | null;     // 범례 필터: 이 상태가 아닌 점은 흐리게
}

export function Minimap({ nodes, stateOf, selectedId, onSelect, onHome, zoomed, filter = null }: Props) {
  const drag = useDrag({ handle: '.drag-handle' });
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ nodes, stateOf, selectedId, onSelect, filter });
  useEffect(() => { live.current = { nodes, stateOf, selectedId, onSelect, filter }; });

  useEffect(() => {
    const cv = canvas.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr; cv.height = H * dpr;

    // 좌표 변환 (기체 외피 범위에 맞춰 한 번 정함)
    let map = { s: 1, ox: 0, oy: 0, maxX: 0, maxZ: 0 };
    const toScreen = (x: number, z: number): [number, number] => [map.ox + (map.maxX - x) * map.s, map.oy + (map.maxZ - z) * map.s];
    const toWorld = (sx: number, sy: number): [number, number] => [map.maxX - (sx - map.ox) / map.s, map.maxZ - (sy - map.oy) / map.s];

    // 기체 평면도는 한 번만 그려서 재사용
    const sil = document.createElement('canvas');
    const drawSilhouette = () => {
      const tri = minimap.silhouette;
      if (!tri) return;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let i = 0; i < tri.length; i += 2) {
        minX = Math.min(minX, tri[i]); maxX = Math.max(maxX, tri[i]);
        minZ = Math.min(minZ, tri[i + 1]); maxZ = Math.max(maxZ, tri[i + 1]);
      }
      const s = Math.min((W - PAD * 2) / (maxX - minX), (H - PAD * 2) / (maxZ - minZ));
      map = { s, maxX, maxZ, ox: (W - (maxX - minX) * s) / 2, oy: (H - (maxZ - minZ) * s) / 2 };

      sil.width = W * dpr; sil.height = H * dpr;
      const g = sil.getContext('2d')!;
      g.scale(dpr, dpr);
      const path = new Path2D();
      for (let i = 0; i < tri.length; i += 6) {
        const [ax, ay] = toScreen(tri[i], tri[i + 1]);
        const [bx, by] = toScreen(tri[i + 2], tri[i + 3]);
        const [cx, cy] = toScreen(tri[i + 4], tri[i + 5]);
        path.moveTo(ax, ay); path.lineTo(bx, by); path.lineTo(cx, cy); path.closePath();
      }
      g.lineJoin = 'round';
      g.strokeStyle = '#8e979c'; g.lineWidth = 2; g.stroke(path);     // 1) 바깥으로 살짝 번진 윤곽
      g.fillStyle = '#2b2d2e';                                            // 2) 삼각형을 하나씩 채워서 안쪽을 덮음 → 윤곽선만 남음
      for (let i = 0; i < tri.length; i += 6) {                           //    (한 번에 채우면 삼각형 방향이 섞여 구멍이 생김)
        const [ax, ay] = toScreen(tri[i], tri[i + 1]);
        const [bx, by] = toScreen(tri[i + 2], tri[i + 3]);
        const [cx, cy] = toScreen(tri[i + 4], tri[i + 5]);
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(cx, cy); g.closePath(); g.fill();
      }
    };
    drawSilhouette();
    const onSil = () => drawSilhouette();
    minimap.listeners.add(onSil);

    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const { nodes: ns, stateOf: st, selectedId: sel, filter: ft } = live.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (!minimap.silhouette) return;
      ctx.globalAlpha = 0.9; ctx.drawImage(sil, 0, 0, W, H); ctx.globalAlpha = 1;   // 반투명 판 위라 살짝 비치게

      // 부품 점
      for (const n of ns) {
        const [x, y] = toScreen(n.pos[0], n.pos[2]);
        const s = st(n.id);
        const lit = s === 'cause' || s === 'affect' || s === 'suspect';
        ctx.globalAlpha = ft && !ft.has(s) && n.id !== sel ? 0.22 : 1;      // 범례 필터 밖이면 흐리게
        if (lit) { ctx.fillStyle = STATE_HEX[s] + '40'; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = STATE_HEX[s];
        ctx.beginPath(); ctx.arc(x, y, n.kind === 'sensor' ? 1.6 : 2.6, 0, Math.PI * 2); ctx.fill();
        if (n.id === sel) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.stroke(); }
      }
      ctx.globalAlpha = 1;

      // 지금 화면에 보이는 영역: 보이는 폭(가로 W·세로 H)을 바라보는 방향에 맞춰 돌린 뒤, 그걸 감싸는 반듯한 사각형
      const { x: hx, y: hz } = minimap.heading;                 // 바라보는 방향 (x, z)
      const ex = Math.abs(hz) * minimap.viewW / 2 + Math.abs(hx) * minimap.viewH / 2;
      const ez = Math.abs(hx) * minimap.viewW / 2 + Math.abs(hz) * minimap.viewH / 2;
      const [tx, ty] = toScreen(minimap.target.x, minimap.target.z);
      if (ex > 0) {
        // 미니맵 밖으로 넘치면 테두리 안쪽으로 잘라서, 크게 볼 때도 사각형 네 변이 보이게
        const x0 = Math.max(1.5, tx - ex * map.s), x1 = Math.min(W - 1.5, tx + ex * map.s);
        const y0 = Math.max(1.5, ty - ez * map.s), y1 = Math.min(H - 1.5, ty + ez * map.s);
        if (x1 > x0 && y1 > y0) {
          ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
          ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1;
          ctx.strokeRect(Math.round(x0) + 0.5, Math.round(y0) + 0.5, Math.round(x1 - x0) - 1, Math.round(y1 - y0) - 1);
        }
      }
      // 바라보는 방향 화살표 (화면: 오른쪽 = -x, 아래 = -z)
      const ax = -hx, ay = -hz, L = 14;
      ctx.strokeStyle = '#ffffff'; ctx.fillStyle = '#ffffff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + ax * L, ty + ay * L); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(tx + ax * (L + 4), ty + ay * (L + 4));
      ctx.lineTo(tx + ax * L - ay * 3.5, ty + ay * L + ax * 3.5);
      ctx.lineTo(tx + ax * L + ay * 3.5, ty + ay * L - ax * 3.5);
      ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(tx, ty, 2, 0, Math.PI * 2); ctx.fill();
    };
    frame();

    // 클릭·드래그로 카메라 이동, 부품 점 클릭은 선택
    let down: { x: number; y: number; moved: boolean } | null = null;
    const local = (e: PointerEvent): [number, number] => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const onDown = (e: PointerEvent) => {
      const [x, y] = local(e);
      down = { x, y, moved: false };
      cv.setPointerCapture(e.pointerId);
      minimap.panTo?.(...toWorld(x, y), true);
    };
    const onMove = (e: PointerEvent) => {
      if (!down) return;
      const [x, y] = local(e);
      if (!down.moved && Math.hypot(x - down.x, y - down.y) < 3) return;
      down.moved = true;
      minimap.panTo?.(...toWorld(x, y), false);
    };
    const onUp = (e: PointerEvent) => {
      if (down && !down.moved) {
        const [x, y] = local(e);
        let best: string | null = null; let bd = 7;
        for (const n of live.current.nodes) {
          const [sx, sy] = toScreen(n.pos[0], n.pos[2]);
          const d = Math.hypot(sx - x, sy - y);
          if (d < bd) { bd = d; best = n.id; }
        }
        if (best) live.current.onSelect(best);
      }
      down = null;
    };
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', onUp);
    cv.addEventListener('pointercancel', onUp);
    const onWheel = (e: WheelEvent) => { e.preventDefault(); minimap.zoom?.(e.deltaY > 0 ? 1.15 : 1 / 1.15); };
    cv.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      cancelAnimationFrame(raf);
      minimap.listeners.delete(onSil);
      cv.removeEventListener('pointerdown', onDown);
      cv.removeEventListener('pointermove', onMove);
      cv.removeEventListener('pointerup', onUp);
      cv.removeEventListener('pointercancel', onUp);
      cv.removeEventListener('wheel', onWheel);
    };
  }, []);

  return (
    <div className={`minimap${drag.moved ? ' is-moved' : ''}${drag.dragging ? ' is-dragging' : ''}`} {...drag.props}
      aria-label="미니맵: 클릭하거나 드래그하면 화면이 이동합니다. 제목줄을 끌면 미니맵 위치가 바뀝니다">
      <div className="minimap-head drag-handle" title="끌어서 옮기기 · 더블클릭하면 제자리"><span>MAP</span><span className="muted">클릭·드래그로 이동</span></div>
      <canvas ref={canvas} style={{ width: W, height: H }} />
      <div className="minimap-tools" role="toolbar" aria-label="시점 조작">
        <button onClick={() => minimap.orbit?.(Math.PI / 4)} title="왼쪽으로 회전 (45°)" aria-label="왼쪽으로 회전">{ICON.left}</button>
        <button onClick={() => minimap.orbit?.(-Math.PI / 4)} title="오른쪽으로 회전 (45°)" aria-label="오른쪽으로 회전">{ICON.right}</button>
        <span className="sep" />
        <button onClick={() => minimap.zoom?.(1.35)} title="축소" aria-label="축소">{ICON.minus}</button>
        <button onClick={() => minimap.zoom?.(1 / 1.35)} title="확대" aria-label="확대">{ICON.plus}</button>
        <span className="sep" />
        <button className={zoomed ? 'is-zoomed' : ''} onClick={onHome} title={zoomed ? '확대 해제 · 전체 뷰로' : '전체 뷰 (처음 시점)'} aria-label="전체 뷰">{ICON.home}</button>
      </div>
    </div>
  );
}
