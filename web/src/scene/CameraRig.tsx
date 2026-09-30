import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { MappingNode } from '../types';
import { partBox } from './partShapes';
import { HOME_VIEW } from './minimapStore';

/* 더블클릭 줌인 / 원래 뷰 복귀
   - 부품 바운딩 박스 → 경계 구 반지름으로 "화면에 크게" 보이는 거리 계산
   - 지금 보던 방향 그대로 다가감 (갑자기 반대편으로 휙 돌지 않게)
   - 해제하면 항상 전체 뷰(처음 시점)로 돌아감 */

const DURATION = 0.9;                                   // 초
const FILL = 0.28;                                      // 부품이 화면 높이에서 차지할 비율
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);   // easeInOutCubic

/** OrbitControls 중 여기서 쓰는 부분만 (drei 내부 타입에 안 묶이게) */
interface Controls { target: THREE.Vector3; enabled: boolean; update: () => void }
interface Pose { pos: THREE.Vector3; target: THREE.Vector3 }
interface Flight { from: Pose; to: Pose; t: number }

export function CameraRig({ node }: { node: MappingNode | null }) {
  const camera = useThree(s => s.camera) as THREE.PerspectiveCamera;
  const controls = useThree(s => s.controls) as unknown as Controls | null;
  const zoomed = useRef(false);                         // 지금 부품에 줌인한 상태인지
  const flight = useRef<Flight | null>(null);

  useEffect(() => {
    if (!controls) return;
    const now: Pose = { pos: camera.position.clone(), target: controls.target.clone() };

    if (node) {
      zoomed.current = true;
      const box = partBox(node.kind).translate(new THREE.Vector3(...node.pos));
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      const fov = THREE.MathUtils.degToRad(camera.fov);
      const dist = Math.max(sphere.radius / Math.tan(fov / 2) / FILL, 0.8);
      const dir = now.pos.clone().sub(now.target).normalize();
      flight.current = { from: now, to: { pos: sphere.center.clone().addScaledVector(dir, dist), target: sphere.center.clone() }, t: 0 };
    } else if (zoomed.current) {                        // 줌 해제 → 항상 전체 뷰(처음 시점)로
      const to: Pose = { pos: new THREE.Vector3(...HOME_VIEW.pos), target: new THREE.Vector3(...HOME_VIEW.target) };
      flight.current = { from: now, to, t: 0 };
      zoomed.current = false;
    }
  }, [node, camera, controls]);

  useFrame((_, dt) => {
    const f = flight.current;
    if (!f || !controls) return;
    f.t = Math.min(1, f.t + dt / DURATION);
    const k = ease(f.t);
    camera.position.lerpVectors(f.from.pos, f.to.pos, k);
    controls.target.lerpVectors(f.from.target, f.to.target, k);
    controls.enabled = f.t >= 1;                          // 이동 중엔 드래그 막음
    controls.update();
    if (f.t >= 1) flight.current = null;
  });

  return null;
}
