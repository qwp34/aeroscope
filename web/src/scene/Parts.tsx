import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type { ComponentState, MappingNode } from '../types';
import { partGeometries, SCALE } from './partShapes';
import { edgeLines, fresnelMaterial, lineMaterial, STATE_COLOR } from './xray';
import { useLineResolution } from './Airframe';

const LIT: ComponentState[] = ['cause', 'affect', 'suspect'];

interface PartProps {
  node: MappingNode;
  state: ComponentState;
  selected: boolean;
  onSelect: (id: string) => void;
  onDetail?: (id: string) => void;
}

function Part({ node, state, selected, onSelect, onDetail }: PartProps) {
  const ring = useRef<THREE.Mesh>(null);

  const built = useMemo(() => {
    const geos = partGeometries(node.kind);
    const fill = fresnelMaterial(STATE_COLOR.ok, 0.75);
    const line = lineMaterial(STATE_COLOR.ok, 1.4, 0.95);
    const group = new THREE.Group();
    geos.forEach(g => group.add(new THREE.Mesh(g, fill)));
    group.add(edgeLines(geos, 25, line));
    return { group, fill, line };
  }, [node.kind]);

  useLineResolution(useMemo(() => [built.line], [built.line]));

  useEffect(() => {                                     // 상태 → 색
    const c = STATE_COLOR[state];
    built.fill.uniforms.uColor.value.setHex(c);
    built.line.color.setHex(c);
    built.line.opacity = state === 'off' ? 0.4 : 0.95;
  }, [state, built]);

  const lit = LIT.includes(state);
  const r = SCALE[node.kind] * 0.9;

  useFrame(({ clock, camera }) => {                     // 원인·영향·측정이상 = 맥동 링
    if (!ring.current) return;
    ring.current.lookAt(camera.position);
    const k = 1 + Math.sin(clock.elapsedTime * 3) * 0.18;
    ring.current.scale.setScalar(k);
    (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.35 + Math.sin(clock.elapsedTime * 3) * 0.25;
  });

  return (
    <group position={node.pos}
      onClick={e => { e.stopPropagation(); onSelect(node.id); }}
      onDoubleClick={e => { e.stopPropagation(); onDetail?.(node.id); }}
      onPointerOver={e => { e.stopPropagation(); document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { document.body.style.cursor = ''; }}>
      <primitive object={built.group} scale={selected ? 1.35 : 1} />
      {lit && (
        <mesh ref={ring}>
          <ringGeometry args={[r, r * 1.12, 40]} />
          <meshBasicMaterial color={STATE_COLOR[state]} transparent depthWrite={false} side={THREE.DoubleSide} />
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
