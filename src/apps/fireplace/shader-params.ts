// The app.fireplace options mapped onto the shader flame (spec v1, FIR-5):
// intensity sets how fast the flame climbs and how tall it stands, hue tints
// it through the same three-phase palette the particle fire used, so a config
// already stored on a clock looks like itself on the new renderer.

import { flameColor, type Hue, type Intensity } from './fire-params';

export interface FlameUniforms {
  /** Upward scroll speed of the noise field. */
  speed: number;
  /** Flame height as a fraction of the disc above the logs. */
  height: number;
  /** Ramp from hottest to coolest, each 0..1 RGB. */
  core: [number, number, number];
  mid: [number, number, number];
  tail: [number, number, number];
}

const rgb = (hue: Hue, t: number): [number, number, number] => {
  const c = flameColor(hue, t);
  return [c.r / 255, c.g / 255, c.b / 255];
};

export function flameUniforms(intensity: Intensity, hue: Hue): FlameUniforms {
  const speed = intensity === 'calm' ? 0.9 : intensity === 'roaring' ? 1.9 : 1.3;
  const height = intensity === 'calm' ? 0.42 : intensity === 'roaring' ? 0.66 : 0.54;
  return { speed, height, core: rgb(hue, 0.1), mid: rgb(hue, 0.3), tail: rgb(hue, 0.45) };
}

/** True when this browser can run the shader flame; the app falls back to the
 *  particle fire otherwise. */
export function canRunShaderFire(): boolean {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl'));
  } catch {
    return false;
  }
}
