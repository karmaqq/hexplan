export const PANEL_SLIDE_TIME = 0.6;
export const PANEL_HOLD = 2.5;
export const PANEL_REACH = 2.2;
export const PANEL_CLEAR = 1.4;

export const LASER_ON = 1.2;
export const LASER_PERIOD = 3.0;
export const LASER_WARN = 0.4;
export const LASER_HEIGHTS = [0.35, 1.0, 1.7] as const;

export function panelOffset(progress: number, slide: number): number {
  const p = Math.min(1, Math.max(0, progress));
  return slide * p * p * (3 - 2 * p);
}

export function laserOn(t: number, phase: number): boolean {
  const cycle = ((t + phase) % LASER_PERIOD + LASER_PERIOD) % LASER_PERIOD;
  return cycle < LASER_ON;
}

export function laserWarning(t: number, phase: number): boolean {
  const cycle = ((t + phase) % LASER_PERIOD + LASER_PERIOD) % LASER_PERIOD;
  return cycle >= LASER_PERIOD - LASER_WARN;
}
