import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Play,
  Square,
  RotateCcw,
  Crosshair,
  X,
  Code2,
  Terminal,
  BookOpen,
  Eraser,
} from 'lucide-react';
import { GameEngine } from '../three/GameEngine';
import { RoverStats } from '../types/game';
import { ROBOT_CODE_SAMPLES } from '../data/robotCodeSamples';
import { runRobotScript, RobotScriptController } from '../utils/robotScriptRunner';

interface RobotCodeModalProps {
  isOpen: boolean;
  engine: GameEngine | null;
  stats: RoverStats;
  shouldStop?: boolean;
  onClose: () => void;
  onEnsurePlaying: () => void;
  onRunningChange?: (running: boolean) => void;
}

const STORAGE_KEY_PREFIX = 'jetbot_code_draft_';

const API_SNIPPETS: { label: string; snippet: string; desc: string }[] = [
  { label: 'moveDistance', snippet: 'await robot.moveDistance(8, 0.7);\n', desc: 'Tiến/lùi theo mét' },
  { label: 'turnAngle', snippet: 'await robot.turnAngle(90, 0.65);\n', desc: 'Xoay góc (+trái / -phải)' },
  { label: 'goTo', snippet: 'await robot.goTo(0, -40, 0.75);\n', desc: 'Tự lái tới tọa độ (x, z)' },
  { label: 'setMotors', snippet: 'robot.setMotors(0.8, 0.4);\n', desc: 'Chỉnh tốc độ bánh trái/phải' },
  { label: 'forward', snippet: 'robot.forward(0.65);\n', desc: 'Chạy thẳng liên tục' },
  { label: 'boost', snippet: 'robot.boost(true);\n', desc: 'Bật/tắt tăng tốc' },
  { label: 'scan', snippet: 'robot.scan();\n', desc: 'Phát xung quét LIDAR' },
  { label: 'sleep', snippet: 'await sleep(1.0);\n', desc: 'Chờ theo giây' },
  { label: 'getState', snippet: 'const s = robot.getState();\nlog(s.x, s.z, s.headingDeg);\n', desc: 'Đọc vị trí & hướng' },
  { label: 'stop', snippet: 'robot.stop();\n', desc: 'Dừng động cơ' },
];

function loadSavedCode(sampleId: string, fallback: string): string {
  try {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}${sampleId}`);
    return saved !== null ? saved : fallback;
  } catch {
    return fallback;
  }
}

export const RobotCodeModal: React.FC<RobotCodeModalProps> = ({
  isOpen,
  engine,
  stats,
  shouldStop = false,
  onClose,
  onEnsurePlaying,
  onRunningChange,
}) => {
  const [selectedSampleId, setSelectedSampleId] = useState<string>(ROBOT_CODE_SAMPLES[0].id);
  const [code, setCode] = useState<string>(() =>
    loadSavedCode(ROBOT_CODE_SAMPLES[0].id, ROBOT_CODE_SAMPLES[0].code)
  );
  const [isRunning, setIsRunning] = useState(false);
  const [showApiHelp, setShowApiHelp] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const controllerRef = useRef<RobotScriptController | null>(null);
  const logContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const currentSample =
    ROBOT_CODE_SAMPLES.find((s) => s.id === selectedSampleId) || ROBOT_CODE_SAMPLES[0];

  const lineNumbers = useMemo(() => {
    const count = Math.max(1, code.split('\n').length);
    return Array.from({ length: count }, (_, idx) => idx + 1);
  }, [code]);

  useEffect(() => {
    onRunningChange?.(isRunning);
  }, [isRunning, onRunningChange]);

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs, error]);

  // Persist user edits per sample
  useEffect(() => {
    try {
      localStorage.setItem(`${STORAGE_KEY_PREFIX}${selectedSampleId}`, code);
    } catch {
      // Ignore storage quota errors
    }
  }, [selectedSampleId, code]);

  // Stop any running script if drawer unmounts
  useEffect(() => {
    return () => {
      controllerRef.current?.stop();
      controllerRef.current = null;
      onRunningChange?.(false);
    };
  }, [onRunningChange]);

  const handleStop = useCallback(() => {
    controllerRef.current?.stop();
    controllerRef.current = null;
    engine?.clearAutoControl();
    setIsRunning(false);
  }, [engine]);

  // Auto-stop if game enters exploded view or gameover
  useEffect(() => {
    if (shouldStop && isRunning) {
      handleStop();
    }
  }, [shouldStop, isRunning, handleStop]);

  const handleRun = useCallback(() => {
    if (!engine) return;

    controllerRef.current?.stop();
    controllerRef.current = null;

    onEnsurePlaying();
    setError(null);
    setLogs([]);
    setIsRunning(true);

    const controller = runRobotScript(code, engine, {
      onLog: (msg) => {
        setLogs((prev) => [...prev.slice(-49), msg]);
      },
      onError: (errMsg) => {
        setError(errMsg);
      },
      onFinish: () => {
        setIsRunning(false);
        controllerRef.current = null;
      },
    });

    controllerRef.current = controller;
  }, [code, engine, onEnsurePlaying]);

  const handleSelectSample = (sampleId: string) => {
    if (isRunning) {
      handleStop();
    }
    const found = ROBOT_CODE_SAMPLES.find((s) => s.id === sampleId);
    if (found) {
      setSelectedSampleId(found.id);
      setCode(loadSavedCode(found.id, found.code));
      setError(null);
      setLogs([]);
    }
  };

  const handleResetSample = () => {
    if (isRunning) {
      handleStop();
    }
    try {
      localStorage.removeItem(`${STORAGE_KEY_PREFIX}${currentSample.id}`);
    } catch {
      // Ignore storage errors
    }
    setCode(currentSample.code);
    setError(null);
    setLogs([]);
  };

  const handleResetCenter = () => {
    if (isRunning) {
      handleStop();
    }
    engine?.resetRoverToCenter();
    setLogs((prev) => [...prev.slice(-49), 'Đã đưa JetBot về tọa độ tâm (0, 0).']);
  };

  const insertSnippet = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setCode((prev) => (prev.endsWith('\n') || prev === '' ? prev + snippet : prev + '\n' + snippet));
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const nextCode = code.substring(0, start) + snippet + code.substring(end);
    setCode(nextCode);
    setShowApiHelp(false);
    requestAnimationFrame(() => {
      el.focus();
      el.selectionStart = el.selectionEnd = start + snippet.length;
    });
  };

  const handleTextareaScroll = () => {
    if (textareaRef.current && gutterRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation();

    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleRun();
      return;
    }

    const target = e.currentTarget;
    const start = target.selectionStart;
    const end = target.selectionEnd;

    if (e.key === 'Tab') {
      e.preventDefault();
      const nextCode = code.substring(0, start) + '  ' + code.substring(end);
      setCode(nextCode);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
      return;
    }

    if (e.key === 'Enter') {
      const lineStart = code.lastIndexOf('\n', start - 1) + 1;
      const currentLine = code.slice(lineStart, start);
      const indentMatch = currentLine.match(/^\s*/);
      const indent = indentMatch ? indentMatch[0] : '';
      const extraIndent = currentLine.trimEnd().endsWith('{') ? '  ' : '';
      if (indent.length > 0 || extraIndent.length > 0) {
        e.preventDefault();
        const insertion = '\n' + indent + extraIndent;
        const nextCode = code.substring(0, start) + insertion + code.substring(end);
        setCode(nextCode);
        requestAnimationFrame(() => {
          target.selectionStart = target.selectionEnd = start + insertion.length;
        });
      }
    }
  };

  if (!isOpen) {
    return null;
  }

  return (
    <div
      data-no-canvas-wheel="true"
      className="fixed left-4 top-[106px] sm:top-[112px] bottom-4 sm:bottom-6 w-[calc(100vw-2rem)] sm:w-[400px] z-30 pointer-events-auto bg-slate-950/92 border border-white/10 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Code2 className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className="font-display font-semibold text-sm text-white truncate">
            Tự động lái (Code)
          </span>
          {isRunning && (
            <span className="inline-flex items-center gap-1 text-[11px] text-rose-400 font-medium shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
              Đang vẽ đỏ
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setShowApiHelp((prev) => !prev)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] transition-colors ${
              showApiHelp
                ? 'bg-cyan-400 text-slate-950 font-medium'
                : 'text-slate-300 hover:text-white hover:bg-white/10'
            }`}
            title="Xem danh sách lệnh điều khiển"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Lệnh</span>
          </button>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            title="Đóng trình soạn code [K]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Sample Presets + Live Mini Coordinates */}
      <div className="px-3.5 pt-2.5 pb-2 border-b border-white/10 space-y-2 shrink-0">
        <div className="flex flex-wrap gap-1.5">
          {ROBOT_CODE_SAMPLES.map((sample) => {
            const active = sample.id === selectedSampleId;
            return (
              <button
                key={sample.id}
                onClick={() => handleSelectSample(sample.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-cyan-400 text-slate-950'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {sample.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <p className="text-slate-400 leading-snug truncate">{currentSample.description}</p>
          <span className="text-slate-400 font-mono tabular-nums shrink-0 text-[10px]">
            ({stats.position.x}, {stats.position.z}) · {stats.heading}°
          </span>
        </div>
      </div>

      {/* API Reference Drawer OR Code Editor */}
      <div className="flex-1 min-h-[160px] flex flex-col p-3 gap-2 overflow-hidden">
        {showApiHelp ? (
          <div className="flex-1 overflow-y-auto rounded-xl bg-slate-900/95 border border-white/10 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between pb-1 border-b border-white/10">
              <span className="text-[11px] font-medium text-white">
                Bấm vào lệnh để chèn vào trình soạn thảo
              </span>
              <button
                onClick={() => setShowApiHelp(false)}
                className="text-[11px] text-cyan-400 hover:text-cyan-300"
              >
                Quay lại
              </button>
            </div>
            {API_SNIPPETS.map((item) => (
              <button
                key={item.label}
                onClick={() => insertSnippet(item.snippet)}
                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-transparent hover:border-cyan-400/30 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-cyan-300 font-medium">
                    {item.snippet.trim()}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">{item.desc}</div>
              </button>
            ))}
          </div>
        ) : (
          <div className="flex-1 flex rounded-xl bg-slate-900/95 border border-white/10 focus-within:border-cyan-400/60 overflow-hidden">
            {/* Synchronized Line Numbers Gutter */}
            <div
              ref={gutterRef}
              aria-hidden="true"
              className="w-8 py-2.5 px-1.5 bg-slate-950/60 border-r border-white/5 font-mono text-[11px] leading-[1.6] text-slate-600 text-right select-none overflow-hidden shrink-0"
            >
              {lineNumbers.map((num) => (
                <div key={num}>{num}</div>
              ))}
            </div>

            <textarea
              ref={textareaRef}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onScroll={handleTextareaScroll}
              onKeyDown={handleTextareaKeyDown}
              spellCheck={false}
              placeholder="// Nhập lệnh điều khiển JetBot ở đây..."
              className="flex-1 w-full resize-none bg-transparent focus:outline-none py-2.5 px-2.5 font-mono text-[12px] leading-[1.6] text-slate-100 placeholder:text-slate-600"
            />
          </div>
        )}

        {/* Action Row */}
        <div className="flex items-center gap-2 shrink-0">
          {isRunning ? (
            <button
              onClick={handleStop}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-semibold text-xs transition-colors"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Dừng lại</span>
            </button>
          ) : (
            <button
              onClick={handleRun}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition-colors"
              title="Chạy code (Ctrl + Enter)"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Chạy code</span>
            </button>
          )}

          <button
            onClick={handleResetCenter}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs transition-colors"
            title="Đưa robot về tọa độ tâm (0, 0)"
          >
            <Crosshair className="w-3.5 h-3.5 text-cyan-400" />
            <span>Về tâm</span>
          </button>

          <button
            onClick={() => engine?.clearCodePath()}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-rose-400 hover:text-rose-300 transition-colors"
            title="Xóa đường màu đỏ đã vẽ"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={handleResetSample}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition-colors"
            title="Khôi phục code mẫu gốc"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mini Console Output */}
      <div className="border-t border-white/10 bg-black/50 px-3.5 py-2 shrink-0">
        <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
          <span className="flex items-center gap-1 font-medium text-slate-300">
            <Terminal className="w-3 h-3 text-cyan-400" />
            Nhật ký chạy (Ctrl+Enter)
          </span>
          {(logs.length > 0 || error) && (
            <button
              onClick={() => {
                setLogs([]);
                setError(null);
              }}
              className="text-slate-500 hover:text-slate-300 transition-colors"
            >
              Xóa
            </button>
          )}
        </div>
        <div
          ref={logContainerRef}
          className="h-[72px] overflow-y-auto font-mono text-[11px] leading-snug space-y-0.5"
        >
          {error && (
            <div className="text-rose-400 break-words">
              {error}
            </div>
          )}
          {logs.length === 0 && !error ? (
            <div className="text-slate-500">
              Chọn mẫu hoặc sửa code rồi nhấn &ldquo;Chạy code&rdquo;...
            </div>
          ) : (
            logs.map((line, i) => (
              <div key={i} className="text-emerald-300/90 break-words">
                &gt; {line}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
