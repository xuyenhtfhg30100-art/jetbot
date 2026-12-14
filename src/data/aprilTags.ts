export interface AprilTagStationConfig {
  id: number;
  label: string;
  initialPos: [number, number];
  accentColor: number;
  accentHex: string;
  // 6x6 inner binary bit matrix (1 = white, 0 = black) inside standard 8x8 tag36h11 black border
  matrix: number[][];
}

export interface AprilTagStationRuntime {
  id: number;
  label: string;
  x: number;
  z: number;
  visited: boolean;
  accentHex: string;
}

export type AprilTagPhase = 'idle' | 'seeking' | 'detected' | 'scanning' | 'rerouting';

export interface AprilTagTelemetry {
  active: boolean;
  targetTagId: number;
  detectedTagId: number | null;
  detectedDistance: number | null;
  phase: AprilTagPhase;
  visitedCount: number;
  completedLoops: number;
  draggingTagId: number | null;
  stations: AprilTagStationRuntime[];
}

export const APRILTAG_STATIONS: AprilTagStationConfig[] = [
  {
    id: 0,
    label: 'Trạm 1 · Tag #0',
    initialPos: [-12, -12],
    accentColor: 0x38bdf8,
    accentHex: '#38bdf8',
    matrix: [
      [0, 1, 0, 1, 1, 0],
      [1, 1, 0, 0, 1, 1],
      [0, 0, 1, 1, 0, 1],
      [1, 0, 1, 0, 0, 1],
      [0, 1, 1, 0, 1, 0],
      [1, 0, 0, 1, 1, 1],
    ],
  },
  {
    id: 1,
    label: 'Trạm 2 · Tag #1',
    initialPos: [12, -12],
    accentColor: 0x10b981,
    accentHex: '#10b981',
    matrix: [
      [1, 0, 1, 1, 0, 0],
      [0, 1, 1, 0, 1, 1],
      [1, 1, 0, 1, 0, 0],
      [0, 0, 1, 1, 1, 0],
      [1, 1, 0, 0, 1, 1],
      [0, 1, 0, 1, 0, 1],
    ],
  },
  {
    id: 2,
    label: 'Trạm 3 · Tag #2',
    initialPos: [13, 13],
    accentColor: 0xf59e0b,
    accentHex: '#f59e0b',
    matrix: [
      [1, 1, 0, 0, 1, 0],
      [0, 1, 0, 1, 1, 1],
      [1, 0, 1, 1, 0, 0],
      [1, 0, 0, 1, 0, 1],
      [0, 1, 1, 0, 1, 1],
      [1, 1, 0, 1, 0, 0],
    ],
  },
  {
    id: 3,
    label: 'Trạm 4 · Tag #3',
    initialPos: [-13, 13],
    accentColor: 0xa855f7,
    accentHex: '#a855f7',
    matrix: [
      [0, 0, 1, 1, 0, 1],
      [1, 0, 1, 0, 1, 1],
      [0, 1, 1, 0, 0, 1],
      [1, 1, 0, 1, 1, 0],
      [0, 1, 0, 1, 0, 1],
      [1, 0, 1, 0, 1, 0],
    ],
  },
];
