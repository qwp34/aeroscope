import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type { MappingNode, ViewState } from '../types';
import { partGeometries, SCALE } from './partShapes';
import { edgeLines, fresnelMaterial, glowMaterial, lineMaterial, STATE_COLOR } from './xray';
import { useLineResolution } from './Airframe';

const LIT: ViewState[] = ['cause', 'affect', 'suspect'];
const noRaycast = () => null;                           // 글로우는 클릭을 가로채지 않음
const GHOST = 0.45;                                     // 비활성 부품 투명도 배율 (45%: 뒤로 물러나되 형체는 보이게)
const FADE = 7;                                         // 투명도 전환 속도 (클수록 빠름)
const FILL = 0.9;                                       // 부품 면 불투명도
const HOVER_IN = 14;                                    // 호버 하이라이트 켜지는 속도
const WHITE = new THREE.Color(0xffffff);

/** 부품마다 호흡 박자가 살짝 어긋나게 (ID로 고정 위상) */
const phaseOf = (id: string) => [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 997, 7) / 997 * Math.PI * 2;

interface PartProps {
  node: MappingNode;
  state: ViewState;
  selected: boolean;
  ghost: boolean;                                        // true = 검수 대상 아님 → 뒤로 물러남
  ghostLevel?: number;                                   // 물러나는 정도 (범례 필터 땐 더 깊게)
  hovered: boolean;
  hit: boolean;                                          // 점검 스캔이 방금 이 부품에 닿음
  onSelect: (id: string) => void;
  onZoom?: (id: string) => void;
  onHover?: (id: string | null) => void;
}

function Part({ node, state, selected, ghost, ghostLevel = GHOST, hovered, hit, onSelect, onZoom, onHover }: PartProps) {
  const flash = useRef(0);                               // 스캔이 지나갈 때 하얗게 번쩍 (1 → 0)
  const pop = useRef(0);                                 // 불이 켜지는 순간 글로우가 확 퍼짐 (1 → 0)
  const fade = useRef(1);                                // 현재 투명도 배율 (목표값으로 부드럽게 따라감)
  const hover = useRef(0);                               // 0~1 호버 하이라이트 정도
  const base = useMemo(() => new THREE.Color(), []);
  const glow = useRef<THREE.Mesh>(null);
  const glowMat = useMemo(() => glowMaterial(STATE_COLOR.ok), []);
  const phase = useMemo(() => phaseOf(node.id), [node.id]);

  const built = useMemo(() => {
    const geos = partGeometries(node.kind);
    const fill = fresnelMaterial(STATE_COLOR.ok, FILL, 0.42);   // 속이 찬 덩어리처럼 (정면도 42% 불투명)
    const line = lineMaterial(STATE_COLOR.ok, 1.4, 0.95);
    const group = new THREE.Group();
    geos.forEach(g => group.add(new THREE.Mesh(g, fill)));
    group.add(edgeLines(geos, 25, line));
    group.traverse(o => { o.renderOrder = 20; });          // 부품은 글로우(10) 위에 그려서 안 묻히게
    return { group, fill, line };
  }, [node.kind]);

  useLineResolution(useMemo(() => [built.line], [built.line]));

  useLayoutEffect(() => {                               // 상태 → 색 (다음 프레임 그리기 전에 바꿔서 옛 색이 번쩍이지 않게)
    const c = STATE_COLOR[state];
    base.setHex(c);
    built.fill.uniforms.uColor.value.setHex(c);
    built.line.color.setHex(c);
    glowMat.uniforms.uColor.value.setHex(c);
  }, [state, built, glowMat, base]);

  useEffect(() => () => glowMat.dispose(), [glowMat]);

  const lit = LIT.includes(state);
  const r = SCALE[node.kind] * 0.9;

  useEffect(() => { if (hit) flash.current = 1; }, [hit]);
  useEffect(() => { if (lit) pop.current = 1; }, [lit]);

  useFrame(({ clock, camera }, dt) => {
    // 고스팅: 목표 투명도로 지수 감쇠 (ease-out 느낌, 프레임 속도와 무관). 호버하면 흐린 부품도 잠깐 선명하게
    const goal = ghost && !hovered ? ghostLevel : 1;
    if (Math.abs(fade.current - goal) > 0.002) fade.current += (goal - fade.current) * (1 - Math.exp(-dt * FADE));
    else fade.current = goal;

    // 호버 하이라이트: 윤곽선이 굵어지고 하얗게 달아오름 + 면이 밝아짐
    const hg = hovered ? 1 : 0;
    if (Math.abs(hover.current - hg) > 0.002) hover.current += (hg - hover.current) * (1 - Math.exp(-dt * HOVER_IN));
    else hover.current = hg;
    flash.current = Math.max(0, flash.current - dt * 2.4);
    pop.current = Math.max(0, pop.current - dt * 1.6);
    const h = Math.max(hover.current, flash.current);      // 호버와 스캔 번쩍임은 같은 하이라이트를 씀

    const dim = state === 'pending' ? 0.55 : 1;              // 미점검은 한 톤 죽여서 '아직 안 봄' 느낌
    built.fill.uniforms.uOpacity.value = Math.min(1, FILL * dim * Math.max(fade.current, flash.current) * (1 + 0.3 * h));
    built.fill.uniforms.uColor.value.copy(base).lerp(WHITE, 0.22 * h + 0.35 * flash.current);
    built.line.opacity = Math.min(1, (state === 'off' ? 0.4 : state === 'pending' ? 0.6 : 0.95) * Math.max(fade.current, flash.current) + 0.3 * h);
    built.line.color.copy(base).lerp(WHITE, Math.max(0.45 * h, 0.85 * flash.current));
    built.line.linewidth = 1.4 + 1.6 * h;

    // 원인·영향·측정이상 = 호흡하는 글로우
    if (!glow.current) return;
    glow.current.lookAt(camera.position);
    const t = clock.elapsedTime * 1.9 + phase;
    // 사인 하나보다 느슨하게: 들숨은 천천히, 날숨은 부드럽게 + 작은 떨림 하나 더
    const breath = Math.pow(0.5 - 0.5 * Math.cos(t), 1.6) * 0.85 + (0.5 + 0.5 * Math.sin(t * 2.3)) * 0.15;
    const pp = pop.current * pop.current;                  // 켜지는 순간: 크게 확 퍼졌다가 호흡으로 가라앉음
    glow.current.scale.setScalar(0.82 + breath * 0.32 + pp * 0.9);
    // 범례 필터 등으로 물러난 부품은 글로우도 같이 죽임 (fade 0.45 → 글로우는 더 약하게)
    const vis = Math.max(fade.current, flash.current); const g = vis * vis;
    glowMat.uniforms.uIntensity.value = ((state === 'cause' ? 0.6 : 0.45) + breath * 0.45 + pp * 0.6) * g;
  });

  return (
    <group position={node.pos}
      onClick={e => { e.stopPropagation(); onSelect(node.id); }}
      onDoubleClick={e => { e.stopPropagation(); onZoom?.(node.id); }}
      onPointerOver={e => { e.stopPropagation(); document.body.style.cursor = 'pointer'; onHover?.(node.id); }}
      onPointerOut={() => { document.body.style.cursor = ''; onHover?.(null); }}>
      <primitive object={built.group} scale={selected ? 1.35 : 1} />
      {lit && (
        <mesh ref={glow} material={glowMat} raycast={noRaycast} renderOrder={10}>
          <planeGeometry args={[r * 5.6, r * 5.6]} />
        </mesh>
      )}
      {selected && (
        /* 선택 마커: 부품 위에 고정된 흰 핀 (화면 고정 크기, 움직이지 않음) */
        <Html center position={[0, r * 2.0, 0]} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <div className="sel-marker" aria-hidden><i /></div>
        </Html>
      )}
    </group>
  );
}

interface Props {
  nodes: MappingNode[];
  stateOf: (id: string) => ViewState;
  selectedId: string | null;
  hoverId: string | null;
  scanned?: Set<string> | null;                           // 점검 스캔이 이미 지나간 부품
  dimOthers?: boolean;                                    // 배치 모드에선 끔
  filter?: Set<ViewState> | null;                         // 범례 필터: 이 상태들만 또렷하게 (null = 필터 없음)
  onSelect: (id: string) => void;
  onZoom?: (id: string) => void;
  onHover?: (id: string | null) => void;
}

export function Parts({ nodes, stateOf, selectedId, hoverId, scanned = null, dimOthers = true, filter = null, onSelect, onZoom, onHover }: Props) {
  // 검수 대상 = 판정이 난 부품(원인·영향·측정이상) + 선택한 부품. 대상이 하나도 없으면 디밍 안 함
  // 범례 필터가 켜져 있으면 그 상태의 부품(+선택 부품)만 대상
  const focus = new Set(nodes.filter(n => (filter ? filter.has(stateOf(n.id)) : LIT.includes(stateOf(n.id)))).map(n => n.id));
  if (selectedId) focus.add(selectedId);
  const dimming = dimOthers && (focus.size > 0 || !!filter);

  return (
    <>
      {nodes.map(n => (
        <Part key={n.id} node={n} state={stateOf(n.id)} selected={n.id === selectedId}
          ghost={dimming && !focus.has(n.id)} ghostLevel={filter ? 0.22 : GHOST} hovered={n.id === hoverId} hit={!!scanned?.has(n.id)}
          onSelect={onSelect} onZoom={onZoom} onHover={onHover} />
      ))}
    </>
  );
}
