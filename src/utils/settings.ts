/**
 * App Settings & Preferences Manager
 * Persists graphics, sound, and control preferences in localStorage.
 */

import { MapId } from '../data/maps';

export interface AppSettings {
  // Environment Map
  mapId: MapId;

  // Graphics
  graphicsQuality: 'high' | 'medium' | 'low';
  shadows: boolean;
  ambientParticles: boolean;
  lidarScanRing: boolean;
  headlights: boolean;

  // Audio
  isMuted: boolean;
  masterVolume: number; // 0 - 100
  musicVolume: number; // 0 - 100
  sfxVolume: number; // 0 - 100
  speechRate: number; // 0.8 - 1.3

  // Controls & Camera
  speedMultiplier: number; // 0.3 - 2.0
  orbitSensitivity: number; // 0.5 - 2.0
  invertY: boolean;
  autoTurntable: boolean;
  topDownHeight: number; // 12 - 50 meters
  topDownFollowHeading: boolean;
  fpvFov: number; // 55 - 95 degrees
  fpvPitch: number; // -0.25 to +0.20 radians-ish look offset
}

export const DEFAULT_SETTINGS: AppSettings = {
  mapId: 'moon',

  graphicsQuality: 'high',
  shadows: false,
  ambientParticles: false,
  lidarScanRing: true,
  headlights: true,

  isMuted: false,
  masterVolume: 80,
  musicVolume: 60,
  sfxVolume: 85,
  speechRate: 1.0,

  speedMultiplier: 1.0,
  orbitSensitivity: 1.0,
  invertY: false,
  autoTurntable: true,
  topDownHeight: 24,
  topDownFollowHeading: false,
  fpvFov: 72,
  fpvPitch: 0,
};

const STORAGE_KEY = 'jetbot_nexus_settings_v1';
const SHADOWS_MIGRATION_KEY = 'jetbot_shadows_default_off_v1';

class SettingsManager {
  private current: AppSettings;
  private listeners = new Set<(settings: AppSettings) => void>();

  constructor() {
    this.current = this.load();
  }

  private load(): AppSettings {
    if (typeof window === 'undefined') return { ...DEFAULT_SETTINGS };
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      const parsed = stored ? { ...DEFAULT_SETTINGS, ...JSON.parse(stored) } : { ...DEFAULT_SETTINGS };
      if (!['moon', 'desert', 'arctic'].includes(parsed.mapId)) {
        parsed.mapId = 'moon';
        if (stored) {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
        }
      }
      if (!localStorage.getItem(SHADOWS_MIGRATION_KEY)) {
        parsed.shadows = false;
        localStorage.setItem(SHADOWS_MIGRATION_KEY, '1');
        if (stored) {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
        }
      }
      return parsed;
    } catch {
      // Fallback to default
    }
    return { ...DEFAULT_SETTINGS };
  }

  public get(): AppSettings {
    return { ...this.current };
  }

  public update(patch: Partial<AppSettings>): AppSettings {
    this.current = { ...this.current, ...patch };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.current));
    } catch {}
    this.notify();
    return { ...this.current };
  }

  public reset(): AppSettings {
    this.current = { ...DEFAULT_SETTINGS };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.current));
    } catch {}
    this.notify();
    return { ...this.current };
  }

  public subscribe(cb: (settings: AppSettings) => void): () => void {
    this.listeners.add(cb);
    cb(this.current);
    return () => this.listeners.delete(cb);
  }

  private notify() {
    this.listeners.forEach((cb) => cb(this.current));
  }
}

export const settingsManager = new SettingsManager();
