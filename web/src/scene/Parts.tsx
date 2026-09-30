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

/** 부품마다 호흡 박자가 살짝 어긋나게 (ID로 고정 위상) */
const phaseOf = (id: string) => [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 997, 7) / 997 * Math.PI * 2;

interface PartProps {
  node: MappingNode;
  state: ComponentState;
  selected: boolean;
  onSelect: (id: string) => void;
  onDetail?: (id: string) => void;
}

function Part({ node, state, selected, onSelect, onDetail }: PartProps) {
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
    built.line.opacity = state === 'off' ? 0.4 : 0.95;
    glowMat.uniforms.uColor.value.setHex(c);
  }, [state, built, glowMat]);

  useEffect(() => () => glowMat.dispose(), [glowMat]);

  const lit = LIT.includes(state);
  const r = SCALE[node.kind] * 0.9;

  useFrame(({ clock, camera }) => {                     // 원인·영향·측정이상 = 호흡하는 글로우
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
      onDoubleClick={e => { e.stopPropagation(); onDetail?.(node.id); }}
      onPointerOver={e => { e.stopPropagation(); document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { document.body.style.cursor = ''; }}>
      <primitive object={built.group} scale={selected ? 1.35 : 1} />
      {lit && (
        <mesh ref={glow} material={glowMat} raycast={noRaycast} renderOrder={10}>
          <planeGeometry args={[r * 5.6, r * 5.6]} />
        </mesh>
      )}
      {(lit || selected) && (
        <Html center distanceFactor={9} position={[0, r * 1.6, 0]} zIndexRange={[20, 0]}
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
  onSelect: (id: string) => void;
  onDetail?: (id: string) => void;
}

export function Parts({ nodes, stateOf, selectedId, onSelect, onDetail }: Props) {
  return (
    <>
      {nodes.map(n => (
        <Part key={n.id} node={n} state={stateOf(n.id)} selected={n.id === selectedId} onSelect={onSelect} onDetail={onDetail} />
      ))}
    </>
  );
}
