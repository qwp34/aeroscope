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
const GHOST = 0.2;                                      // 비활성 부품 투명도 배율 (20%)
// 라벨(Html)은 distanceFactor 없이 화면 고정 크기 → 줌인해도 거대해지지 않음
const FADE = 7;                                         // 투명도 전환 속도 (클수록 빠름)

/** 부품마다 호흡 박자가 살짝 어긋나게 (ID로 고정 위상) */
const phaseOf = (id: string) => [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 997, 7) / 997 * Math.PI * 2;

interface PartProps {
  node: MappingNode;
  state: ComponentState;
  selected: boolean;
  ghost: boolean;                                        // true = 검수 대상 아님 → 뒤로 물러남
  onSelect: (id: string) => void;
  onDetail?: (id: string) => void;
  onZoom?: (id: string) => void;
}

function Part({ node, state, selected, ghost, onSelect, onDetail, onZoom }: PartProps) {
  const fade = useRef(1);                                // 현재 투명도 배율 (목표값으로 부드럽게 따라감)
  const glow = useRef<THREE.Mesh>(null);
  const glowMat = useMemo(() => glowMaterial(STATE_COLOR.ok), []);
  const phase = useMemo(() => phaseOf(node.id), [node.id]);

  const built = useMemo(() => {
    const geos = partGeometries(node.kind);
    const fill = fresnelMaterial(STATE_COLOR.ok, 0.75);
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
    built.fill.uniforms.uColor.value.setHex(c);
    built.line.color.setHex(c);
    glowMat.uniforms.uColor.value.setHex(c);
  }, [state, built, glowMat]);

  useEffect(() => () => glowMat.dispose(), [glowMat]);

  const lit = LIT.includes(state);
  const r = SCALE[node.kind] * 0.9;

  useFrame(({ clock, camera }, dt) => {
    // 고스팅: 목표 투명도로 지수 감쇠 (ease-out 느낌, 프레임 속도와 무관)
    const goal = ghost ? GHOST : 1;
    if (Math.abs(fade.current - goal) > 0.002) fade.current += (goal - fade.current) * (1 - Math.exp(-dt * FADE));
    else fade.current = goal;
    built.fill.uniforms.uOpacity.value = 0.75 * fade.current;
    built.line.opacity = (state === 'off' ? 0.4 : 0.95) * fade.current;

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
      onPointerOver={e => { e.stopPropagation(); document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { document.body.style.cursor = ''; }}>
      <primitive object={built.group} scale={selected ? 1.35 : 1} />
      {lit && (
        <mesh ref={glow} material={glowMat} raycast={noRaycast} renderOrder={10}>
          <planeGeometry args={[r * 5.6, r * 5.6]} />
        </mesh>
      )}
      {(lit || selected) && (
        <Html center position={[0, r * 1.6, 0]} zIndexRange={[20, 0]}
          style={{ pointerEvents: selected && onDetail ? 'auto' : 'none' }}>
          <div className={`tag tag-${state}${selected ? ' is-selected' : ''}`}>
            {node.id}
            {selected && onDetail && (
              <button className="tag-btn" onClick={e => { e.stopPropagation(); onDetail(node.id); }}>상세보기</button>
            )}
          </div>
        </Html>
      )}
    </group>
  );
}

interface Props {
  nodes: MappingNode[];
  stateOf: (id: string) => ComponentState;
  selectedId: string | null;
  dimOthers?: boolean;                                    // 배치 모드에선 끔
  onSelect: (id: string) => void;
  onDetail?: (id: string) => void;
  onZoom?: (id: string) => void;
}

export function Parts({ nodes, stateOf, selectedId, dimOthers = true, onSelect, onDetail, onZoom }: Props) {
  // 검수 대상 = 판정이 난 부품(원인·영향·측정이상) + 선택한 부품. 대상이 하나도 없으면 디밍 안 함
  const focus = new Set(nodes.filter(n => LIT.includes(stateOf(n.id))).map(n => n.id));
  if (selectedId) focus.add(selectedId);
  const dimming = dimOthers && focus.size > 0;

  return (
    <>
      {nodes.map(n => (
        <Part key={n.id} node={n} state={stateOf(n.id)} selected={n.id === selectedId}
          ghost={dimming && !focus.has(n.id)} onSelect={onSelect} onDetail={onDetail} onZoom={onZoom} />
      ))}
    </>
  );
}
