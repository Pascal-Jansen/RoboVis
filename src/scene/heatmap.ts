/** Heatmap on the floor. */
import * as THREE from "three";

const MAX_POINTS = 4096;

export type HeatPoint = { x: number; y: number; radius: number; intensity: number };

const VERT =  `
varying vec2 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xy;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG =  `
precision highp float;
varying vec2 vWorld;
uniform sampler2D uPoints;   // rgba = x, y, radius, intensity
uniform sampler2D uRamp;
uniform int uCount;
uniform float uTexSize;
uniform float uOpacity;

void main() {
  float h = 0.0;
  for (int i = 0; i < ${MAX_POINTS}; i++) {
    if (i >= uCount) break;
    float fi = float(i);
    vec2 uv = vec2(mod(fi, uTexSize) + 0.5, floor(fi / uTexSize) + 0.5) / uTexSize;
    vec4 p = texture2D(uPoints, uv);
    float d = distance(vWorld, p.xy);
    h += (1.0 - clamp(d / max(p.z, 0.001), 0.0, 1.0)) * p.w;
  }
  h = clamp(h, 0.0, 1.0);
  if (h < 0.01) discard;                       // let the floor show through
  vec4 c = texture2D(uRamp, vec2(h, 0.5));
  gl_FragColor = vec4(c.rgb, c.a * uOpacity * smoothstep(0.0, 0.15, h));
}`;

function rampTexture(): THREE.DataTexture {
  const stops: [number, [number, number, number, number]][] = [
    [0.0, [0, 0, 0, 0]],
    [0.25, [52, 199, 89, 90]],
    [0.55, [255, 214, 10, 190]],
    [1.0, [255, 59, 48, 235]],
  ];
  const N = 256;
  const data = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    let a = stops[0], b = stops[stops.length - 1];
    for (let s = 0; s < stops.length - 1; s++) {
      if (t >= stops[s][0] && t <= stops[s + 1][0]) { a = stops[s]; b = stops[s + 1]; break; }
    }
    const f = b[0] === a[0] ? 0 : (t - a[0]) / (b[0] - a[0]);
    for (let c = 0; c < 4; c++) data[i * 4 + c] = a[1][c] + (b[1][c] - a[1][c]) * f;
  }
  const tex = new THREE.DataTexture(data, N, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

export class Heatmap {
  readonly mesh: THREE.Mesh;
  private points: THREE.DataTexture;
  private data: Float32Array<ArrayBuffer>;
  private size: number;
  private material: THREE.ShaderMaterial;

  constructor(width: number, length: number) {
    this.size = Math.ceil(Math.sqrt(MAX_POINTS));
    this.data = new Float32Array(new ArrayBuffer(this.size * this.size * 4 * 4));
    this.points = new THREE.DataTexture(this.data, this.size, this.size, THREE.RGBAFormat, THREE.FloatType);
    this.points.needsUpdate = true;

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uPoints: { value: this.points },
        uRamp: { value: rampTexture() },
        uCount: { value: 0 },
        uTexSize: { value: this.size },
        uOpacity: { value: 0.85 },
      },
    });

    const geo = new THREE.PlaneGeometry(length, width, 1, 1);
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.set(length / 2, 0, 0.012);
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
  }

  set(points: HeatPoint[]) {
    const n = Math.min(points.length, MAX_POINTS);
    for (let i = 0; i < n; i++) {
      const p = points[i];
      this.data[i * 4] = p.x;
      this.data[i * 4 + 1] = p.y;
      this.data[i * 4 + 2] = p.radius;
      this.data[i * 4 + 3] = p.intensity;
    }
    this.points.needsUpdate = true;
    this.material.uniforms.uCount.value = n;
    this.mesh.visible = n > 0;
  }

  set opacity(v: number) { this.material.uniforms.uOpacity.value = v; }
  dispose() { this.material.dispose(); this.points.dispose(); this.mesh.geometry.dispose(); }
}
