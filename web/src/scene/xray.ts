import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { ViewState } from '../types';

/* X-ray 렌더 공용 도구
   - 외피: Fresnel 발광 + 굵은 꺾임선
   - 내부: 가는 꺾임선
   - 전체: 아주 옅은 삼각형 선 (질감) */

export const HOLO = 0x6fd3e8;
export const HOLO_HI = 0xbdf3ff;
/** 도면 선 색 (CAD 느낌: 거의 무채색, 아주 살짝 차가운 회색) */
export const DRAFT = 0xd4d9dc;
export const DRAFT_DIM = 0x8e979c;

export const STATE_COLOR: Record<ViewState, number> = {
  pending: 0x7c7c7c,                                   // 미점검: 무채색 회색
  cause: 0xff5c5c,
  affect: 0xffc53d,
  suspect: 0x4f7dff,
  ok: 0x3dd68c,
  off: 0x5e7095,
};

/** Fresnel 반투명 면. base = 정면에서도 남는 기본 불투명도
    (0 = 가장자리만 빛나는 X-ray 유리 / 0.4 = 속이 찬 덩어리처럼 보임) */
export function fresnelMaterial(color: number, opacity = 0.5, base = 0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uBase: { value: base } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity; uniform float uBase;
      varying vec3 vN; varying vec3 vV;
      void main(){
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.6);
        gl_FragColor = vec4(uColor, (uBase + (1.0 - uBase) * f) * uOpacity + 0.02);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/** 여러 지오메트리의 꺾임 모서리를 하나의 굵은 선 객체로 */
export function edgeLines(geos: THREE.BufferGeometry[], angle: number, mat: LineMaterial): LineSegments2 {
  const arrays = geos.map(g => new THREE.EdgesGeometry(g, angle).attributes.position.array as Float32Array);
  const g = new LineSegmentsGeometry();
  g.setPositions(concat(arrays));
  return new LineSegments2(g, mat);
}

/** 여러 지오메트리의 삼각형 선 전체 (1px) */
export function wireLines(geos: THREE.BufferGeometry[], opacity: number, color = DRAFT_DIM): THREE.LineSegments {
  const arrays = geos.map(g => new THREE.WireframeGeometry(g).attributes.position.array as Float32Array);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(concat(arrays), 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({
    color, transparent: true, opacity, depthWrite: false,          // 일반 합성: 겹쳐도 번지지 않음
  }));
}

/** 굵기 있는 선 재질. glow = true 면 가산 합성(겹치면 밝아짐, 발광 느낌) / false 면 또렷한 도면 선 */
export function lineMaterial(color: number, width: number, opacity: number, glow = true): LineMaterial {
  return new LineMaterial({
    color, linewidth: width, transparent: true, opacity, depthWrite: false,
    blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

function concat(arrays: Float32Array[]): Float32Array {
  const out = new Float32Array(arrays.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of arrays) { out.set(a, o); o += a.length; }
  return out;
}

/** 에어브러시 글로우 (부품 이상 표시)
    - 평면 하나에 radial gradient: 가운데는 진하고 가장자리는 안개처럼 0으로 사라짐
    - 일반 합성이라 밝은 기체 선 위에서도 색이 하얗게 날아가지 않음. 기체에 가려지지 않게 깊이 테스트 끔 */
export function glowMaterial(color: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uIntensity: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;                 // 0 = 중심, 1 = 가장자리
        float core = exp(-d * d * 9.0);                    // 선명한 중심
        float mist = pow(1.0 - smoothstep(0.0, 1.0, d), 2.2); // 넓게 퍼지는 안개
        float a = clamp((core * 0.7 + mist * 0.5) * uIntensity, 0.0, 0.92);
        vec3 c = mix(uColor, vec3(1.0), core * 0.18);      // 중심은 살짝 달아오름
        gl_FragColor = vec4(c, a);
      }`,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
}
