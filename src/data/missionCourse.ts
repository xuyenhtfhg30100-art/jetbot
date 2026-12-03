import { HazardItem } from '../types/game';

export type MissionStageId = 'start' | 'navigation' | 'obstacle' | 'mission' | 'finish';

export interface MissionStageInfo {
  id: MissionStageId;
  badgeColor: string;
  zoneLabel: string;
  taskLabel: string;
}

export const MISSION_STAGES: MissionStageInfo[] = [
  {
    id: 'start',
    badgeColor: '#22c55e',
    zoneLabel: 'START',
    taskLabel: 'JetBot bắt đầu',
  },
  {
    id: 'navigation',
    badgeColor: '#3b82f6',
    zoneLabel: 'NAVIGATION',
    taskLabel: 'Tự di chuyển theo đường',
  },
  {
    id: 'obstacle',
    badgeColor: '#ef4444',
    zoneLabel: 'OBSTACLE ZONE',
    taskLabel: 'Tự né vật cản',
  },
  {
    id: 'mission',
    badgeColor: '#eab308',
    zoneLabel: 'MISSION POINT',
    taskLabel: 'Tìm điểm nhiệm vụ',
  },
  {
    id: 'finish',
    badgeColor: '#22c55e',
    zoneLabel: 'FINISH',
    taskLabel: 'Hoàn thành và quay về',
  },
];

// Waypoints for each stage of the 5-zone autonomous circuit (clear of monoliths & arena hazards)
export const MISSION_WAYPOINTS = {
  startGate: [0, -8] as [number, number],
  navigationPath: [
    [0, -10],
    [0, -28],
    [16, -46],
    [38, -54],
    [56, -46],
    [72, -26],
  ] as Array<[number, number]>,
  obstacleEntry: [72, -26] as [number, number],
  obstaclePath: [
    [79, -18],
    [72, -6],
    [82, 4],
    [73, 15],
    [80, 24],
    [72, 30],
  ] as Array<[number, number]>,
  obstacleExit: [72, 30] as [number, number],
  missionApproach: [54, 48] as [number, number],
  missionPoint: [36, 62] as [number, number],
  finishReturnPath: [
    [18, 52],
    [0, 42],
    [0, 16],
    [0, 0],
  ] as Array<[number, number]>,
  finishCenter: [0, 0] as [number, number],
};

// Dedicated slalom cubic obstacles inside the Red OBSTACLE ZONE (x: 68..88, z: -22..26)
export const MISSION_OBSTACLE_CUBES: HazardItem[] = [
  { id: 901, x: 75, y: 0, z: -12, radius: 1.6, type: 'cubeBlock', sizeX: 2.8, sizeY: 2.2, sizeZ: 2.8, color: 0xef4444 },
  { id: 902, x: 83, y: 0, z: -2, radius: 1.6, type: 'cubeBlock', sizeX: 3.0, sizeY: 2.6, sizeZ: 3.0, color: 0xef4444, stacked: true },
  { id: 903, x: 74, y: 0, z: 9, radius: 1.6, type: 'cubeBlock', sizeX: 2.8, sizeY: 2.2, sizeZ: 2.8, color: 0xef4444 },
  { id: 904, x: 82, y: 0, z: 19, radius: 1.6, type: 'cubeBlock', sizeX: 3.0, sizeY: 2.4, sizeZ: 3.0, color: 0xef4444 },
];

export interface MissionProgressState {
  activeStageIndex: number; // 0..4 while in progress, 5 when finished
  completed: boolean;
  isMissionAutopilot: boolean;
  elapsedSec: number;
}
