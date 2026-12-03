import { HazardItem } from '../types/game';

export type MapId = 'moon' | 'desert' | 'arctic';

export interface MapThemeColors {
  bodyColor: number;
  plinthColor: number;
  capColor: number;
  pylonColor: number;
  accentColor: number;
  dustColor: number;
}

export interface MapPreset {
  id: MapId;
  name: string;
  subtitle: string;
  badgeColor: string;
  skyColor: number;
  fogColor: number;
  fogDensity: number;
  dirLightColor: number;
  dirLightIntensity: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  groundRoughness: number;
  groundMetalness: number;
  calibPadOpacity: number;
  themeColors: MapThemeColors;
  hazards: HazardItem[];
}

export const MAP_PRESETS: MapPreset[] = [
  {
    id: 'moon',
    name: 'Mặt Trăng',
    subtitle: 'Không chướng ngại vật · Mặt trăng mở',
    badgeColor: '#cbd5e1',
    skyColor: 0x02040a,
    fogColor: 0x050814,
    fogDensity: 0.0022,
    dirLightColor: 0xf8fafc,
    dirLightIntensity: 2.6,
    hemiSkyColor: 0x94a3b8,
    hemiGroundColor: 0x1e293b,
    hemiIntensity: 0.65,
    groundRoughness: 0.92,
    groundMetalness: 0.06,
    calibPadOpacity: 0.55,
    themeColors: {
      bodyColor: 0x475569,
      plinthColor: 0x1e293b,
      capColor: 0x94a3b8,
      pylonColor: 0x334155,
      accentColor: 0x93c5fd,
      dustColor: 0xe2e8f0,
    },
    hazards: [],
  },
  {
    id: 'desert',
    name: 'Sa Mạc',
    subtitle: 'Cồn cát & hẻm núi đá đỏ',
    badgeColor: '#f59e0b',
    skyColor: 0x3b1f10,
    fogColor: 0x6b3a1e,
    fogDensity: 0.0055,
    dirLightColor: 0xffd7a3,
    dirLightIntensity: 2.5,
    hemiSkyColor: 0xf59e0b,
    hemiGroundColor: 0x5c2d16,
    hemiIntensity: 0.9,
    groundRoughness: 0.95,
    groundMetalness: 0.02,
    calibPadOpacity: 0.45,
    themeColors: {
      bodyColor: 0x9a5b32,
      plinthColor: 0x5c3018,
      capColor: 0xc8844c,
      pylonColor: 0x4a2614,
      accentColor: 0xf59e0b,
      dustColor: 0xfcd34d,
    },
    hazards: [
      // Sandstone Monolith Blocks & Desert Cargo Crates
      { id: 201, x: -20, y: 0, z: -16, radius: 2, type: 'cubeBlock', sizeX: 4.6, sizeY: 2.4, sizeZ: 3.4, color: 0xf59e0b, stacked: true },
      { id: 202, x: -34, y: 0, z: -24, radius: 2, type: 'cubeBlock', sizeX: 4.0, sizeY: 3.4, sizeZ: 4.0, color: 0xfbbf24 },
      { id: 203, x: -18, y: 0, z: -38, radius: 2, type: 'cubeBlock', sizeX: 3.6, sizeY: 2.2, sizeZ: 4.8, color: 0xf97316 },
      { id: 204, x: -46, y: 0, z: -32, radius: 2, type: 'cubeBlock', sizeX: 5.2, sizeY: 3.0, sizeZ: 5.2, color: 0xf59e0b, stacked: true },

      { id: 205, x: 20, y: 0, z: -20, radius: 2, type: 'cubeBlock', sizeX: 4.2, sizeY: 2.8, sizeZ: 4.2, color: 0xf97316, stacked: true },
      { id: 206, x: 38, y: 0, z: -16, radius: 2, type: 'cubeBlock', sizeX: 3.8, sizeY: 2.0, sizeZ: 4.6, color: 0xfbbf24 },
      { id: 207, x: 24, y: 0, z: -40, radius: 2, type: 'cubeBlock', sizeX: 4.4, sizeY: 3.2, sizeZ: 3.4, color: 0xf59e0b, stacked: true },
      { id: 208, x: 48, y: 0, z: -38, radius: 2, type: 'cubeBlock', sizeX: 5.0, sizeY: 2.4, sizeZ: 5.0, color: 0xf97316 },

      { id: 209, x: 18, y: 0, z: 24, radius: 2, type: 'cubeBlock', sizeX: 3.8, sizeY: 2.6, sizeZ: 3.8, color: 0xfbbf24, stacked: true },
      { id: 210, x: 36, y: 0, z: 18, radius: 2, type: 'cubeBlock', sizeX: 4.6, sizeY: 2.2, sizeZ: 3.4, color: 0xf59e0b },
      { id: 211, x: 28, y: 0, z: 40, radius: 2, type: 'cubeBlock', sizeX: 4.0, sizeY: 3.4, sizeZ: 4.0, color: 0xf97316, stacked: true },
      { id: 212, x: 48, y: 0, z: 34, radius: 2, type: 'cubeBlock', sizeX: 4.8, sizeY: 2.5, sizeZ: 4.8, color: 0xfbbf24 },

      { id: 213, x: -24, y: 0, z: 18, radius: 2, type: 'cubeBlock', sizeX: 4.2, sizeY: 2.6, sizeZ: 3.6, color: 0xf59e0b, stacked: true },
      { id: 214, x: -38, y: 0, z: 28, radius: 2, type: 'cubeBlock', sizeX: 4.6, sizeY: 2.2, sizeZ: 4.0, color: 0xf97316 },
      { id: 215, x: -20, y: 0, z: 40, radius: 2, type: 'cubeBlock', sizeX: 3.8, sizeY: 3.2, sizeZ: 3.8, color: 0xfbbf24, stacked: true },
      { id: 216, x: -46, y: 0, z: 16, radius: 2, type: 'cubeBlock', sizeX: 4.4, sizeY: 2.4, sizeZ: 4.4, color: 0xf59e0b },

      { id: 217, x: -10, y: 0, z: -24, radius: 1.6, type: 'cubeBlock', sizeX: 2.8, sizeY: 1.8, sizeZ: 2.8, color: 0xfbbf24 },
      { id: 218, x: 26, y: 0, z: -10, radius: 1.6, type: 'cubeBlock', sizeX: 2.8, sizeY: 1.8, sizeZ: 2.8, color: 0xf97316 },
      { id: 219, x: 10, y: 0, z: 26, radius: 1.6, type: 'cubeBlock', sizeX: 2.8, sizeY: 1.8, sizeZ: 2.8, color: 0xf59e0b },
      { id: 220, x: -26, y: 0, z: 10, radius: 1.6, type: 'cubeBlock', sizeX: 2.8, sizeY: 1.8, sizeZ: 2.8, color: 0xfbbf24 },
    ],
  },
  {
    id: 'arctic',
    name: 'Bắc Cực',
    subtitle: 'Băng tuyết & cực quang',
    badgeColor: '#38bdf8',
    skyColor: 0x0b1a2e,
    fogColor: 0x162d47,
    fogDensity: 0.0052,
    dirLightColor: 0xe0f2fe,
    dirLightIntensity: 2.35,
    hemiSkyColor: 0x7dd3fc,
    hemiGroundColor: 0x1e3a5f,
    hemiIntensity: 0.95,
    groundRoughness: 0.25,
    groundMetalness: 0.18,
    calibPadOpacity: 0.6,
    themeColors: {
      bodyColor: 0x7aa7c7,
      plinthColor: 0x1e3a5f,
      capColor: 0xe0f2fe,
      pylonColor: 0x1e293b,
      accentColor: 0x38bdf8,
      dustColor: 0xe0f2fe,
    },
    hazards: [
      // Glacial Ice & Polar Research Cubes
      { id: 301, x: -18, y: 0, z: -22, radius: 2, type: 'cubeBlock', sizeX: 3.8, sizeY: 3.0, sizeZ: 3.8, color: 0x38bdf8, stacked: true },
      { id: 302, x: -34, y: 0, z: -18, radius: 2, type: 'cubeBlock', sizeX: 4.4, sizeY: 2.2, sizeZ: 3.6, color: 0x2dd4bf },
      { id: 303, x: -26, y: 0, z: -38, radius: 2, type: 'cubeBlock', sizeX: 3.8, sizeY: 3.6, sizeZ: 3.8, color: 0x7dd3fc, stacked: true },
      { id: 304, x: -46, y: 0, z: -36, radius: 2, type: 'cubeBlock', sizeX: 5.0, sizeY: 2.6, sizeZ: 5.0, color: 0x38bdf8 },

      { id: 305, x: 20, y: 0, z: -18, radius: 2, type: 'cubeBlock', sizeX: 3.8, sizeY: 2.8, sizeZ: 3.8, color: 0x2dd4bf, stacked: true },
      { id: 306, x: 36, y: 0, z: -26, radius: 2, type: 'cubeBlock', sizeX: 4.2, sizeY: 2.4, sizeZ: 4.2, color: 0x7dd3fc },
      { id: 307, x: 24, y: 0, z: -38, radius: 2, type: 'cubeBlock', sizeX: 3.4, sizeY: 3.4, sizeZ: 3.4, color: 0x38bdf8 },
      { id: 308, x: 46, y: 0, z: -38, radius: 2, type: 'cubeBlock', sizeX: 4.8, sizeY: 2.8, sizeZ: 4.8, color: 0x2dd4bf, stacked: true },

      { id: 309, x: 22, y: 0, z: 22, radius: 2, type: 'cubeBlock', sizeX: 3.8, sizeY: 2.6, sizeZ: 3.8, color: 0x7dd3fc, stacked: true },
      { id: 310, x: 36, y: 0, z: 14, radius: 2, type: 'cubeBlock', sizeX: 4.0, sizeY: 2.0, sizeZ: 3.4, color: 0x38bdf8 },
      { id: 311, x: 24, y: 0, z: 40, radius: 2, type: 'cubeBlock', sizeX: 4.0, sizeY: 3.2, sizeZ: 4.0, color: 0x2dd4bf, stacked: true },
      { id: 312, x: 46, y: 0, z: 36, radius: 2, type: 'cubeBlock', sizeX: 4.8, sizeY: 2.4, sizeZ: 4.8, color: 0x7dd3fc },

      { id: 313, x: -20, y: 0, z: 22, radius: 2, type: 'cubeBlock', sizeX: 3.8, sizeY: 2.8, sizeZ: 3.8, color: 0x38bdf8, stacked: true },
      { id: 314, x: -36, y: 0, z: 26, radius: 2, type: 'cubeBlock', sizeX: 4.4, sizeY: 2.2, sizeZ: 3.6, color: 0x2dd4bf },
      { id: 315, x: -24, y: 0, z: 40, radius: 2, type: 'cubeBlock', sizeX: 3.8, sizeY: 3.4, sizeZ: 3.8, color: 0x7dd3fc, stacked: true },
      { id: 316, x: -44, y: 0, z: 22, radius: 2, type: 'cubeBlock', sizeX: 4.6, sizeY: 2.4, sizeZ: 4.6, color: 0x38bdf8 },

      { id: 317, x: -8, y: 0, z: -28, radius: 1.6, type: 'cubeBlock', sizeX: 2.8, sizeY: 1.9, sizeZ: 2.8, color: 0x7dd3fc },
      { id: 318, x: 28, y: 0, z: -9, radius: 1.6, type: 'cubeBlock', sizeX: 2.8, sizeY: 1.9, sizeZ: 2.8, color: 0x2dd4bf },
      { id: 319, x: 9, y: 0, z: 28, radius: 1.6, type: 'cubeBlock', sizeX: 2.8, sizeY: 1.9, sizeZ: 2.8, color: 0x38bdf8 },
      { id: 320, x: -28, y: 0, z: 9, radius: 1.6, type: 'cubeBlock', sizeX: 2.8, sizeY: 1.9, sizeZ: 2.8, color: 0x7dd3fc },
    ],
  },
];

export function getMapPreset(mapId?: string): MapPreset {
  return MAP_PRESETS.find((m) => m.id === mapId) ?? MAP_PRESETS[0];
}
