export type SceneSettings = {
  dayOpacity: number; nightOpacity: number; starsEnabled: boolean; starCount: number;
  starOpacity: number; starSize: number; twinkleEnabled: boolean; twinkleIntensity: number;
  nightOverlayColor: string; nightOverlayIntensity: number;
  starDensity: 'low' | 'medium' | 'high'; celestialEnabled: boolean;
};

export const STAR_COUNTS = { low: 12, medium: 22, high: 32 } as const;
export const DEFAULT_SCENE: SceneSettings = {
  dayOpacity: 1, nightOpacity: 1, starsEnabled: true, starCount: 22,
  starOpacity: .5, starSize: 2, twinkleEnabled: true, twinkleIntensity: .12,
  nightOverlayColor: '#000000', nightOverlayIntensity: .4,
  starDensity: 'medium', celestialEnabled: true,
};

export function resolveScene(saved: Partial<SceneSettings>): SceneSettings {
  return { ...DEFAULT_SCENE, ...saved,
    starDensity: saved.starDensity ?? (saved.starCount === undefined ? 'medium' : saved.starCount <= 12 ? 'low' : saved.starCount <= 22 ? 'medium' : 'high'),
  };
}

// Decorative browser-local cycle, not an astronomical model. Both arcs stay
// above the main copy and map. No persisted time override or network lookup.
export function heroTime(minutes: number) {
  const hour = (((minutes % 1440) + 1440) % 1440) / 60;
  const isDay = hour >= 7 && hour < 19;
  const phase = (isDay ? hour - 7 : (hour + 5) % 24) / 12;
  return { isDay, daylight: isDay ? Math.max(0, Math.sin(phase * Math.PI)) : 0,
    x: 9 + phase * 82, y: 11 - Math.sin(phase * Math.PI) * 7,
  };
}

export function timeLabel(minutes: number) {
  return `${Math.floor(minutes / 60).toString().padStart(2, '0')}:${Math.floor(minutes % 60).toString().padStart(2, '0')}`;
}
