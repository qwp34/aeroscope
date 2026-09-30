import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import type { ComponentState, PartKind } from '../types';
import { partGeometries } from './partShapes';
import { edgeLines, fresnelMaterial, lineMaterial, STATE_COLOR } from './xray';
import { useLineResolution } from './Airframe';

/* 상세보기 팝업 안의 작은 회전 미리보기 (부품 하나만, 원래 크기로 확대) */

function Spin({ kind, state }: { kind: PartKind; state: ComponentState }) {
  const ref = useRef<THREE.Group>(null);

  const built = useMemo(() => {
    const geos = partGeometries(kind);
    const fill = fresnelMaterial(STATE_COLOR[state], 0.8);
    const line = lineMaterial(STATE_COLOR[state], 1.6, 0.95);
    const inner = new THREE.Group();
    geos.forEach(g => inner.add(new THREE.Mesh(g, fill)));
    inner.add(edgeLines(geos, 25, line));

    // 부품마다 크기가 달라서 경계 구 기준으로 화면에 꽉 차게 맞춤
    const sphere = new THREE.Box3().setFromObject(inner).getBoundingSphere(new THREE.Sphere());
    inner.position.copy(sphere.center).negate();
    const group = new THREE.Group().add(inner);
    group.scale.setScalar(0.74 / sphere.radius);
    return { group, fill, line };
  }, [kind, state]);

  useLineResolution(useMemo(() => [built.line], [built.line]));
  useEffect(() => () => { built.fill.dispose(); built.line.dispose(); }, [built]);

  useFrame((_, dt) => { if (ref.current) ref.current.rotation.y += dt * 0.6; });

  return (
    <group ref={ref} rotation={[0.35, 0.6, 0]}>
      <primitive object={built.group} />
    </group>
  );
}

export function PartPreview({ kind, state }: { kind: PartKind; state: ComponentState }) {
  return (
    <Canvas camera={{ position: [0, 0.35, 2.6], fov: 35 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
      <Spin kind={kind} state={state} />
    </Canvas>
  );
}
