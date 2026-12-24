import { useEffect, useRef } from 'react';
import type { FlameUniforms } from './shader-params';

// Spec v1 fireplace: one fragment shader draws the four layers back to front,
// hearth (near black with warm light low in the disc), flame (domain-warped
// noise climbing over a tapering mask), logs (two crossed capsules, rim-lit by
// the fire) and an ember bed that pulses slowly. The noise field never loops,
// so there is no seam to hide (FIR-1). Rendered at half resolution and 30 fps,
// only while the app is active (FIR-2); the CSS scales it to the panel.

const VERT = `
attribute vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }
`;

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;
uniform float uTime;
uniform float uSpeed;
uniform float uHeight;
uniform vec3 uCore;
uniform vec3 uMid;
uniform vec3 uTail;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int k = 0; k < 4; k++) { v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
  return v;
}
float capsule(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = vec2((uv.x - 0.5) * 2.0, uv.y);
  float t = uTime * uSpeed;
  const float BASE = 0.2;

  // Hearth: near black, a warm pool of light low in the disc.
  float pool = exp(-length(vec2(p.x * 0.8, (uv.y - 0.12) * 1.6)) * 2.6);
  vec3 col = uTail * pool * 0.32;

  // Flame.
  float y = (uv.y - BASE) / uHeight;
  vec2 q = vec2(p.x * 2.6, uv.y * 2.2 - t);
  float w = fbm(q + vec2(fbm(q * 0.7 + t * 0.2), 0.0) * 0.9);
  float n = fbm(vec2(p.x * 3.4 + (w - 0.5) * 1.4, uv.y * 3.0 - t * 1.3));
  float width = 0.5 * (1.0 - clamp(y, 0.0, 1.0) * 0.75);
  float sway = (w - 0.5) * 0.35 * clamp(y, 0.0, 1.0);
  float mask = 1.0 - smoothstep(width * 0.35, width, abs(p.x + sway));
  // The noise only roughens the flame's own edge: unenveloped, it lit loose
  // patches of fire anywhere in the hearth.
  float near = 1.0 - smoothstep(width * 0.6, width * 1.5, abs(p.x + sway));
  float heat = mask * (1.25 - y) + (n - 0.55) * 0.95 * near - max(y, 0.0) * 0.35;
  heat *= smoothstep(-0.08, 0.04, y);
  heat = clamp(heat, 0.0, 1.0);
  vec3 flame = heat < 0.4 ? mix(vec3(0.0), uTail, heat / 0.4)
             : heat < 0.75 ? mix(uTail, uMid, (heat - 0.4) / 0.35)
             : mix(uMid, uCore, (heat - 0.75) / 0.25);
  col += flame * smoothstep(0.02, 0.18, heat);

  // Logs: two crossed capsules sitting on the ember bed, dark, lit from above.
  float d = min(capsule(p, vec2(-0.5, 0.11), vec2(0.42, 0.19), 0.055),
                capsule(p, vec2(0.5, 0.1), vec2(-0.4, 0.2), 0.05));
  if (d < 0.0) {
    float rim = smoothstep(-0.03, 0.0, d) * clamp((uv.y - 0.1) * 8.0, 0.0, 1.0);
    float grain = 0.6 + 0.4 * noise(vec2(p.x * 40.0, uv.y * 6.0));
    col = vec3(0.07, 0.04, 0.03) * grain + uTail * rim * 0.55;
  }

  // Embers below the logs: slow pulse, never a flicker.
  float bed = smoothstep(0.62, 0.0, abs(p.x)) * smoothstep(0.13, 0.04, uv.y) * smoothstep(0.0, 0.04, uv.y);
  float glow = fbm(vec2(p.x * 9.0, uv.y * 9.0) + vec2(0.0, uTime * 0.12));
  col += mix(uTail, uMid, glow) * bed * pow(glow, 2.2) * 1.6;

  gl_FragColor = vec4(col, 1.0);
}
`;

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.warn('[fireplace] shader:', gl.getShaderInfoLog(s));
    return null;
  }
  return s;
}

export default function ShaderFire({ isActive, uniforms }: { isActive: boolean; uniforms: FlameUniforms }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!isActive) return;
    const canvas = canvasRef.current;
    const gl = canvas?.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!canvas || !gl) return;
    const SIZE = 540; // half of the 1080 px panel
    canvas.width = SIZE;
    canvas.height = SIZE;
    gl.viewport(0, 0, SIZE, SIZE);

    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    const prog = gl.createProgram();
    if (!vs || !fs || !prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const u = (name: string) => gl.getUniformLocation(prog, name);
    gl.uniform2f(u('uRes'), SIZE, SIZE);
    gl.uniform1f(u('uSpeed'), uniforms.speed);
    gl.uniform1f(u('uHeight'), uniforms.height);
    gl.uniform3fv(u('uCore'), uniforms.core);
    gl.uniform3fv(u('uMid'), uniforms.mid);
    gl.uniform3fv(u('uTail'), uniforms.tail);
    const uTime = u('uTime');

    let raf = 0;
    let last = 0;
    const start = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - last < 1000 / 30) return; // 30 fps is plenty for fire, and half the heat
      last = now;
      gl.uniform1f(uTime, (now - start) / 1000);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [isActive, uniforms]);

  return <canvas ref={canvasRef} className="h-full w-full" />;
}
