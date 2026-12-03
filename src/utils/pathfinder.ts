import { HazardItem, TechSector } from '../types/game';

export interface ObstacleBox {
  id: number | string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
}

export interface PathPlanResult {
  points: Array<[number, number]>;
  hasObstacleOnDirectLine: boolean;
  blockingObstacle: ObstacleBox | null;
}

const GRID_HALF_EXTENT = 102;
const CELL_SIZE = 2.0;
const GRID_DIM = Math.floor((GRID_HALF_EXTENT * 2) / CELL_SIZE) + 1; // 103
const TOTAL_CELLS = GRID_DIM * GRID_DIM;
const ARENA_MAX_RADIUS = 99;

// Reusable typed arrays for zero-GC A* searches
const blockedGrid = new Uint8Array(TOTAL_CELLS);
const clearancePenaltyGrid = new Float32Array(TOTAL_CELLS);
const closedGrid = new Uint8Array(TOTAL_CELLS);
const openStamp = new Int32Array(TOTAL_CELLS);
const gScore = new Float32Array(TOTAL_CELLS);
const parentCell = new Int32Array(TOTAL_CELLS);
const heapNodes = new Int32Array(TOTAL_CELLS);
const heapF = new Float32Array(TOTAL_CELLS);
let searchStamp = 1;

const DIRS: Array<[number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

function worldToGrid(v: number): number {
  return Math.max(0, Math.min(GRID_DIM - 1, Math.round((v + GRID_HALF_EXTENT) / CELL_SIZE)));
}

function gridToWorld(idx: number): number {
  return idx * CELL_SIZE - GRID_HALF_EXTENT;
}

export function buildObstacleBoxes(
  hazards: Array<{ item: HazardItem }>,
  sectors: TechSector[]
): ObstacleBox[] {
  const boxes: ObstacleBox[] = [];
  for (const h of hazards) {
    boxes.push({
      id: h.item.id,
      x: h.item.x,
      z: h.item.z,
      halfW: (h.item.sizeX ?? h.item.radius * 1.6) * 0.5,
      halfD: (h.item.sizeZ ?? h.item.radius * 1.6) * 0.5,
    });
  }
  for (const s of sectors) {
    boxes.push({
      id: `monolith-${s.id}`,
      x: s.worldPos[0],
      z: s.worldPos[2],
      halfW: 4.1,
      halfD: 4.1,
    });
  }
  return boxes;
}

export function isPointBlocked(
  x: number,
  z: number,
  obstacles: ObstacleBox[],
  margin: number
): boolean {
  if (Math.hypot(x, z) > ARENA_MAX_RADIUS) return true;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (Math.abs(x - o.x) < o.halfW + margin && Math.abs(z - o.z) < o.halfD + margin) {
      return true;
    }
  }
  return false;
}

export function findFirstBlockingObstacle(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  obstacles: ObstacleBox[],
  margin = 2.2
): ObstacleBox | null {
  const dist = Math.hypot(x2 - x1, z2 - z1);
  if (dist < 0.05) return null;
  const steps = Math.max(2, Math.ceil(dist / 1.1));
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const px = x1 + (x2 - x1) * t;
    const pz = z1 + (z2 - z1) * t;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (Math.abs(px - o.x) < o.halfW + margin && Math.abs(pz - o.z) < o.halfD + margin) {
        return o;
      }
    }
  }
  return null;
}

function isSegmentClear(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  obstacles: ObstacleBox[],
  margin: number
): boolean {
  const dist = Math.hypot(x2 - x1, z2 - z1);
  if (dist < 0.05) return true;
  const steps = Math.max(2, Math.ceil(dist / 1.0));
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const px = x1 + (x2 - x1) * t;
    const pz = z1 + (z2 - z1) * t;
    if (isPointBlocked(px, pz, obstacles, margin)) {
      return false;
    }
  }
  return true;
}

export function detectObstacleAhead(
  rx: number,
  rz: number,
  heading: number,
  obstacles: ObstacleBox[],
  lookahead = 17.5,
  corridorHalfWidth = 2.35
): { obstacle: ObstacleBox; distance: number } | null {
  const fwdX = -Math.sin(heading);
  const fwdZ = -Math.cos(heading);
  const rightX = Math.cos(heading);
  const rightZ = -Math.sin(heading);

  let closestObs: ObstacleBox | null = null;
  let closestDist = Infinity;

  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    const dx = o.x - rx;
    const dz = o.z - rz;
    const alongFwd = dx * fwdX + dz * fwdZ;
    if (alongFwd < 1.2 || alongFwd > lookahead + Math.max(o.halfW, o.halfD)) continue;

    const lateral = Math.abs(dx * rightX + dz * rightZ);
    const radiusApprox = Math.hypot(o.halfW, o.halfD) * 0.85;
    if (lateral < radiusApprox + corridorHalfWidth && alongFwd < closestDist) {
      closestDist = alongFwd;
      closestObs = o;
    }
  }

  if (!closestObs) return null;
  return { obstacle: closestObs, distance: closestDist };
}

function findNearestFreeCell(
  gx: number,
  gz: number
): [number, number] | null {
  if (!blockedGrid[gz * GRID_DIM + gx]) return [gx, gz];
  for (let r = 1; r <= 8; r++) {
    let bestGx = -1;
    let bestGz = -1;
    let bestD = Infinity;
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const nx = gx + dx;
        const nz = gz + dz;
        if (nx < 0 || nx >= GRID_DIM || nz < 0 || nz >= GRID_DIM) continue;
        if (!blockedGrid[nz * GRID_DIM + nx]) {
          const d = dx * dx + dz * dz;
          if (d < bestD) {
            bestD = d;
            bestGx = nx;
            bestGz = nz;
          }
        }
      }
    }
    if (bestGx !== -1) return [bestGx, bestGz];
  }
  return null;
}

function runAStarWithMargin(
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  obstacles: ObstacleBox[],
  margin: number
): Array<[number, number]> | null {
  blockedGrid.fill(0);

  // Rasterize inflated obstacle boxes into occupancy grid
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    const minGx = worldToGrid(o.x - o.halfW - margin);
    const maxGx = worldToGrid(o.x + o.halfW + margin);
    const minGz = worldToGrid(o.z - o.halfD - margin);
    const maxGz = worldToGrid(o.z + o.halfD + margin);
    for (let gz = minGz; gz <= maxGz; gz++) {
      const rowOffset = gz * GRID_DIM;
      for (let gx = minGx; gx <= maxGx; gx++) {
        blockedGrid[rowOffset + gx] = 1;
      }
    }
  }

  // Mark outside arena circle as blocked
  for (let gz = 0; gz < GRID_DIM; gz++) {
    const wz = gridToWorld(gz);
    const rowOffset = gz * GRID_DIM;
    for (let gx = 0; gx < GRID_DIM; gx++) {
      const wx = gridToWorld(gx);
      if (wx * wx + wz * wz > ARENA_MAX_RADIUS * ARENA_MAX_RADIUS) {
        blockedGrid[rowOffset + gx] = 1;
      }
    }
  }

  // Build soft clearance penalty field so A* naturally prefers corridor centers over hugging obstacle walls
  clearancePenaltyGrid.fill(0);
  for (let gz = 1; gz < GRID_DIM - 1; gz++) {
    const rowOffset = gz * GRID_DIM;
    for (let gx = 1; gx < GRID_DIM - 1; gx++) {
      const idx = rowOffset + gx;
      if (blockedGrid[idx]) continue;
      let minObsRing = 3;
      for (let dz = -2; dz <= 2; dz++) {
        const nz = gz + dz;
        if (nz < 0 || nz >= GRID_DIM) continue;
        const nRow = nz * GRID_DIM;
        for (let dx = -2; dx <= 2; dx++) {
          const nx = gx + dx;
          if (nx < 0 || nx >= GRID_DIM) continue;
          if (blockedGrid[nRow + nx]) {
            const ring = Math.max(Math.abs(dx), Math.abs(dz));
            if (ring < minObsRing) minObsRing = ring;
          }
        }
      }
      if (minObsRing === 1) {
        clearancePenaltyGrid[idx] = 0.45;
      } else if (minObsRing === 2) {
        clearancePenaltyGrid[idx] = 0.16;
      }
    }
  }

  const rawStart = [worldToGrid(startX), worldToGrid(startZ)];
  const rawGoal = [worldToGrid(goalX), worldToGrid(goalZ)];

  const freeStart = findNearestFreeCell(rawStart[0], rawStart[1]);
  const freeGoal = findNearestFreeCell(rawGoal[0], rawGoal[1]);
  if (!freeStart || !freeGoal) return null;

  const [sx, sz] = freeStart;
  const [ex, ez] = freeGoal;
  const startIdx = sz * GRID_DIM + sx;
  const goalIdx = ez * GRID_DIM + ex;

  if (startIdx === goalIdx) {
    return [
      [startX, startZ],
      [goalX, goalZ],
    ];
  }

  searchStamp = (searchStamp + 1) | 0;
  if (searchStamp <= 0) {
    openStamp.fill(0);
    searchStamp = 1;
  }
  closedGrid.fill(0);

  let heapSize = 0;
  const pushHeap = (idx: number, f: number) => {
    let pos = heapSize++;
    heapNodes[pos] = idx;
    heapF[pos] = f;
    while (pos > 0) {
      const parent = (pos - 1) >> 1;
      if (heapF[parent] <= heapF[pos]) break;
      const tmpNode = heapNodes[parent];
      const tmpF = heapF[parent];
      heapNodes[parent] = heapNodes[pos];
      heapF[parent] = heapF[pos];
      heapNodes[pos] = tmpNode;
      heapF[pos] = tmpF;
      pos = parent;
    }
  };

  const popHeap = (): number => {
    const top = heapNodes[0];
    heapSize--;
    if (heapSize > 0) {
      heapNodes[0] = heapNodes[heapSize];
      heapF[0] = heapF[heapSize];
      let pos = 0;
      while (true) {
        const left = pos * 2 + 1;
        const right = left + 1;
        let smallest = pos;
        if (left < heapSize && heapF[left] < heapF[smallest]) smallest = left;
        if (right < heapSize && heapF[right] < heapF[smallest]) smallest = right;
        if (smallest === pos) break;
        const tmpNode = heapNodes[pos];
        const tmpF = heapF[pos];
        heapNodes[pos] = heapNodes[smallest];
        heapF[pos] = heapF[smallest];
        heapNodes[smallest] = tmpNode;
        heapF[smallest] = tmpF;
        pos = smallest;
      }
    }
    return top;
  };

  const heuristic = (gx: number, gz: number) => {
    const dx = Math.abs(ex - gx);
    const dz = Math.abs(ez - gz);
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  };

  openStamp[startIdx] = searchStamp;
  gScore[startIdx] = 0;
  parentCell[startIdx] = -1;
  pushHeap(startIdx, heuristic(sx, sz));

  let found = false;
  let expansions = 0;
  const maxExpansions = 6500;

  while (heapSize > 0 && expansions < maxExpansions) {
    const cur = popHeap();
    if (closedGrid[cur]) continue;
    closedGrid[cur] = 1;
    expansions++;

    if (cur === goalIdx) {
      found = true;
      break;
    }

    const cx = cur % GRID_DIM;
    const cz = (cur - cx) / GRID_DIM;
    const curG = gScore[cur];

    for (let d = 0; d < 8; d++) {
      const [dx, dz, stepCost] = DIRS[d];
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nx >= GRID_DIM || nz < 0 || nz >= GRID_DIM) continue;
      const nIdx = nz * GRID_DIM + nx;
      if (blockedGrid[nIdx] || closedGrid[nIdx]) continue;

      // Prevent diagonal corner cutting through obstacles
      if (dx !== 0 && dz !== 0) {
        if (blockedGrid[cz * GRID_DIM + nx] || blockedGrid[nz * GRID_DIM + cx]) continue;
      }

      const nextG = curG + stepCost + clearancePenaltyGrid[nIdx];
      if (openStamp[nIdx] !== searchStamp || nextG < gScore[nIdx]) {
        openStamp[nIdx] = searchStamp;
        gScore[nIdx] = nextG;
        parentCell[nIdx] = cur;
        pushHeap(nIdx, nextG + heuristic(nx, nz) * 1.04);
      }
    }
  }

  if (!found) return null;

  // Reconstruct grid path
  const rawPts: Array<[number, number]> = [];
  let trace = goalIdx;
  while (trace !== -1) {
    const gx = trace % GRID_DIM;
    const gz = (trace - gx) / GRID_DIM;
    rawPts.push([gridToWorld(gx), gridToWorld(gz)]);
    trace = parentCell[trace];
  }
  rawPts.reverse();

  // Replace endpoints with exact continuous world positions if safe
  rawPts[0] = [startX, startZ];
  if (!isPointBlocked(goalX, goalZ, obstacles, margin * 0.7)) {
    rawPts[rawPts.length - 1] = [goalX, goalZ];
  }

  // String-pulling / visibility smoothing for shortest smooth route while preserving clearance margin
  const smoothed: Array<[number, number]> = [rawPts[0]];
  let anchor = 0;
  while (anchor < rawPts.length - 1) {
    let farthest = anchor + 1;
    for (let probe = rawPts.length - 1; probe > anchor + 1; probe--) {
      if (
        isSegmentClear(
          rawPts[anchor][0],
          rawPts[anchor][1],
          rawPts[probe][0],
          rawPts[probe][1],
          obstacles,
          margin * 0.96
        )
      ) {
        farthest = probe;
        break;
      }
    }
    smoothed.push(rawPts[farthest]);
    anchor = farthest;
  }

  return smoothed;
}

export function planOptimalPath(
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  obstacles: ObstacleBox[],
  clearanceMargin = 2.55
): PathPlanResult {
  // Clamp goal safely inside arena
  const goalDistFromOrigin = Math.hypot(goalX, goalZ);
  let clampedGoalX = goalX;
  let clampedGoalZ = goalZ;
  if (goalDistFromOrigin > ARENA_MAX_RADIUS - 1) {
    const s = (ARENA_MAX_RADIUS - 1) / goalDistFromOrigin;
    clampedGoalX *= s;
    clampedGoalZ *= s;
  }

  const blockingObstacle = findFirstBlockingObstacle(
    startX,
    startZ,
    clampedGoalX,
    clampedGoalZ,
    obstacles,
    clearanceMargin * 0.92
  );

  if (!blockingObstacle) {
    return {
      points: [
        [startX, startZ],
        [clampedGoalX, clampedGoalZ],
      ],
      hasObstacleOnDirectLine: false,
      blockingObstacle: null,
    };
  }

  // Try comfortable margin first, then tighter margin if corridors are narrow
  const pts =
    runAStarWithMargin(startX, startZ, clampedGoalX, clampedGoalZ, obstacles, clearanceMargin) ??
    runAStarWithMargin(startX, startZ, clampedGoalX, clampedGoalZ, obstacles, 1.85);

  if (!pts || pts.length < 2) {
    return {
      points: [
        [startX, startZ],
        [clampedGoalX, clampedGoalZ],
      ],
      hasObstacleOnDirectLine: true,
      blockingObstacle,
    };
  }

  return {
    points: pts,
    hasObstacleOnDirectLine: true,
    blockingObstacle,
  };
}

export interface PurePursuitResult {
  lookaheadX: number;
  lookaheadZ: number;
  nextWaypointIdx: number;
  crossTrackError: number;
}

export function computePurePursuitLookahead(
  rx: number,
  rz: number,
  path: Array<[number, number]>,
  currentIdx: number,
  lookaheadDist: number
): PurePursuitResult {
  if (path.length === 0) {
    return { lookaheadX: rx, lookaheadZ: rz, nextWaypointIdx: 0, crossTrackError: 0 };
  }
  if (path.length === 1) {
    return {
      lookaheadX: path[0][0],
      lookaheadZ: path[0][1],
      nextWaypointIdx: 0,
      crossTrackError: Math.hypot(path[0][0] - rx, path[0][1] - rz),
    };
  }

  let segIdx = Math.max(0, Math.min(path.length - 2, currentIdx - 1));
  while (segIdx < path.length - 2) {
    const wp = path[segIdx + 1];
    if (Math.hypot(wp[0] - rx, wp[1] - rz) < 3.6) {
      segIdx++;
    } else {
      break;
    }
  }

  // Project robot position onto current segment [segIdx -> segIdx + 1]
  const ax = path[segIdx][0];
  const az = path[segIdx][1];
  const bx = path[segIdx + 1][0];
  const bz = path[segIdx + 1][1];
  const abx = bx - ax;
  const abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  let projT = 0;
  if (abLenSq > 0.001) {
    projT = Math.max(0, Math.min(1, ((rx - ax) * abx + (rz - az) * abz) / abLenSq));
  }
  const projX = ax + abx * projT;
  const projZ = az + abz * projT;
  const crossTrackError = Math.hypot(rx - projX, rz - projZ);

  // If robot has essentially finished the current segment, advance segIdx
  if (projT > 0.94 && segIdx < path.length - 2) {
    segIdx++;
  }

  // Walk forward from projection point along polyline by lookaheadDist
  let remaining = lookaheadDist;
  let curX = projX;
  let curZ = projZ;
  for (let i = segIdx + 1; i < path.length; i++) {
    const tx = path[i][0];
    const tz = path[i][1];
    const segDx = tx - curX;
    const segDz = tz - curZ;
    const segLen = Math.hypot(segDx, segDz);
    if (segLen >= remaining && segLen > 0.001) {
      const f = remaining / segLen;
      return {
        lookaheadX: curX + segDx * f,
        lookaheadZ: curZ + segDz * f,
        nextWaypointIdx: segIdx + 1,
        crossTrackError,
      };
    }
    remaining -= segLen;
    curX = tx;
    curZ = tz;
  }

  const last = path[path.length - 1];
  return {
    lookaheadX: last[0],
    lookaheadZ: last[1],
    nextWaypointIdx: path.length - 1,
    crossTrackError,
  };
}

export interface LidarCorridorScan {
  bestAngleOffset: number;
  centerClearDist: number;
  leftClearance: number;
  rightClearance: number;
}

const LIDAR_RAY_OFFSETS = [-1.05, -0.75, -0.48, -0.24, 0, 0.24, 0.48, 0.75, 1.05];

export function scanLidarCorridor(
  rx: number,
  rz: number,
  heading: number,
  obstacles: ObstacleBox[],
  maxRange = 26,
  margin = 2.05
): LidarCorridorScan {
  let bestScore = -Infinity;
  let bestAngleOffset = 0;
  let centerClearDist = maxRange;
  let leftSum = 0;
  let leftCount = 0;
  let rightSum = 0;
  let rightCount = 0;

  for (let r = 0; r < LIDAR_RAY_OFFSETS.length; r++) {
    const off = LIDAR_RAY_OFFSETS[r];
    const rayHeading = heading + off;
    const dirX = -Math.sin(rayHeading);
    const dirZ = -Math.cos(rayHeading);

    let clearDist = maxRange;
    const steps = 16;
    const stepSize = maxRange / steps;
    for (let s = 1; s <= steps; s++) {
      const dist = s * stepSize;
      const px = rx + dirX * dist;
      const pz = rz + dirZ * dist;
      if (px * px + pz * pz > 93 * 93 || isPointBlocked(px, pz, obstacles, margin)) {
        clearDist = Math.max(0, dist - stepSize);
        break;
      }
    }

    if (off === 0) {
      centerClearDist = clearDist;
    } else if (off > 0) {
      // positive heading delta turns left
      leftSum += clearDist;
      leftCount++;
    } else {
      rightSum += clearDist;
      rightCount++;
    }

    // Score prefers long open corridors with a gentle bias toward straight ahead
    const score = clearDist - Math.abs(off) * 3.8;
    if (score > bestScore) {
      bestScore = score;
      bestAngleOffset = off;
    }
  }

  return {
    bestAngleOffset,
    centerClearDist,
    leftClearance: leftCount > 0 ? leftSum / leftCount : maxRange,
    rightClearance: rightCount > 0 ? rightSum / rightCount : maxRange,
  };
}

export function isPathStillClear(
  rx: number,
  rz: number,
  path: Array<[number, number]>,
  startIdx: number,
  obstacles: ObstacleBox[],
  margin = 2.05
): boolean {
  if (path.length < 2) return false;
  const idx = Math.max(1, Math.min(startIdx, path.length - 1));
  if (!isSegmentClear(rx, rz, path[idx][0], path[idx][1], obstacles, margin * 0.85)) {
    return false;
  }
  for (let i = idx; i < path.length - 1; i++) {
    if (!isSegmentClear(path[i][0], path[i][1], path[i + 1][0], path[i + 1][1], obstacles, margin * 0.85)) {
      return false;
    }
  }
  return true;
}
