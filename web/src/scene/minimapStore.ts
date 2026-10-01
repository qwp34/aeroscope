import * as THREE from 'three';

/** 처음 시점 (전체 뷰). 뷰어 초기 카메라·줌 해제·전체 뷰 버튼·미니맵 ⌂ 가 모두 이 값을 씀 */
/* 처음 시점. target = 회전 중심: 기체 앞머리가 아니라 점검 부품 무리의 가운데(BAT2 z 2.75 ~ ST516 z -0.45)
   → 드래그 회전 때 기체가 제자리에서 도는 느낌 */
export const HOME_VIEW = { pos: [11.2, 8, 12] as [number, number, number], target: [0, 2.3, 0.9] as [number, number, number] };

/* 3D 캔버스(카메라) ↔ 미니맵(DOM) 사이 공유 상태
   - 카메라가 보는 곳·보이는 폭·바라보는 방향은 매 프레임 여기 적어두고, 미니맵이 자기 rAF 루프에서 읽음 (React 리렌더 없음)
   - 미니맵 버튼·클릭은 아래 명령 함수로 카메라를 움직임 (MinimapBridge 가 채워 넣음) */

export const minimap = {
  /** 기체 외피를 위에서 본 삼각형들 (x, z, x, z, ...) */
  silhouette: null as Float32Array | null,
  /** 화면 중심(회전 중심) */
  target: new THREE.Vector3(),
  /** 화면 중심 거리에서 보이는 가로·세로 폭 (미터). 미니맵엔 항상 반듯한 사각형으로 그림 */
  viewW: 0,
  viewH: 0,
  /** 카메라가 바라보는 방향 (위에서 본 x, z 단위벡터) */
  heading: new THREE.Vector2(0, -1),

  panTo: null as null | ((x: number, z: number, smooth: boolean) => void),
  /** 중심을 축으로 좌우 회전 (라디안, + = 반시계) */
  orbit: null as null | ((rad: number) => void),
  /** 확대·축소 (factor < 1 이면 가까이) */
  zoom: null as null | ((factor: number) => void),
  /** 처음 시점으로 */
  reset: null as null | (() => void),

  listeners: new Set<() => void>(),
  setSilhouette(tris: Float32Array) {
    this.silhouette = tris;
    this.listeners.forEach(f => f());
  },
};
