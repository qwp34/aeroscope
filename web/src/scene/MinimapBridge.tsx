import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { HOME_VIEW, minimap } from './minimapStore';

/* Canvas 안에 두는 연결부
   - 매 프레임: 화면 중심·보이는 폭·바라보는 방향을 minimap 에 기록
   - 미니맵 명령: panTo(평행이동) / orbit(중심 축 회전) / zoom(거리) / reset(처음 시점)
     모두 부드럽게 움직이고, 보는 각도·거리 등 나머지는 그대로 둠 */

interface Controls { target: THREE.Vector3; update: () => void; minDistance: number; maxDistance: number }
interface Pose { pos: THREE.Vector3; target: THREE.Vector3 }

const MOVE_SEC = 0.4;
const HOME: Pose = { pos: new THREE.Vector3(...HOME_VIEW.pos), target: new THREE.Vector3(...HOME_VIEW.target) };
const ease = (t: number) => 1 - Math.pow(1 - t, 3);                 // 빠르게 출발 → 부드럽게 멈춤

export function MinimapBridge() {
  const camera = useThree(s => s.camera) as THREE.PerspectiveCamera;
  const size = useThree(s => s.size);
  const controls = useThree(s => s.controls) as unknown as Controls | null;
  const move = useRef<{ from: Pose; to: Pose; t: number } | null>(null);

  useEffect(() => {
    if (!controls) return;
    const now = (): Pose => {                                         // 진행 중인 이동이 있으면 그 도착점 기준으로 이어 붙임
      const m = move.current;
      return m ? { pos: m.to.pos.clone(), target: m.to.target.clone() } : { pos: camera.position.clone(), target: controls.target.clone() };
    };
    const go = (to: Pose, smooth = true) => {
      if (!smooth) {
        move.current = null;
        controls.target.copy(to.target); camera.position.copy(to.pos); controls.update();
        return;
      }
      move.current = { from: { pos: camera.position.clone(), target: controls.target.clone() }, to, t: 0 };
    };

    minimap.panTo = (x, z, smooth) => {
      const p = now();
      const d = new THREE.Vector3(x - p.target.x, 0, z - p.target.z);
      go({ pos: p.pos.add(d), target: p.target.add(d) }, smooth);
    };
    minimap.orbit = rad => {
      const p = now();
      const off = p.pos.clone().sub(p.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), rad);
      go({ pos: p.target.clone().add(off), target: p.target });
    };
    minimap.zoom = factor => {
      const p = now();
      const off = p.pos.clone().sub(p.target);
      const len = THREE.MathUtils.clamp(off.length() * factor, controls.minDistance, controls.maxDistance);
      go({ pos: p.target.clone().add(off.setLength(len)), target: p.target });
    };
    minimap.reset = () => go({ pos: HOME.pos.clone(), target: HOME.target.clone() });

    return () => { minimap.panTo = minimap.orbit = minimap.zoom = minimap.reset = null; };
  }, [camera, controls]);

  useFrame((_, dt) => {
    if (!controls) return;
    const m = move.current;
    if (m) {
      // 회전은 중심에서의 거리를 유지하며 돌도록: 중심은 직선 보간, 카메라는 (방향 구면 보간 + 거리 보간)
      m.t = Math.min(1, m.t + dt / MOVE_SEC);
      const k = ease(m.t);
      controls.target.lerpVectors(m.from.target, m.to.target, k);
      const a = m.from.pos.clone().sub(m.from.target), b = m.to.pos.clone().sub(m.to.target);
      const len = THREE.MathUtils.lerp(a.length(), b.length(), k);
      const dir = new THREE.Vector3().copy(a).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(dir, b.clone().normalize());
      dir.applyQuaternion(new THREE.Quaternion().slerp(q, k));
      camera.position.copy(controls.target).addScaledVector(dir, len);
      controls.update();
      if (m.t >= 1) move.current = null;
    }

    // 미니맵에 넘길 값: 중심, 중심 거리에서 보이는 폭, 바라보는 방향
    const dist = camera.position.distanceTo(controls.target);
    minimap.target.copy(controls.target);
    minimap.viewH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    minimap.viewW = minimap.viewH * (size.width / Math.max(1, size.height));
    const hx = controls.target.x - camera.position.x, hz = controls.target.z - camera.position.z;
    if (Math.hypot(hx, hz) > 1e-4) minimap.heading.set(hx, hz).normalize();
  });

  return null;
}
