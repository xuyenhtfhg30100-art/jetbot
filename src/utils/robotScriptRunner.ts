import { GameEngine } from '../three/GameEngine';
import {
  isPythonRobotScript,
  executeAprilTagPythonScript,
} from './apriltagPythonRunner';

export interface RobotScriptController {
  stop: () => void;
}

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
  ...args: string[]
) => (...fnArgs: unknown[]) => Promise<void>;

function formatScriptError(err: unknown): string {
  if (err instanceof SyntaxError) {
    return `Lỗi cú pháp: ${err.message}`;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

export function runRobotScript(
  code: string,
  engine: GameEngine,
  callbacks: {
    onLog: (msg: string) => void;
    onError: (err: string) => void;
    onFinish: () => void;
  }
): RobotScriptController {
  let cancelled = false;
  const abortCallbacks = new Set<() => void>();

  const ensureActive = () => {
    if (cancelled) {
      throw new Error('__SCRIPT_CANCELLED__');
    }
  };

  const sleep = (seconds: number) =>
    new Promise<void>((resolve, reject) => {
      if (cancelled) {
        reject(new Error('__SCRIPT_CANCELLED__'));
        return;
      }

      const ms = Math.max(0, (Number(seconds) || 0) * 1000);
      let timer = 0;

      const onAbort = () => {
        clearTimeout(timer);
        abortCallbacks.delete(onAbort);
        reject(new Error('__SCRIPT_CANCELLED__'));
      };

      abortCallbacks.add(onAbort);

      timer = window.setTimeout(() => {
        abortCallbacks.delete(onAbort);
        if (cancelled) {
          reject(new Error('__SCRIPT_CANCELLED__'));
        } else {
          resolve();
        }
      }, ms);
    });

  const clamp01 = (v: number) => Math.max(0, Math.min(1, Number(v) || 0));
  const clamp11 = (v: number) => Math.max(-1, Math.min(1, Number(v) || 0));

  const settleStop = async () => {
    engine.setAutoControl(0, 0);
    const waitStart = performance.now();
    while (!cancelled && performance.now() - waitStart < 450) {
      if (Math.abs(engine.getAutoTelemetry().speed) < 0.8) break;
      await sleep(0.02);
    }
  };

  const robot = {
    forward: (speed = 0.65) => {
      ensureActive();
      engine.setAutoControl(clamp01(speed), 0);
    },
    backward: (speed = 0.5) => {
      ensureActive();
      engine.setAutoControl(-clamp01(speed), 0);
    },
    left: (speed = 0.6) => {
      ensureActive();
      engine.setAutoControl(0, clamp01(speed));
    },
    right: (speed = 0.6) => {
      ensureActive();
      engine.setAutoControl(0, -clamp01(speed));
    },
    drive: (throttle: number, steer: number) => {
      ensureActive();
      engine.setAutoControl(clamp11(throttle), clamp11(steer));
    },
    setMotors: (leftMotor: number, rightMotor: number) => {
      ensureActive();
      const l = clamp11(leftMotor);
      const r = clamp11(rightMotor);
      const throttle = (l + r) * 0.5;
      const steer = clamp11(r - l);
      engine.setAutoControl(throttle, steer);
    },
    set_motors: (leftMotor: number, rightMotor: number) => {
      robot.setMotors(leftMotor, rightMotor);
    },
    stop: () => {
      engine.setAutoControl(0, 0, false);
    },
    boost: (active: boolean) => {
      ensureActive();
      engine.setAutoBoost(Boolean(active));
    },
    scan: () => {
      ensureActive();
      engine.triggerScan(false);
    },
    getState: () => {
      ensureActive();
      return engine.getAutoTelemetry();
    },
    turnAngle: async (degrees: number, speed = 0.65) => {
      ensureActive();
      const targetTurn = Number(degrees) || 0;
      if (Math.abs(targetTurn) < 0.5) return;

      const spd = Math.max(0.25, clamp01(speed));
      const maxDurationMs = Math.max(4000, (Math.abs(targetTurn) / 90) * (3500 / spd));
      const startTime = performance.now();

      let prevDeg = engine.getAutoTelemetry().headingDeg;
      let turned = 0;

      while (!cancelled && performance.now() - startTime < maxDurationMs) {
        const curDeg = engine.getAutoTelemetry().headingDeg;
        const step = ((curDeg - prevDeg + 540) % 360) - 180;
        turned += step;
        prevDeg = curDeg;

        const remaining = targetTurn - turned;
        if (Math.abs(remaining) <= 1.5) break;

        const steerDir = Math.sign(remaining);
        const slowFactor = Math.min(1, Math.max(0.28, Math.abs(remaining) / 40));
        engine.setAutoControl(0, steerDir * spd * slowFactor);
        await sleep(0.02);
      }

      engine.setAutoControl(0, 0);
    },
    moveDistance: async (meters: number, speed = 0.65) => {
      ensureActive();
      const start = engine.getAutoTelemetry();
      const targetDist = Math.abs(Number(meters) || 0);
      if (targetDist < 0.1) return;

      const dir = meters >= 0 ? 1 : -1;
      const spd = Math.max(0.2, clamp01(speed));
      const maxDurationMs = Math.max(2500, (targetDist / spd) * 350);
      const startTime = performance.now();

      while (!cancelled && performance.now() - startTime < maxDurationMs) {
        const cur = engine.getAutoTelemetry();
        const traveled = Math.hypot(cur.x - start.x, cur.z - start.z);
        const remaining = targetDist - traveled;
        if (remaining <= 0.25) break;

        const slowFactor = Math.min(1, Math.max(0.28, remaining / 2.8));
        engine.setAutoControl(dir * spd * slowFactor, 0);
        await sleep(0.02);
      }

      await settleStop();
    },
    goTo: async (x: number, z: number, speed = 0.75) => {
      ensureActive();
      const targetX = Number(x) || 0;
      const targetZ = Number(z) || 0;
      const spd = Math.max(0.25, clamp01(speed));

      const startPos = engine.getAutoTelemetry();
      const totalDist = Math.hypot(targetX - startPos.x, targetZ - startPos.z);
      if (totalDist <= 1.2) return;

      const maxDurationMs = Math.max(5000, (totalDist / spd) * 600);
      const startTime = performance.now();
      let lastPlanTime = 0;
      let route = engine.planOptimalRouteTo(targetX, targetZ);
      let wpIdx = 0;

      while (!cancelled && performance.now() - startTime < maxDurationMs) {
        const cur = engine.getAutoTelemetry();
        const finalDist = Math.hypot(targetX - cur.x, targetZ - cur.z);
        if (finalDist <= 1.35) break;

        const now = performance.now();
        if (now - lastPlanTime > 320 || route.length === 0) {
          lastPlanTime = now;
          route = engine.planOptimalRouteTo(targetX, targetZ);
          wpIdx = 0;
        }

        while (
          wpIdx < route.length - 1 &&
          Math.hypot(route[wpIdx][0] - cur.x, route[wpIdx][1] - cur.z) < 3.6
        ) {
          wpIdx++;
        }

        const wp = route[Math.min(wpIdx, route.length - 1)] ?? [targetX, targetZ];
        const dx = wp[0] - cur.x;
        const dz = wp[1] - cur.z;
        const dist = Math.hypot(dx, dz);

        // Rover forward is (-sin(heading), -cos(heading))
        const targetHeadingDeg = ((Math.atan2(-dx, -dz) * 180) / Math.PI + 360) % 360;
        const angleErr = ((targetHeadingDeg - cur.headingDeg + 540) % 360) - 180;

        if (Math.abs(angleErr) > 35) {
          // Pivot toward waypoint first before accelerating
          const steerDir = Math.sign(angleErr);
          const turnRate = Math.min(1, Math.max(0.35, Math.abs(angleErr) / 45));
          engine.setAutoControl(0, steerDir * Math.max(0.5, spd) * turnRate);
        } else {
          const steer = Math.max(-1, Math.min(1, angleErr / 30));
          const distScale = Math.min(1, Math.max(0.35, Math.min(dist, finalDist) / 4.0));
          engine.setAutoControl(spd * distScale, steer);
        }

        await sleep(0.02);
      }

      engine.clearOptimalPathVisual();
      await settleStop();
    },
  };

  const log = (...args: unknown[]) => {
    if (cancelled) return;
    const text = args
      .map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a)))
      .join(' ');
    callbacks.onLog(text);
  };

  engine.startCodePathRecording();

  (async () => {
    try {
      if (isPythonRobotScript(code)) {
        await executeAprilTagPythonScript(code, engine, {
          sleep,
          isCancelled: () => cancelled,
          log,
        });
      } else {
        const fn = new AsyncFunction('robot', 'sleep', 'log', code);
        await fn(robot, sleep, log);
      }
      if (!cancelled) {
        engine.clearAutoControl();
        engine.stopCodePathRecording();
        callbacks.onFinish();
      }
    } catch (err) {
      engine.clearAutoControl();
      engine.stopCodePathRecording();
      if (err instanceof Error && err.message === '__SCRIPT_CANCELLED__') {
        callbacks.onFinish();
        return;
      }
      callbacks.onError(formatScriptError(err));
      callbacks.onFinish();
    }
  })();

  return {
    stop: () => {
      if (cancelled) return;
      cancelled = true;
      abortCallbacks.forEach((cb) => cb());
      abortCallbacks.clear();
      engine.clearAutoControl();
      engine.stopCodePathRecording();
    },
  };
}
