import { GameEngine } from '../three/GameEngine';

export interface ParsedAprilTagWaypoint {
  tag_id: number;
  role: string;
  position: string;
  direction: 'left' | 'right';
  desired_z_m: number;
  forward_speed: number;
  turn_speed_scan: number;
  approach_turn: number;
  center_margin: number;
  stop_tolerance: number;
  scan_timeout: number;
  approach_timeout: number;
  pause_after: number;
}

const DEFAULT_WAYPOINTS: ParsedAprilTagWaypoint[] = [
  {
    tag_id: 0,
    role: 'Waypoint 1 — bắt đầu',
    position: 'Trên giữa',
    direction: 'left',
    desired_z_m: 0.4,
    forward_speed: 0.2,
    turn_speed_scan: 0.06,
    approach_turn: 0.04,
    center_margin: 0.1,
    stop_tolerance: 0.05,
    scan_timeout: 30,
    approach_timeout: 30,
    pause_after: 0.8,
  },
  {
    tag_id: 1,
    role: 'Waypoint 2',
    position: 'Phải',
    direction: 'right',
    desired_z_m: 0.4,
    forward_speed: 0.2,
    turn_speed_scan: 0.06,
    approach_turn: 0.04,
    center_margin: 0.1,
    stop_tolerance: 0.05,
    scan_timeout: 30,
    approach_timeout: 30,
    pause_after: 0.8,
  },
  {
    tag_id: 2,
    role: 'Waypoint 3',
    position: 'Dưới giữa',
    direction: 'left',
    desired_z_m: 0.4,
    forward_speed: 0.2,
    turn_speed_scan: 0.06,
    approach_turn: 0.04,
    center_margin: 0.1,
    stop_tolerance: 0.05,
    scan_timeout: 30,
    approach_timeout: 30,
    pause_after: 0.8,
  },
  {
    tag_id: 3,
    role: 'Waypoint 4 — ĐÍCH',
    position: 'Trái',
    direction: 'left',
    desired_z_m: 0.3,
    forward_speed: 0.15,
    turn_speed_scan: 0.06,
    approach_turn: 0.04,
    center_margin: 0.08,
    stop_tolerance: 0.04,
    scan_timeout: 30,
    approach_timeout: 30,
    pause_after: 0.0,
  },
];

export function isPythonRobotScript(code: string): boolean {
  const trimmed = code.trim();
  if (!trimmed) return false;
  return (
    /(^|\n)\s*(def |class |from \S+ import |import |APRILTAG_TABLE|AprilTagInfo|MazeRunner|AprilTagPerception|CameraCalibrator|run_all\s*\(|print_apriltag_table\s*\(|setup_camera\s*\(|robot\.set_motors\s*\(|time\.sleep\s*\(|print\s*\()/.test(
      trimmed
    ) || /# -\*- coding:/.test(trimmed)
  );
}

function readNum(block: string, key: string, fallback: number): number {
  const m = block.match(new RegExp(`${key}\\s*=\\s*([+-]?\\d+(?:\\.\\d+)?)`));
  if (!m) return fallback;
  const v = Number(m[1]);
  return Number.isFinite(v) ? v : fallback;
}

function readStr(block: string, key: string, fallback: string): string {
  const m = block.match(new RegExp(`${key}\\s*=\\s*["']([^"']*)["']`));
  return m ? m[1] : fallback;
}

function parseAprilTagConfigFromPython(code: string): {
  tagSizeM: number;
  singleTargetId: number;
  singleDesiredZ: number;
  waypoints: ParsedAprilTagWaypoint[];
} {
  const tagSizeMatch = code.match(/TAG_SIZE_M\s*=\s*([0-9.]+)/);
  const tagSizeM = tagSizeMatch ? Number(tagSizeMatch[1]) || 0.15 : 0.15;

  const singleIdMatch = code.match(/SINGLE_TARGET_TAG_ID\s*=\s*(\d+)/);
  const singleTargetId = singleIdMatch ? Number(singleIdMatch[1]) : 1;

  const singleZMatch = code.match(/SINGLE_TARGET_DESIRED_Z_M\s*=\s*([0-9.]+)/);
  const singleDesiredZ = singleZMatch ? Number(singleZMatch[1]) || 0.3 : 0.3;

  const waypoints: ParsedAprilTagWaypoint[] = [];
  const entryRegex = /AprilTagInfo\s*\(([\s\S]*?)\)/g;
  let match: RegExpExecArray | null;
  while ((match = entryRegex.exec(code)) !== null) {
    const body = match[1];
    // Skip dataclass definition signature lines like `tag_id: int`
    if (/tag_id\s*:\s*int/.test(body)) continue;
    const tagId = Math.round(readNum(body, 'tag_id', -1));
    if (tagId < 0 || tagId > 3) continue;
    const base = DEFAULT_WAYPOINTS.find((d) => d.tag_id === tagId) ?? DEFAULT_WAYPOINTS[0];
    const dirRaw = readStr(body, 'direction', base.direction);
    waypoints.push({
      tag_id: tagId,
      role: readStr(body, 'role', base.role),
      position: readStr(body, 'position', base.position),
      direction: dirRaw === 'right' ? 'right' : 'left',
      desired_z_m: readNum(body, 'desired_z_m', base.desired_z_m),
      forward_speed: readNum(body, 'forward_speed', base.forward_speed),
      turn_speed_scan: readNum(body, 'turn_speed_scan', base.turn_speed_scan),
      approach_turn: readNum(body, 'approach_turn', base.approach_turn),
      center_margin: readNum(body, 'center_margin', base.center_margin),
      stop_tolerance: readNum(body, 'stop_tolerance', base.stop_tolerance),
      scan_timeout: readNum(body, 'scan_timeout', base.scan_timeout),
      approach_timeout: readNum(body, 'approach_timeout', base.approach_timeout),
      pause_after: readNum(body, 'pause_after', base.pause_after),
    });
  }

  return {
    tagSizeM,
    singleTargetId,
    singleDesiredZ,
    waypoints: waypoints.length > 0 ? waypoints : DEFAULT_WAYPOINTS.map((w) => ({ ...w })),
  };
}

function stripNonTopLevelLines(code: string): string[] {
  const lines = code.split('\n');
  const topLines: string[] = [];
  let inTripleDouble = false;
  let inTripleSingle = false;

  for (const raw of lines) {
    const trimmed = raw.trim();
    const dqCount = (trimmed.match(/"""/g) || []).length;
    const sqCount = (trimmed.match(/'''/g) || []).length;
    if (inTripleDouble) {
      if (dqCount % 2 === 1) inTripleDouble = false;
      continue;
    }
    if (inTripleSingle) {
      if (sqCount % 2 === 1) inTripleSingle = false;
      continue;
    }
    if (dqCount === 1) {
      inTripleDouble = true;
      continue;
    }
    if (sqCount === 1) {
      inTripleSingle = true;
      continue;
    }
    if (!trimmed || trimmed.startsWith('#')) continue;
    // Only top-level commands (indent == 0) that are not declarations
    if (/^\s/.test(raw)) continue;
    if (/^(def |class |import |from |@|if __name__)/.test(trimmed)) continue;
    topLines.push(trimmed);
  }
  return topLines;
}

export async function executeAprilTagPythonScript(
  code: string,
  engine: GameEngine,
  helpers: {
    sleep: (seconds: number) => Promise<void>;
    isCancelled: () => boolean;
    log: (msg: string) => void;
  }
): Promise<void> {
  const { sleep, isCancelled, log } = helpers;
  const cfg = parseAprilTagConfigFromPython(code);
  const calib = { fx: 620.4, fy: 620.1, cx: 319.8, cy: 240.2, rms: 0.34 };

  const clamp11 = (v: number) => Math.max(-1, Math.min(1, v));
  const setMotors = (leftMotor: number, rightMotor: number) => {
    const l = clamp11(leftMotor);
    const r = clamp11(rightMotor);
    const throttle = (l + r) * 0.5;
    const steer = clamp11(r - l);
    engine.setAutoControl(throttle, steer);
  };

  let lastDragSeq = engine.getAprilTagDragSeq().seq;
  const visitedIds = new Set<number>();

  const checkDraggedTagEvent = (): number | null => {
    const d = engine.getAprilTagDragSeq();
    if (d.seq !== lastDragSeq && d.draggingTagId === null && d.tagId !== null) {
      lastDragSeq = d.seq;
      return d.tagId;
    }
    return null;
  };

  const getTagObs = (tagId: number) => {
    const obsList = engine.getAprilTagCameraObservations(cfg.tagSizeM, calib);
    return obsList.find((o) => o.id === tagId) ?? null;
  };

  const printTable = () => {
    log(`BẢNG APRILTAG — họ tag36h11, cạnh ${cfg.tagSizeM.toFixed(2)} m`);
    log('ID | Vai trò | Vị trí | Scan | Dừng (m) | Tốc độ');
    for (const t of cfg.waypoints) {
      log(
        `#${t.tag_id} | ${t.role} | ${t.position} | ${t.direction} | ${t.desired_z_m.toFixed(2)}m | ${t.forward_speed.toFixed(2)}`
      );
    }
  };

  const scanForTag = async (
    wp: ParsedAprilTagWaypoint,
    debug = true
  ): Promise<{ found: boolean; interruptedByDragTag: number | null }> => {
    const tStart = performance.now();
    // Scale Jetson micro-PWM (0.06) to smooth visible 3D angular velocity
    const simTurn = Math.max(0.28, Math.min(0.75, wp.turn_speed_scan * 6.5));
    const [leftSpd, rightSpd] =
      wp.direction === 'left' ? [-simTurn, simTurn] : [simTurn, -simTurn];

    engine.setPythonAprilTagContext({
      active: true,
      targetTagId: wp.tag_id,
      visitedTagIds: Array.from(visitedIds),
      phase: 'seeking',
    });

    if (debug) {
      log(
        `[scan] Đang tìm tag ID ${wp.tag_id}, xoay ${wp.direction}, tốc độ ${wp.turn_speed_scan} ...`
      );
    }

    while (!isCancelled() && (performance.now() - tStart) / 1000 < wp.scan_timeout) {
      const dragged = checkDraggedTagEvent();
      if (dragged !== null) {
        engine.setAutoControl(0, 0);
        return { found: false, interruptedByDragTag: dragged };
      }

      const obs = getTagObs(wp.tag_id);
      if (obs && obs.seen) {
        engine.setAutoControl(0, 0);
        engine.setPythonAprilTagContext({
          active: true,
          targetTagId: wp.tag_id,
          visitedTagIds: Array.from(visitedIds),
          phase: 'detected',
        });
        await sleep(0.15);
        if (debug) {
          const elapsed = ((performance.now() - tStart) / 1000).toFixed(1);
          log(`[scan] ✅ Tìm thấy tag ${wp.tag_id}! Thời gian: ${elapsed}s  z=${obs.z_m.toFixed(3)}m`);
        }
        return { found: true, interruptedByDragTag: null };
      }

      // If an obstacle blocks line-of-sight to the tag, pivot slightly toward clear route via A*
      if (obs && obs.blocked) {
        const route = engine.planOptimalRouteTo(obs.worldX, obs.worldZ);
        if (route.length > 0) {
          const state = engine.getAutoTelemetry();
          const dx = route[0][0] - state.x;
          const dz = route[0][1] - state.z;
          const targetDeg = ((Math.atan2(-dx, -dz) * 180) / Math.PI + 360) % 360;
          const errDeg = ((targetDeg - state.headingDeg + 540) % 360) - 180;
          if (Math.abs(errDeg) > 28) {
            const dir = Math.sign(errDeg);
            engine.setAutoControl(0, dir * simTurn);
          } else {
            engine.setAutoControl(Math.max(0.35, wp.forward_speed * 2.0), errDeg / 35);
          }
          await sleep(0.06);
          continue;
        }
      }

      setMotors(leftSpd, rightSpd);
      await sleep(0.06);
    }

    engine.setAutoControl(0, 0);
    engine.clearOptimalPathVisual();
    if (debug) {
      log(`[scan] Hết thời gian (${wp.scan_timeout}s) — không tìm thấy tag ${wp.tag_id}.`);
    }
    return { found: false, interruptedByDragTag: null };
  };

  const approachTag = async (
    wp: ParsedAprilTagWaypoint,
    debug = true
  ): Promise<{ reached: boolean; interruptedByDragTag: number | null }> => {
    const tStart = performance.now();
    const simFwd = Math.max(0.34, Math.min(0.85, wp.forward_speed * 2.5));
    const simAlign = Math.max(0.24, Math.min(0.6, wp.approach_turn * 6.5));
    let lastLogMs = 0;

    if (debug) {
      log(
        `[approach] Đang tiến đến tag ${wp.tag_id} — mục tiêu: ${wp.desired_z_m.toFixed(2)}m +/- ${wp.stop_tolerance.toFixed(2)}m`
      );
    }

    while (!isCancelled() && (performance.now() - tStart) / 1000 < wp.approach_timeout) {
      const dragged = checkDraggedTagEvent();
      if (dragged !== null) {
        engine.setAutoControl(0, 0);
        engine.clearOptimalPathVisual();
        return { reached: false, interruptedByDragTag: dragged };
      }

      const dragState = engine.getAprilTagDragSeq();
      if (dragState.draggingTagId === wp.tag_id) {
        engine.setAutoControl(0, 0);
        engine.setPythonAprilTagContext({
          active: true,
          targetTagId: wp.tag_id,
          visitedTagIds: Array.from(visitedIds),
          phase: 'rerouting',
        });
        await sleep(0.08);
        continue;
      }

      const obs = getTagObs(wp.tag_id);
      if (!obs) break;

      // If obstacle blocks or tag moved outside FOV, use A* + steering to re-acquire line of sight
      if (!obs.seen) {
        engine.setPythonAprilTagContext({
          active: true,
          targetTagId: wp.tag_id,
          visitedTagIds: Array.from(visitedIds),
          phase: obs.blocked ? 'rerouting' : 'seeking',
        });

        if (obs.blocked) {
          const route = engine.planOptimalRouteTo(obs.worldX, obs.worldZ);
          const cur = engine.getAutoTelemetry();
          const nextPt = route[0] ?? [obs.worldX, obs.worldZ];
          const dx = nextPt[0] - cur.x;
          const dz = nextPt[1] - cur.z;
          const targetDeg = ((Math.atan2(-dx, -dz) * 180) / Math.PI + 360) % 360;
          const errDeg = ((targetDeg - cur.headingDeg + 540) % 360) - 180;
          if (Math.abs(errDeg) > 32) {
            engine.setAutoControl(0, Math.sign(errDeg) * Math.max(0.38, simAlign));
          } else {
            engine.setAutoControl(simFwd * 0.85, Math.max(-0.85, Math.min(0.85, errDeg / 32)));
          }
        } else {
          // Turn smoothly back toward the moved tag's camera side
          const cur = engine.getAutoTelemetry();
          const dx = obs.worldX - cur.x;
          const dz = obs.worldZ - cur.z;
          const targetDeg = ((Math.atan2(-dx, -dz) * 180) / Math.PI + 360) % 360;
          const errDeg = ((targetDeg - cur.headingDeg + 540) % 360) - 180;
          engine.setAutoControl(0, Math.sign(errDeg || 1) * Math.max(0.32, simAlign));
        }

        await sleep(0.05);
        continue;
      }

      engine.clearOptimalPathVisual();
      engine.setPythonAprilTagContext({
        active: true,
        targetTagId: wp.tag_id,
        visitedTagIds: Array.from(visitedIds),
        phase: 'detected',
      });

      const zErr = obs.z_m - wp.desired_z_m;
      const xErr = obs.x_m;

      const nowMs = performance.now();
      if (debug && nowMs - lastLogMs > 650) {
        lastLogMs = nowMs;
        log(
          `[approach] z=${obs.z_m.toFixed(3)}m  z_err=${zErr >= 0 ? '+' : ''}${zErr.toFixed(3)}m  x_err=${xErr >= 0 ? '+' : ''}${xErr.toFixed(3)}m`
        );
      }

      // 1. Điều kiện dừng: đủ gần cả khoảng cách lẫn lệch ngang
      if (Math.abs(zErr) <= wp.stop_tolerance && Math.abs(xErr) <= wp.center_margin) {
        engine.setAutoControl(0, 0);
        engine.setPythonAprilTagContext({
          active: true,
          targetTagId: wp.tag_id,
          visitedTagIds: Array.from(visitedIds),
          phase: 'scanning',
        });
        log(`[approach] ✅ Đã dừng tại z=${obs.z_m.toFixed(3)}m`);
        await sleep(0.35);
        return { reached: true, interruptedByDragTag: null };
      }

      // 2. Căn chỉnh ngang trước (chưa tiến khi còn lệch)
      if (Math.abs(xErr) > wp.center_margin) {
        const alignGain = Math.min(1, Math.max(0.45, Math.abs(xErr) / 0.35));
        if (xErr > 0) {
          setMotors(simAlign * alignGain, -simAlign * alignGain); // xoay phải
        } else {
          setMotors(-simAlign * alignGain, simAlign * alignGain); // xoay trái
        }
        await sleep(0.04);
        continue;
      }

      // 3. Điều chỉnh khoảng cách + giữ tâm nhẹ nhàng để tránh dao động
      const gentleSteer = Math.max(-0.25, Math.min(0.25, -xErr * 1.4));
      const speedScale = Math.min(1, Math.max(0.4, Math.abs(zErr) / 0.35));
      if (zErr > 0) {
        engine.setAutoControl(simFwd * speedScale, gentleSteer);
      } else {
        engine.setAutoControl(-simFwd * 0.45, gentleSteer * 0.5);
      }
      await sleep(0.04);
    }

    engine.setAutoControl(0, 0);
    engine.clearOptimalPathVisual();
    if (debug) {
      log(`[approach] Hết thời gian (${wp.approach_timeout}s).`);
    }
    return { reached: false, interruptedByDragTag: null };
  };

  const runMaze = async () => {
    log('🏁 BẮT ĐẦU THỬ THÁCH MÊ CUNG!');
    log('   Lộ trình: TAG ' + cfg.waypoints.map((w) => w.tag_id).join(' → TAG '));
    const tTotalStart = performance.now();
    visitedIds.clear();
    engine.setPythonAprilTagContext({
      active: true,
      targetTagId: cfg.waypoints[0]?.tag_id ?? 0,
      visitedTagIds: [],
      resetVisited: true,
      phase: 'seeking',
    });

    // Dynamic queue so dragging any AprilTag board prioritizes & reroutes to that board immediately
    const queue: ParsedAprilTagWaypoint[] = cfg.waypoints.map((w) => ({ ...w }));
    let stepNum = 0;

    while (!isCancelled() && queue.length > 0) {
      const wp = queue[0];
      stepNum++;
      log(`[Bước ${stepNum}] TAG ${wp.tag_id} (${wp.position})`);
      const tStep = performance.now();

      const scanRes = await scanForTag(wp, true);
      if (scanRes.interruptedByDragTag !== null) {
        const movedId = scanRes.interruptedByDragTag;
        visitedIds.delete(movedId);
        log(`[Dời Tag #${movedId}] Bảng AprilTag đã dời → Tự tìm đường mới tới Tag #${movedId}!`);
        const movedWp =
          cfg.waypoints.find((w) => w.tag_id === movedId) ??
          DEFAULT_WAYPOINTS.find((w) => w.tag_id === movedId);
        if (movedWp) {
          const filtered = queue.filter((q) => q.tag_id !== movedId);
          queue.length = 0;
          queue.push({ ...movedWp }, ...filtered);
        }
        engine.setPythonAprilTagContext({
          active: true,
          targetTagId: movedId,
          visitedTagIds: Array.from(visitedIds),
          phase: 'rerouting',
        });
        await sleep(0.15);
        continue;
      }

      if (!scanRes.found) {
        log(`❌ Không tìm thấy TAG ${wp.tag_id}! Dừng lại.`);
        return;
      }

      const appRes = await approachTag(wp, true);
      if (appRes.interruptedByDragTag !== null) {
        const movedId = appRes.interruptedByDragTag;
        visitedIds.delete(movedId);
        log(`[Dời Tag #${movedId}] Tự tính lại đường tới Tag #${movedId}!`);
        const movedWp =
          cfg.waypoints.find((w) => w.tag_id === movedId) ??
          DEFAULT_WAYPOINTS.find((w) => w.tag_id === movedId);
        if (movedWp) {
          const filtered = queue.filter((q) => q.tag_id !== movedId);
          queue.length = 0;
          queue.push({ ...movedWp }, ...filtered);
        }
        engine.setPythonAprilTagContext({
          active: true,
          targetTagId: movedId,
          visitedTagIds: Array.from(visitedIds),
          phase: 'rerouting',
        });
        await sleep(0.15);
        continue;
      }

      if (!appRes.reached) {
        log(`❌ Không thể tiến đến TAG ${wp.tag_id}! Dừng lại.`);
        return;
      }

      visitedIds.add(wp.tag_id);
      engine.markAprilTagVisitedVisual(wp.tag_id);
      queue.shift();

      const stepSec = ((performance.now() - tStep) / 1000).toFixed(1);
      log(`✅ TAG ${wp.tag_id} hoàn thành! Thời gian bước: ${stepSec}s`);
      if (wp.pause_after > 0 && queue.length > 0) {
        await sleep(Math.min(0.65, wp.pause_after));
      }
    }

    const totalSec = ((performance.now() - tTotalStart) / 1000).toFixed(2);
    log('🏆 HOÀN THÀNH MÊ CUNG!');
    log(`   Tổng thời gian: ${totalSec} giây · Số waypoint: ${cfg.waypoints.length}`);
  };

  const runSingle = async (tagId: number, direction: 'left' | 'right', desiredZ?: number) => {
    const base =
      cfg.waypoints.find((w) => w.tag_id === tagId) ??
      DEFAULT_WAYPOINTS.find((w) => w.tag_id === tagId) ??
      DEFAULT_WAYPOINTS[1];
    const wp: ParsedAprilTagWaypoint = {
      ...base,
      direction,
      desired_z_m: desiredZ ?? base.desired_z_m,
    };

    visitedIds.clear();
    engine.setPythonAprilTagContext({
      active: true,
      targetTagId: wp.tag_id,
      visitedTagIds: [],
      resetVisited: true,
      phase: 'seeking',
    });

    while (!isCancelled()) {
      const scanRes = await scanForTag(wp, true);
      if (scanRes.interruptedByDragTag !== null) {
        const movedId = scanRes.interruptedByDragTag;
        log(`[Dời Tag #${movedId}] Tự tìm đường mới tới Tag #${movedId}!`);
        const nextWp =
          cfg.waypoints.find((w) => w.tag_id === movedId) ??
          DEFAULT_WAYPOINTS.find((w) => w.tag_id === movedId);
        if (nextWp) Object.assign(wp, nextWp);
        continue;
      }
      if (!scanRes.found) return;

      const appRes = await approachTag(wp, true);
      if (appRes.interruptedByDragTag !== null) {
        const movedId = appRes.interruptedByDragTag;
        log(`[Dời Tag #${movedId}] Tự tìm đường mới tới Tag #${movedId}!`);
        const nextWp =
          cfg.waypoints.find((w) => w.tag_id === movedId) ??
          DEFAULT_WAYPOINTS.find((w) => w.tag_id === movedId);
        if (nextWp) Object.assign(wp, nextWp);
        continue;
      }
      if (appRes.reached) {
        visitedIds.add(wp.tag_id);
        engine.markAprilTagVisitedVisual(wp.tag_id);
      }
      return;
    }
  };

  try {
    const topLines = stripNonTopLevelLines(code);
    let executedExplicitCall = false;

    for (const line of topLines) {
      if (isCancelled()) break;

      if (/print_apriltag_table\s*\(\s*\)/.test(line)) {
        executedExplicitCall = true;
        printTable();
        continue;
      }

      if (/setup_camera\s*\(/.test(line)) {
        executedExplicitCall = true;
        log('Camera CSI IMX219 (640x480) đang hoạt động trong mô phỏng 3D.');
        continue;
      }

      const printMatch = line.match(/^print\s*\(\s*["']([^"']*)["']\s*\)$/);
      if (printMatch) {
        executedExplicitCall = true;
        log(printMatch[1]);
        continue;
      }

      const sleepMatch = line.match(/^time\.sleep\s*\(\s*([0-9.]+)\s*\)$/);
      if (sleepMatch) {
        executedExplicitCall = true;
        await sleep(Number(sleepMatch[1]) || 0.2);
        continue;
      }

      const motorsMatch = line.match(
        /^(?:robot\.|nav\.robot\.)set_motors\s*\(\s*([+-]?[0-9.]+)\s*,\s*([+-]?[0-9.]+)\s*\)$/
      );
      if (motorsMatch) {
        executedExplicitCall = true;
        setMotors(Number(motorsMatch[1]), Number(motorsMatch[2]));
        continue;
      }

      if (/^(?:robot\.|nav\.robot\.)stop\s*\(\s*\)$/.test(line)) {
        executedExplicitCall = true;
        engine.setAutoControl(0, 0);
        continue;
      }

      const runAllMatch = line.match(/run_all\s*\(([^)]*)\)/);
      if (runAllMatch) {
        executedExplicitCall = true;
        const args = runAllMatch[1];
        log(
          `Đã tải thông số camera: fx=${calib.fx.toFixed(1)} fy=${calib.fy.toFixed(1)} cx=${calib.cx.toFixed(1)} cy=${calib.cy.toFixed(1)} RMS=${calib.rms.toFixed(4)} px`
        );
        if (/["']single["']/.test(args)) {
          const tidMatch = args.match(/target_tag_id\s*=\s*(\d+)/) || args.match(/,\s*(\d+)/);
          const tid = tidMatch ? Number(tidMatch[1]) : cfg.singleTargetId;
          const dir = /right/.test(args) ? 'right' : 'left';
          await runSingle(tid, dir, cfg.singleDesiredZ);
        } else {
          await runMaze();
        }
        continue;
      }

      if (/run_maze\s*\(/.test(line)) {
        executedExplicitCall = true;
        log(
          `Đã tải thông số camera: fx=${calib.fx.toFixed(1)} fy=${calib.fy.toFixed(1)} cx=${calib.cx.toFixed(1)} cy=${calib.cy.toFixed(1)} RMS=${calib.rms.toFixed(4)} px`
        );
        await runMaze();
        continue;
      }

      const goMatch = line.match(/go_to_tag\s*\(([^)]*)\)/);
      if (goMatch) {
        executedExplicitCall = true;
        const args = goMatch[1];
        const tidMatch = args.match(/(\d+)/);
        const tid = tidMatch ? Number(tidMatch[1]) : cfg.singleTargetId;
        const dir = /right/.test(args) ? 'right' : 'left';
        const zMatch = args.match(/desired_z_m\s*=\s*([0-9.]+)/);
        await runSingle(tid, dir, zMatch ? Number(zMatch[1]) : undefined);
        continue;
      }
    }

    // If user pasted/loaded the full module (apriltag_jetbot.py) directly without uncommenting run_all("maze")
    if (!executedExplicitCall && !isCancelled()) {
      log(
        `Đã tải thông số camera: fx=${calib.fx.toFixed(1)} fy=${calib.fy.toFixed(1)} cx=${calib.cx.toFixed(1)} cy=${calib.cy.toFixed(1)} RMS=${calib.rms.toFixed(4)} px`
      );
      printTable();
      log('Tự động kích hoạt run_all("maze") — TAG 0 → TAG 1 → TAG 2 → TAG 3');
      await runMaze();
    }
  } finally {
    engine.setAutoControl(0, 0);
    engine.clearOptimalPathVisual();
    engine.setPythonAprilTagContext({ active: false });
  }
}
