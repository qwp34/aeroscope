import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { ComponentState } from '../types';

/* X-ray 렌더 공용 도구
   - 외피: Fresnel 발광 + 굵은 꺾임선
   - 내부: 가는 꺾임선
   - 전체: 아주 옅은 삼각형 선 (질감) */

export const HOLO = 0x6fd3e8;
export const HOLO_HI = 0xbdf3ff;

export const STATE_COLOR: Record<ComponentState, number> = {
  cause: 0xff5c5c,
  affect: 0xffc53d,
  suspect: 0x4f7dff,
  ok: 0x3dd68c,
  off: 0x5e7095,
};

export function fresnelMaterial(color: number, opacity = 0.5): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity;
      varying vec3 vN; varying vec3 vV;
      void main(){
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.6);
        gl_FragColor = vec4(uColor, f * uOpacity + 0.02);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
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
export function wireLines(geos: THREE.BufferGeometry[], opacity: number): THREE.LineSegments {
  const arrays = geos.map(g => new THREE.WireframeGeometry(g).attributes.position.array as Float32Array);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(concat(arrays), 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({
    color: HOLO, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
}

export function lineMaterial(color: number, width: number, opacity: number): LineMaterial {
  return new LineMaterial({
    color, linewidth: width, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

function concat(arrays: Float32Array[]): Float32Array {
  const out = new Float32Array(arrays.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of arrays) { out.set(a, o); o += a.length; }
  return out;
}
