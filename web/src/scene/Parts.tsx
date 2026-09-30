import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type { ComponentState, MappingNode } from '../types';
import { partGeometries, SCALE } from './partShapes';
import { edgeLines, fresnelMaterial, glowMaterial, lineMaterial, STATE_COLOR } from './xray';
import { useLineResolution } from './Airframe';

const LIT: ComponentState[] = ['cause', 'affect', 'suspect'];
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
  state: ComponentState;
  selected: boolean;
  ghost: boolean;                                        // true = 검수 대상 아님 → 뒤로 물러남
  hovered: boolean;
  onSelect: (id: string) => void;
  onZoom?: (id: string) => void;
  onHover?: (id: string | null) => void;
}

function Part({ node, state, selected, ghost, hovered, onSelect, onZoom, onHover }: PartProps) {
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

  useEffect(() => {                                     // 상태 → 색
    const c = STATE_COLOR[state];
    base.setHex(c);
    built.fill.uniforms.uColor.value.setHex(c);
    built.line.color.setHex(c);
    glowMat.uniforms.uColor.value.setHex(c);
  }, [state, built, glowMat, base]);

  useEffect(() => () => glowMat.dispose(), [glowMat]);

  const lit = LIT.includes(state);
  const r = SCALE[node.kind] * 0.9;

  useFrame(({ clock, camera }, dt) => {
    // 고스팅: 목표 투명도로 지수 감쇠 (ease-out 느낌, 프레임 속도와 무관). 호버하면 흐린 부품도 잠깐 선명하게
    const goal = ghost && !hovered ? GHOST : 1;
    if (Math.abs(fade.current - goal) > 0.002) fade.current += (goal - fade.current) * (1 - Math.exp(-dt * FADE));
    else fade.current = goal;

    // 호버 하이라이트: 윤곽선이 굵어지고 하얗게 달아오름 + 면이 밝아짐
    const hg = hovered ? 1 : 0;
    if (Math.abs(hover.current - hg) > 0.002) hover.current += (hg - hover.current) * (1 - Math.exp(-dt * HOVER_IN));
    else hover.current = hg;
    const h = hover.current;

    built.fill.uniforms.uOpacity.value = Math.min(1, FILL * fade.current * (1 + 0.3 * h));
    built.fill.uniforms.uColor.value.copy(base).lerp(WHITE, 0.22 * h);
    built.line.opacity = Math.min(1, (state === 'off' ? 0.4 : 0.95) * fade.current + 0.3 * h);
    built.line.color.copy(base).lerp(WHITE, 0.45 * h);
    built.line.linewidth = 1.4 + 1.6 * h;

    // 원인·영향·측정이상 = 호흡하는 글로우
    if (!glow.current) return;
    glow.current.lookAt(camera.position);
    const t = clock.elapsedTime * 1.9 + phase;
    // 사인 하나보다 느슨하게: 들숨은 천천히, 날숨은 부드럽게 + 작은 떨림 하나 더
    const breath = Math.pow(0.5 - 0.5 * Math.cos(t), 1.6) * 0.85 + (0.5 + 0.5 * Math.sin(t * 2.3)) * 0.15;
    glow.current.scale.setScalar(0.82 + breath * 0.32);
    glowMat.uniforms.uIntensity.value = (state === 'cause' ? 0.6 : 0.45) + breath * 0.45;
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
        /* 선택 마커: 부품 위에 떠서 까딱이는 작은 핀 (화면 고정 크기) */
        <Html center position={[0, r * 2.0, 0]} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <div className={`sel-marker st-${state}`} aria-hidden><i /></div>
        </Html>
      )}
    </group>
  );
}

interface Props {
  nodes: MappingNode[];
  stateOf: (id: string) => ComponentState;
  selectedId: string | null;
  hoverId: string | null;
  dimOthers?: boolean;                                    // 배치 모드에선 끔
  onSelect: (id: string) => void;
  onZoom?: (id: string) => void;
  onHover?: (id: string | null) => void;
}

export function Parts({ nodes, stateOf, selectedId, hoverId, dimOthers = true, onSelect, onZoom, onHover }: Props) {
  // 검수 대상 = 판정이 난 부품(원인·영향·측정이상) + 선택한 부품. 대상이 하나도 없으면 디밍 안 함
  const focus = new Set(nodes.filter(n => LIT.includes(stateOf(n.id))).map(n => n.id));
  if (selectedId) focus.add(selectedId);
  const dimming = dimOthers && focus.size > 0;

  return (
    <>
      {nodes.map(n => (
        <Part key={n.id} node={n} state={stateOf(n.id)} selected={n.id === selectedId}
          ghost={dimming && !focus.has(n.id)} hovered={n.id === hoverId}
          onSelect={onSelect} onZoom={onZoom} onHover={onHover} />
      ))}
    </>
  );
}
