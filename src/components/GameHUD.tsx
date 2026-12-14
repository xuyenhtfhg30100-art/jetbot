import React, { useState, useEffect } from 'react';
import {
  Shield,
  Zap,
  Cpu,
  Radio,
  Search,
  Volume2,
  VolumeX,
  Eye,
  EyeOff,
  Layers,
  Sliders,
  Camera,
  Image,
  Code2,
  Map as MapIcon,
  Check,
  Gauge,
  Minus,
  Plus,
  Navigation,
  Flag,
  Play,
  RotateCcw,
  Square,
  Sparkles,
  Trash2,
  Radar,
  QrCode,
} from 'lucide-react';
import { RoverStats, TechSector } from '../types/game';
import { CameraMode, AutopilotMode } from '../three/GameEngine';
import { MAP_PRESETS, MapId, getMapPreset } from '../data/maps';
import { settingsManager } from '../utils/settings';
import { MISSION_STAGES, MissionProgressState } from '../data/missionCourse';
import { AprilTagTelemetry } from '../data/aprilTags';

interface GameHUDProps {
  stats: RoverStats;
  nearSector: TechSector | null;
  sectors: TechSector[];
  onTriggerScan: () => void;
  onOpenTerminal: () => void;
  onToggleCamera: () => void;
  onSelectCamera?: (mode: CameraMode) => void;
  cameraMode: CameraMode;
  autopilotMode?: AutopilotMode;
  autopilotNotice?: string | null;
  autopilotSpeedPhase?: string | null;
  onToggleAutopilot?: () => void;
  onSelectAutopilotMode?: (mode: AutopilotMode) => void;
  aprilTagTelemetry?: AprilTagTelemetry | null;
  onSelectAprilTagTarget?: (tagId: number) => void;
  onResetAprilTagStations?: () => void;
  onRunAprilTagPython?: () => void;
  missionProgress?: MissionProgressState;
  onStartMission?: () => void;
  onResetMission?: () => void;
  autoSpamXp?: boolean;
  onSpawnXpOrbs?: (count: number, mode: 'around' | 'arena') => void;
  onToggleAutoSpamXp?: () => void;
  onClearXpOrbs?: () => void;
  onOpenSpecs: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  isExploded?: boolean;
  onToggleExploded?: () => void;
  onOpenSettings?: () => void;
  isCodeOpen?: boolean;
  isScriptRunning?: boolean;
  onToggleCode?: () => void;
  onRadarVisibilityChange?: (visible: boolean) => void;
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Theo sau',
  fpv: 'Thứ nhất',
  top: 'Từ trên',
  underside: 'Gầm xe',
  inspect: '360°',
};

const CAMERA_OPTIONS: Array<{ mode: CameraMode; label: string }> = [
  { mode: 'chase', label: 'Theo sau xe' },
  { mode: 'fpv', label: 'Góc nhìn thứ nhất' },
  { mode: 'top', label: 'Từ trên xuống' },
  { mode: 'underside', label: 'Soi gầm xe' },
  { mode: 'inspect', label: 'Xoay 360°' },
];

const AUTOPILOT_OPTIONS: Array<{ mode: AutopilotMode; label: string }> = [
  { mode: 'apriltag', label: 'AprilTag 4 trạm' },
  { mode: 'mission', label: 'Bài học 5 khu vực' },
  { mode: 'collect', label: 'Thu thập lõi' },
  { mode: 'patrol', label: 'Tuần tra' },
  { mode: 'avoid', label: 'Né vật cản' },
  { mode: 'off', label: 'Tắt tự lái' },
];

const AUTOPILOT_SHORT_LABELS: Record<AutopilotMode, string> = {
  off: 'Tự lái',
  apriltag: 'AprilTag',
  mission: 'Bài học 5 khu',
  collect: 'Thu thập lõi',
  patrol: 'Tuần tra',
  avoid: 'Né vật cản',
};

export const GameHUD: React.FC<GameHUDProps> = ({
  stats,
  nearSector,
  sectors,
  onTriggerScan,
  onOpenTerminal,
  onToggleCamera,
  onSelectCamera,
  cameraMode,
  autopilotMode = 'off',
  autopilotNotice = null,
  autopilotSpeedPhase = null,
  onToggleAutopilot,
  onSelectAutopilotMode,
  aprilTagTelemetry = null,
  onSelectAprilTagTarget,
  onResetAprilTagStations,
  onRunAprilTagPython,
  missionProgress = { activeStageIndex: 0, completed: false, isMissionAutopilot: false, elapsedSec: 0 },
  onStartMission,
  onResetMission,
  autoSpamXp = false,
  onSpawnXpOrbs,
  onToggleAutoSpamXp,
  onClearXpOrbs,
  onOpenSpecs,
  isMuted,
  onToggleMute,
  isExploded,
  onToggleExploded,
  onOpenSettings,
  isCodeOpen,
  isScriptRunning,
  onToggleCode,
  onRadarVisibilityChange,
}) => {
  const [minimalHidden, setMinimalHidden] = useState(false);
  const [missionPanelOpen, setMissionPanelOpen] = useState(false);
  const [mapMenuOpen, setMapMenuOpen] = useState(false);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [cameraMenuOpen, setCameraMenuOpen] = useState(false);
  const [autopilotMenuOpen, setAutopilotMenuOpen] = useState(false);
  const [xpMenuOpen, setXpMenuOpen] = useState(false);
  const [activeMapId, setActiveMapId] = useState<MapId>(settingsManager.get().mapId);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(
    settingsManager.get().speedMultiplier ?? 1.0
  );
  const [topDownHeight, setTopDownHeight] = useState<number>(
    settingsManager.get().topDownHeight ?? 24
  );
  const [topDownFollowHeading, setTopDownFollowHeading] = useState<boolean>(
    settingsManager.get().topDownFollowHeading ?? false
  );
  const [fpvFov, setFpvFov] = useState<number>(settingsManager.get().fpvFov ?? 72);
  const [fpvPitch, setFpvPitch] = useState<number>(settingsManager.get().fpvPitch ?? 0);
  const [lidarScanRing, setLidarScanRing] = useState<boolean>(
    settingsManager.get().lidarScanRing ?? true
  );

  const mapMenuRef = React.useRef<HTMLDivElement>(null);
  const speedMenuRef = React.useRef<HTMLDivElement>(null);
  const cameraMenuRef = React.useRef<HTMLDivElement>(null);
  const autopilotMenuRef = React.useRef<HTMLDivElement>(null);
  const xpMenuRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    return settingsManager.subscribe((s) => {
      setActiveMapId(s.mapId);
      setSpeedMultiplier(s.speedMultiplier ?? 1.0);
      setTopDownHeight(s.topDownHeight ?? 24);
      setTopDownFollowHeading(s.topDownFollowHeading ?? false);
      setFpvFov(s.fpvFov ?? 72);
      setFpvPitch(s.fpvPitch ?? 0);
      setLidarScanRing(s.lidarScanRing ?? true);
    });
  }, []);

  useEffect(() => {
    if (!mapMenuOpen && !speedMenuOpen && !cameraMenuOpen && !autopilotMenuOpen && !xpMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (mapMenuOpen && mapMenuRef.current && !mapMenuRef.current.contains(e.target as Node)) {
        setMapMenuOpen(false);
      }
      if (speedMenuOpen && speedMenuRef.current && !speedMenuRef.current.contains(e.target as Node)) {
        setSpeedMenuOpen(false);
      }
      if (cameraMenuOpen && cameraMenuRef.current && !cameraMenuRef.current.contains(e.target as Node)) {
        setCameraMenuOpen(false);
      }
      if (
        autopilotMenuOpen &&
        autopilotMenuRef.current &&
        !autopilotMenuRef.current.contains(e.target as Node)
      ) {
        setAutopilotMenuOpen(false);
      }
      if (xpMenuOpen && xpMenuRef.current && !xpMenuRef.current.contains(e.target as Node)) {
        setXpMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        setMapMenuOpen(false);
        setSpeedMenuOpen(false);
        setCameraMenuOpen(false);
        setAutopilotMenuOpen(false);
        setXpMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onEsc);
    };
  }, [mapMenuOpen, speedMenuOpen, cameraMenuOpen, autopilotMenuOpen, xpMenuOpen]);

  const adjustSpeed = (next: number) => {
    const clamped = Math.round(Math.max(0.3, Math.min(2.0, next)) * 10) / 10;
    settingsManager.update({ speedMultiplier: clamped });
  };

  useEffect(() => {
    onRadarVisibilityChange?.(!minimalHidden);
  }, [minimalHidden, onRadarVisibilityChange]);

  // Keyboard shortcut 'H' to hide/show secondary HUD elements
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'KeyH' &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        setMinimalHidden((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  if (minimalHidden) {
    return (
      <div className="absolute inset-0 z-20 pointer-events-none flex items-start justify-end p-4 sm:p-6 select-none overflow-hidden">
        <button
          onClick={() => setMinimalHidden(false)}
          className="pointer-events-auto p-2 rounded-xl bg-slate-950/25 backdrop-blur-md border border-white/15 text-slate-200 hover:text-white hover:bg-slate-950/45 transition-colors"
          title="Hiện giao diện (H)"
        >
          <EyeOff className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-6 select-none overflow-hidden">
      {/* Top Bar: Minimalist Telemetry Left + Compact Toolbar Right */}
      <div className="flex items-start justify-between gap-4 w-full">
        {/* Top-Left: Single Compact Transparent Telemetry Panel */}
        <div className="pointer-events-auto bg-slate-950/25 backdrop-blur-md border border-white/12 rounded-xl px-3.5 py-2.5 space-y-2 min-w-[200px]">
          {/* Thin Shield & Energy Bars */}
          <div className="flex items-center gap-3">
            <div className="flex-1 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span className="flex items-center gap-1 text-slate-400">
                  <Shield className="w-3 h-3 text-cyan-400" />
                  Giáp
                </span>
                <span className="tabular-nums font-medium">{Math.round(stats.shield)}%</span>
              </div>
              <div className="h-1 bg-white/10 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-150 ${
                    stats.shield > 40 ? 'bg-cyan-400' : 'bg-rose-500'
                  }`}
                  style={{ width: `${stats.shield}%` }}
                />
              </div>
            </div>

            <div className="flex-1 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span className="flex items-center gap-1 text-slate-400">
                  <Zap className="w-3 h-3 text-amber-400" />
                  Năng lượng
                </span>
                <span className="tabular-nums font-medium">{Math.round(stats.energy)}%</span>
              </div>
              <div className="h-1 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-400 rounded-full transition-all duration-100"
                  style={{ width: `${stats.energy}%` }}
                />
              </div>
            </div>
          </div>

          {/* Level & Experience Progress Bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span className="flex items-center gap-1 text-emerald-300 font-medium">
                <Sparkles className="w-3 h-3 text-emerald-400" />
                Cấp {stats.level}
              </span>
              <span className="tabular-nums text-[10px] text-slate-400">
                {stats.xp}/{stats.xpToNext} KN
                {stats.xpOrbsActive > 0 ? ` · ${stats.xpOrbsActive} hạt` : ''}
              </span>
            </div>
            <div className="h-1 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-400 rounded-full transition-all duration-150"
                style={{ width: `${Math.min(100, (stats.xp / Math.max(1, stats.xpToNext)) * 100)}%` }}
              />
            </div>
          </div>

          {/* Clean Inline Stats + Quick Speed Stepper */}
          <div className="flex items-center justify-between gap-2.5 text-[11px] text-slate-400 pt-0.5">
            <div className="flex items-center gap-2">
              <span className="tabular-nums">
                <strong className="text-white font-medium">{stats.speed}</strong> m/s
              </span>
              <span className="text-slate-600">·</span>
              <span className="tabular-nums flex items-center gap-1">
                <Cpu className="w-3 h-3 text-slate-400" />
                <strong className="text-white font-medium">{stats.coresCollected}</strong>/{stats.totalCores}
              </span>
              <span className="text-slate-600">·</span>
              <span className="tabular-nums flex items-center gap-1">
                <Radio className="w-3 h-3 text-slate-400" />
                <strong className="text-white font-medium">{stats.monolithsScanned}</strong>/{stats.totalMonoliths}
              </span>
            </div>

            <div className="flex items-center gap-0.5 bg-white/5 rounded-md px-1 py-0.5">
              <button
                onClick={() => adjustSpeed(speedMultiplier - 0.2)}
                className="p-0.5 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                title="Giảm tốc độ xe"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                onClick={() => adjustSpeed(1.0)}
                className="px-1 text-[10px] font-medium text-cyan-300 tabular-nums hover:text-white"
                title="Nhấn để đặt lại tốc độ chuẩn 1.0x"
              >
                {speedMultiplier.toFixed(1)}x
              </button>
              <button
                onClick={() => adjustSpeed(speedMultiplier + 0.2)}
                className="p-0.5 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                title="Tăng tốc độ xe"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        {/* Top-Right: Compact Score + Clean Icon Toolbar */}
        <div className="flex flex-col items-end gap-2 pointer-events-auto">
          <div className="flex items-center gap-1 bg-slate-950/25 backdrop-blur-md border border-white/12 rounded-xl p-1">
            {/* Score readout */}
            <div className="px-3 py-1 flex items-baseline gap-2 border-r border-white/12 mr-0.5">
              <span className="text-sm font-semibold text-white tabular-nums">
                {stats.score.toLocaleString()}
              </span>
              {stats.combo > 1 && (
                <span className="text-[11px] font-medium text-amber-400">
                  x{stats.combo}
                </span>
              )}
            </div>

            {/* Speed Control Popover */}
            <div ref={speedMenuRef} className="relative">
              <button
                onClick={() => {
                  setSpeedMenuOpen((prev) => !prev);
                  setMapMenuOpen(false);
                  setCameraMenuOpen(false);
                  setAutopilotMenuOpen(false);
                  setXpMenuOpen(false);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                  speedMenuOpen
                    ? 'bg-white text-slate-950 font-semibold'
                    : 'text-slate-100 hover:bg-white/10'
                }`}
                title="Tốc độ"
              >
                <Gauge className={`w-3.5 h-3.5 ${speedMenuOpen ? 'text-slate-950' : 'text-cyan-400'}`} />
                <span className="tabular-nums">{speedMultiplier.toFixed(1)}x</span>
              </button>

              {speedMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-60 rounded-xl bg-slate-950/45 backdrop-blur-xl border border-white/15 shadow-2xl p-3 z-40 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-white">Tốc độ</span>
                    <span className="tabular-nums font-semibold text-cyan-400">
                      {Math.round(36 * speedMultiplier)} m/s ({speedMultiplier.toFixed(1)}x)
                    </span>
                  </div>

                  <input
                    type="range"
                    min="0.3"
                    max="2.0"
                    step="0.1"
                    value={speedMultiplier}
                    onChange={(e) => adjustSpeed(Number(e.target.value))}
                    className="w-full accent-cyan-400 h-1.5 bg-white/10 rounded-full cursor-pointer"
                  />

                  <div className="grid grid-cols-4 gap-1">
                    {[
                      { val: 0.5, label: '0.5x' },
                      { val: 1.0, label: '1.0x' },
                      { val: 1.5, label: '1.5x' },
                      { val: 2.0, label: '2.0x' },
                    ].map((preset) => (
                      <button
                        key={preset.val}
                        onClick={() => adjustSpeed(preset.val)}
                        className={`py-1 rounded-md text-[11px] font-medium transition-colors ${
                          Math.abs(speedMultiplier - preset.val) < 0.05
                            ? 'bg-cyan-400 text-slate-950'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Map Biome Switcher */}
            <div ref={mapMenuRef} className="relative">
              <button
                onClick={() => {
                  setMapMenuOpen((prev) => !prev);
                  setSpeedMenuOpen(false);
                  setCameraMenuOpen(false);
                  setAutopilotMenuOpen(false);
                  setXpMenuOpen(false);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                  mapMenuOpen
                    ? 'bg-white text-slate-950 font-semibold'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
                title="Đổi bản đồ môi trường"
              >
                <MapIcon className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline">{getMapPreset(activeMapId).name}</span>
              </button>

              {mapMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-52 rounded-xl bg-slate-950/45 backdrop-blur-xl border border-white/15 shadow-2xl p-1.5 z-40">
                  {MAP_PRESETS.map((m) => {
                    const isCurrent = m.id === activeMapId;
                    return (
                      <button
                        key={m.id}
                        onClick={() => {
                          settingsManager.update({ mapId: m.id });
                          setMapMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors ${
                          isCurrent
                            ? 'bg-white/15 text-white'
                            : 'text-slate-200 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: m.badgeColor }}
                          />
                          <div className="text-xs font-medium leading-tight truncate">{m.name}</div>
                        </div>
                        {isCurrent && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Camera View Selector & Tuner */}
            <div ref={cameraMenuRef} className="relative">
              <button
                onClick={() => {
                  setCameraMenuOpen((prev) => !prev);
                  setMapMenuOpen(false);
                  setSpeedMenuOpen(false);
                  setAutopilotMenuOpen(false);
                  setXpMenuOpen(false);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                  cameraMenuOpen
                    ? 'bg-white text-slate-950 font-semibold'
                    : 'text-slate-100 hover:bg-white/10'
                }`}
                title="Góc nhìn"
              >
                <Camera className={`w-3.5 h-3.5 ${cameraMenuOpen ? 'text-slate-950' : 'text-emerald-400'}`} />
                <span className="hidden sm:inline">{CAMERA_LABELS[cameraMode]}</span>
              </button>

              {cameraMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-64 rounded-xl bg-slate-950/45 backdrop-blur-xl border border-white/15 shadow-2xl p-2 z-40 space-y-2">
                  <div className="flex items-center justify-between px-2 py-1 border-b border-white/12">
                    <span className="text-[11px] font-medium text-slate-200">Góc nhìn</span>
                    <button
                      onClick={onToggleCamera}
                      className="text-[10px] text-emerald-400 hover:text-emerald-300"
                    >
                      Chuyển
                    </button>
                  </div>

                  <div className="space-y-0.5">
                    {CAMERA_OPTIONS.map((opt) => {
                      const active = cameraMode === opt.mode;
                      return (
                        <button
                          key={opt.mode}
                          onClick={() => onSelectCamera?.(opt.mode)}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                            active
                              ? 'bg-emerald-500/20 border border-emerald-400/40 text-white'
                              : 'text-slate-200 hover:bg-white/10 hover:text-white border border-transparent'
                          }`}
                        >
                          <span className="text-xs font-medium">{opt.label}</span>
                          {active && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>

                  {/* Live Top-Down Adjustment */}
                  <div className="pt-2 border-t border-white/10 px-1.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-200">Chỉnh góc Từ trên xuống</span>
                      <span className="tabular-nums text-emerald-400">{topDownHeight}m</span>
                    </div>
                    <input
                      type="range"
                      min="12"
                      max="50"
                      step="1"
                      value={topDownHeight}
                      onChange={(e) => {
                        settingsManager.update({ topDownHeight: Number(e.target.value) });
                        if (cameraMode !== 'top') onSelectCamera?.('top');
                      }}
                      className="w-full accent-emerald-400 h-1.5 bg-white/10 rounded-full cursor-pointer"
                    />
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">Xoay bản đồ theo hướng xe</span>
                      <button
                        onClick={() => {
                          settingsManager.update({ topDownFollowHeading: !topDownFollowHeading });
                          if (cameraMode !== 'top') onSelectCamera?.('top');
                        }}
                        className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors ${
                          topDownFollowHeading
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-white/10 text-slate-300 hover:bg-white/15'
                        }`}
                      >
                        {topDownFollowHeading ? 'Theo xe' : 'Cố định'}
                      </button>
                    </div>
                  </div>

                  {/* Live First-Person (FPV) Adjustment */}
                  <div className="pt-2 border-t border-white/10 px-1.5 pb-1 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-200">Chỉnh Góc nhìn thứ nhất</span>
                      <span className="tabular-nums text-cyan-400">FOV {fpvFov}°</span>
                    </div>
                    <input
                      type="range"
                      min="55"
                      max="95"
                      step="1"
                      value={fpvFov}
                      onChange={(e) => {
                        settingsManager.update({ fpvFov: Number(e.target.value) });
                        if (cameraMode !== 'fpv') onSelectCamera?.('fpv');
                      }}
                      className="w-full accent-cyan-400 h-1.5 bg-white/10 rounded-full cursor-pointer"
                    />
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">Góc ngẩng / cúi</span>
                        <button
                          onClick={() => {
                            settingsManager.update({ fpvPitch: 0 });
                            if (cameraMode !== 'fpv') onSelectCamera?.('fpv');
                          }}
                          className="text-[10px] text-cyan-400 hover:text-cyan-300"
                        >
                          Giữa ({fpvPitch >= 0 ? `+${Math.round(fpvPitch * 100)}` : Math.round(fpvPitch * 100)})
                        </button>
                      </div>
                      <input
                        type="range"
                        min="-0.25"
                        max="0.20"
                        step="0.01"
                        value={fpvPitch}
                        onChange={(e) => {
                          settingsManager.update({ fpvPitch: Number(e.target.value) });
                          if (cameraMode !== 'fpv') onSelectCamera?.('fpv');
                        }}
                        className="w-full accent-cyan-400 h-1.5 bg-white/10 rounded-full cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 1-click AprilTag 4-Station Mode Toggle */}
            {onSelectAutopilotMode && (
              <button
                onClick={() =>
                  onSelectAutopilotMode(autopilotMode === 'apriltag' ? 'off' : 'apriltag')
                }
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                  autopilotMode === 'apriltag'
                    ? 'bg-cyan-400 text-slate-950 font-semibold'
                    : 'text-slate-100 hover:bg-white/10'
                }`}
                title="AprilTag 4 trạm"
              >
                <QrCode
                  className={`w-3.5 h-3.5 ${
                    autopilotMode === 'apriltag' ? 'text-slate-950' : 'text-cyan-400'
                  }`}
                />
                <span className="hidden lg:inline">AprilTag</span>
              </button>
            )}

            {/* Built-in Autopilot Menu [T] */}
            {onSelectAutopilotMode && (
              <div ref={autopilotMenuRef} className="relative">
                <button
                  onClick={() => {
                    setAutopilotMenuOpen((prev) => !prev);
                    setMapMenuOpen(false);
                    setSpeedMenuOpen(false);
                    setCameraMenuOpen(false);
                    setXpMenuOpen(false);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                    autopilotMode !== 'off'
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : autopilotMenuOpen
                      ? 'bg-white text-slate-950 font-semibold'
                      : 'text-slate-200 hover:bg-white/10'
                  }`}
                  title="Tự động lái AI (T)"
                >
                  <Navigation
                    className={`w-3.5 h-3.5 ${
                      autopilotMode !== 'off' || autopilotMenuOpen
                        ? 'text-slate-950'
                        : 'text-emerald-400'
                    }`}
                  />
                  <span className="hidden md:inline">{AUTOPILOT_SHORT_LABELS[autopilotMode]}</span>
                </button>

                {autopilotMenuOpen && (
                  <div className="absolute right-0 top-full mt-2 w-56 rounded-xl bg-slate-950/45 backdrop-blur-xl border border-white/15 shadow-2xl p-1.5 z-40 space-y-0.5">
                    {AUTOPILOT_OPTIONS.map((opt) => {
                      const active = autopilotMode === opt.mode;
                      return (
                        <button
                          key={opt.mode}
                          onClick={() => {
                            onSelectAutopilotMode(opt.mode);
                            setAutopilotMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors ${
                            active
                              ? 'bg-emerald-500/20 border border-emerald-400/40 text-white'
                              : 'text-slate-200 hover:bg-white/10 hover:text-white border border-transparent'
                          }`}
                        >
                          <span className="text-xs font-medium">{opt.label}</span>
                          {active && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* XP Orbs Spawner Menu */}
            {onSpawnXpOrbs && (
              <div ref={xpMenuRef} className="relative">
                <button
                  onClick={() => {
                    setXpMenuOpen((prev) => !prev);
                    setMapMenuOpen(false);
                    setSpeedMenuOpen(false);
                    setCameraMenuOpen(false);
                    setAutopilotMenuOpen(false);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                    autoSpamXp
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : xpMenuOpen
                      ? 'bg-white text-slate-950 font-semibold'
                      : 'text-slate-100 hover:bg-white/10'
                  }`}
                  title="Hạt kinh nghiệm"
                >
                  <Sparkles
                    className={`w-3.5 h-3.5 ${
                      autoSpamXp || xpMenuOpen ? 'text-slate-950' : 'text-emerald-400'
                    }`}
                  />
                  <span className="hidden md:inline">Hạt KN</span>
                </button>

                {xpMenuOpen && (
                  <div className="absolute right-0 top-full mt-2 w-56 rounded-xl bg-slate-950/45 backdrop-blur-xl border border-white/15 shadow-2xl p-2 z-40 space-y-1.5">
                    <div className="flex items-center justify-between px-1.5 py-1 text-[11px] font-medium text-slate-200 border-b border-white/12">
                      <span>Hạt kinh nghiệm</span>
                      <span className="text-[10px] tabular-nums text-emerald-400">
                        {stats.xpOrbsActive}
                      </span>
                    </div>

                    <button
                      onClick={() => onSpawnXpOrbs(25, 'around')}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-xs text-emerald-200 transition-colors"
                    >
                      <span>+25 quanh xe</span>
                    </button>

                    <button
                      onClick={() => onSpawnXpOrbs(60, 'arena')}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-xs text-cyan-200 transition-colors"
                    >
                      <span>+60 toàn sân</span>
                    </button>

                    <button
                      onClick={() => onSpawnXpOrbs(120, 'arena')}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-xs text-amber-200 transition-colors"
                    >
                      <span>+120 toàn sân</span>
                    </button>

                    {onToggleAutoSpamXp && (
                      <button
                        onClick={onToggleAutoSpamXp}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs transition-colors ${
                          autoSpamXp
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-semibold'
                            : 'bg-white/5 hover:bg-white/10 text-slate-200 border-white/12'
                        }`}
                      >
                        <span>Tự động thả</span>
                        <span className="text-[10px]">{autoSpamXp ? 'Bật' : 'Tắt'}</span>
                      </button>
                    )}

                    {onClearXpOrbs && stats.xpOrbsActive > 0 && (
                      <button
                        onClick={() => {
                          onClearXpOrbs();
                          setXpMenuOpen(false);
                        }}
                        className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-[11px] text-slate-200 hover:text-rose-200 transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Xóa hết</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* RPLIDAR 360° Scanning Ring Toggle */}
            <button
              onClick={() => settingsManager.update({ lidarScanRing: !lidarScanRing })}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                lidarScanRing
                  ? 'bg-cyan-400/20 border border-cyan-400/45 text-cyan-200 font-medium'
                  : 'text-slate-100 hover:bg-white/10 border border-transparent'
              }`}
              title="Vòng dò RPLIDAR 360°"
            >
              <Radar className={`w-3.5 h-3.5 ${lidarScanRing ? 'text-cyan-300' : 'text-slate-300'}`} />
              <span className="hidden xl:inline">LIDAR</span>
            </button>

            {/* 5-Stage Mission Tracker Toggle */}
            <button
              onClick={() => setMissionPanelOpen((prev) => !prev)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                missionPanelOpen
                  ? 'bg-white/20 text-white font-medium'
                  : 'text-slate-100 hover:bg-white/10'
              }`}
              title="Bài học 5 khu"
            >
              <Flag
                className={`w-3.5 h-3.5 ${
                  missionProgress.completed ? 'text-emerald-400' : 'text-amber-400'
                }`}
              />
              <span className="hidden lg:inline">Bài học</span>
            </button>

            {/* Exploded View Button */}
            {onToggleExploded && (
              <button
                onClick={onToggleExploded}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                  isExploded
                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                    : 'text-slate-100 hover:bg-white/10'
                }`}
                title="Tách bộ phận"
              >
                <Layers className={`w-3.5 h-3.5 ${isExploded ? 'text-slate-950' : 'text-cyan-400'}`} />
                <span className="hidden md:inline">Tách</span>
              </button>
            )}

            {/* Autonomous Code Editor Button */}
            {onToggleCode && (
              <button
                onClick={onToggleCode}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                  isCodeOpen || isScriptRunning
                    ? 'bg-cyan-400 text-slate-950 font-semibold'
                    : 'text-slate-100 hover:bg-white/10'
                }`}
                title="Code tự lái"
              >
                <Code2 className={`w-3.5 h-3.5 ${isCodeOpen || isScriptRunning ? 'text-slate-950' : 'text-cyan-400'}`} />
                <span className="hidden md:inline">Code</span>
              </button>
            )}

            {/* Real Robot Photos */}
            <button
              onClick={onOpenSpecs}
              className="p-1.5 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 transition-colors"
              title="Phần cứng"
            >
              <Image className="w-4 h-4" />
            </button>

            {/* Search / Terminal */}
            <button
              onClick={onOpenTerminal}
              className="p-1.5 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 transition-colors"
              title="Tra cứu"
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Settings */}
            {onOpenSettings && (
              <button
                onClick={onOpenSettings}
                className="p-1.5 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 transition-colors"
                title="Cài đặt"
              >
                <Sliders className="w-4 h-4" />
              </button>
            )}

            {/* Mute */}
            <button
              onClick={onToggleMute}
              className="p-1.5 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 transition-colors"
              title={isMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>

            {/* Hide/Show Entire HUD */}
            <button
              onClick={() => setMinimalHidden(true)}
              className="p-1.5 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 transition-colors"
              title="Ẩn giao diện (H)"
            >
              <Eye className="w-4 h-4" />
            </button>
          </div>

          {autopilotMode !== 'off' && (
            <div className="flex items-center gap-2 px-3 py-1 rounded-lg bg-slate-950/35 backdrop-blur-md border border-emerald-400/30 text-[11px] text-emerald-200">
              <span>{AUTOPILOT_SHORT_LABELS[autopilotMode]}</span>
              {autopilotSpeedPhase && (
                <>
                  <span className="text-slate-400">·</span>
                  <span className="text-cyan-300 font-medium">{autopilotSpeedPhase}</span>
                </>
              )}
              <span className="text-slate-400">·</span>
              <button
                onClick={() => onSelectAutopilotMode?.('off')}
                className="text-white hover:underline"
              >
                Dừng
              </button>
            </div>
          )}
          {autopilotNotice && autopilotMode !== 'off' && (
            <div className="px-3 py-1 rounded-lg bg-slate-950/40 backdrop-blur-md border border-amber-400/40 text-[11px] text-amber-200">
              {autopilotNotice}
            </div>
          )}

          {/* Compact Transparent 4-Station AprilTag Control & Recognition Pill */}
          {aprilTagTelemetry &&
            (autopilotMode === 'apriltag' ||
              aprilTagTelemetry.draggingTagId !== null ||
              aprilTagTelemetry.detectedTagId !== null) && (
              <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-950/35 backdrop-blur-md border border-white/15 text-[11px]">
                <div className="flex items-center gap-1">
                  {aprilTagTelemetry.stations.map((st) => {
                    const isTarget =
                      autopilotMode === 'apriltag' && aprilTagTelemetry.targetTagId === st.id;
                    const isDetected = aprilTagTelemetry.detectedTagId === st.id;
                    return (
                      <button
                        key={st.id}
                        onClick={() => onSelectAprilTagTarget?.(st.id)}
                        className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md border font-mono text-[10px] transition-colors ${
                          isTarget
                            ? 'bg-cyan-400/25 border-cyan-400/60 text-white font-semibold'
                            : isDetected
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                            : st.visited
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                            : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10 hover:text-white'
                        }`}
                        title={`Đi tới ${st.label}`}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: st.accentHex }}
                        />
                        <span>#{st.id}</span>
                        {st.visited && <Check className="w-2.5 h-2.5 text-emerald-400" />}
                      </button>
                    );
                  })}
                </div>

                <span className="text-slate-200 tabular-nums whitespace-nowrap">
                  {aprilTagTelemetry.draggingTagId !== null
                    ? `Đang kéo #${aprilTagTelemetry.draggingTagId}`
                    : aprilTagTelemetry.phase === 'rerouting'
                    ? 'Tự tìm đường mới'
                    : aprilTagTelemetry.phase === 'scanning'
                    ? `Đang quét #${aprilTagTelemetry.targetTagId}`
                    : aprilTagTelemetry.detectedTagId !== null
                    ? `Thấy #${aprilTagTelemetry.detectedTagId}${
                        aprilTagTelemetry.detectedDistance !== null
                          ? ` · ${aprilTagTelemetry.detectedDistance.toFixed(1)}m`
                          : ''
                      }`
                    : `Tìm #${aprilTagTelemetry.targetTagId}`}
                </span>

                {onRunAprilTagPython && (
                  <button
                    onClick={onRunAprilTagPython}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/85 hover:bg-emerald-400 text-slate-950 font-semibold text-[10px] transition-colors"
                    title="Chạy trực tiếp apriltag_jetbot.py"
                  >
                    <Play className="w-2.5 h-2.5 fill-current" />
                    <span>.py</span>
                  </button>
                )}

                {onResetAprilTagStations && (
                  <button
                    onClick={onResetAprilTagStations}
                    className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                    title="Đặt lại 4 trạm AprilTag"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

          {/* 5-Stage Autonomous Mission Course Card */}
          {missionPanelOpen && (
            <div className="w-[252px] rounded-xl bg-slate-950/40 backdrop-blur-xl border border-white/15 shadow-2xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                <div className="flex items-center gap-1.5">
                  <Flag
                    className={`w-3.5 h-3.5 ${
                      missionProgress.completed ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  />
                  <span className="text-xs font-semibold text-white">Nhiệm vụ 5 khu vực</span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-300">
                  {missionProgress.completed
                    ? `Xong · ${missionProgress.elapsedSec.toFixed(1)}s`
                    : `${missionProgress.elapsedSec.toFixed(1)}s`}
                </span>
              </div>

              <div className="space-y-1">
                {MISSION_STAGES.map((stage, idx) => {
                  const isDone = missionProgress.completed || idx < missionProgress.activeStageIndex;
                  const isCurrent =
                    !missionProgress.completed && idx === missionProgress.activeStageIndex;
                  return (
                    <div
                      key={stage.id}
                      className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border text-left transition-colors ${
                        isCurrent
                          ? 'bg-white/10 border-white/25'
                          : isDone
                          ? 'bg-emerald-500/10 border-emerald-500/25'
                          : 'bg-white/[0.02] border-transparent opacity-70'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: stage.badgeColor }}
                        />
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-white leading-tight">
                            {stage.zoneLabel}
                          </div>
                          <div className="text-[10px] text-slate-300 truncate">
                            {stage.taskLabel}
                          </div>
                        </div>
                      </div>
                      {isDone ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : isCurrent ? (
                        <span className="text-[10px] font-medium text-cyan-300 shrink-0">
                          Đang chạy
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 pt-0.5">
                {autopilotMode === 'mission' ? (
                  <button
                    onClick={() => onSelectAutopilotMode?.('off')}
                    className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-200 hover:bg-rose-500/30 text-xs font-medium transition-colors"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Dừng tự chạy</span>
                  </button>
                ) : (
                  <button
                    onClick={() => onStartMission?.()}
                    className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition-colors"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>{missionProgress.completed ? 'Chạy lại tuyến' : 'Chạy nhiệm vụ'}</span>
                  </button>
                )}

                {onResetMission && (
                  <button
                    onClick={onResetMission}
                    className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                    title="Đặt lại JetBot về điểm START"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Center Proximity Prompt */}
      {nearSector && (
        <div className="self-center my-auto pointer-events-auto flex flex-col items-center animate-fade-in">
          <div className="px-5 py-3.5 rounded-2xl bg-slate-950/40 backdrop-blur-xl border border-white/15 text-center shadow-2xl flex flex-col items-center gap-2 max-w-sm">
            <div className="text-base font-display font-bold text-white">{nearSector.title}</div>
            <button
              onClick={onTriggerScan}
              className="flex items-center gap-2 px-4 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs transition-all active:scale-95"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Quét dữ liệu</span>
            </button>
          </div>
        </div>
      )}

      {/* Bottom Row: Minimal Transparent Radar Corner */}
      <div className="flex items-end justify-between w-full">
        <div className="pointer-events-auto flex items-center gap-3 bg-slate-950/25 backdrop-blur-md border border-white/12 rounded-xl p-2 pr-3.5">
          <div className="relative w-12 h-12 bg-slate-950/35 border border-white/12 rounded-full flex items-center justify-center overflow-hidden">
            <div className="absolute inset-2 border border-white/10 rounded-full" />
            <div className="w-1.5 h-1.5 bg-cyan-400 rounded-full" />
            {sectors.map((s) => {
              const relX = (s.worldPos[0] - stats.position.x) / 100;
              const relZ = (s.worldPos[2] - stats.position.z) / 100;
              const clampX = Math.max(-0.85, Math.min(0.85, relX));
              const clampZ = Math.max(-0.85, Math.min(0.85, relZ));
              return (
                <div
                  key={s.id}
                  className="absolute w-1.5 h-1.5 rounded-full"
                  style={{
                    backgroundColor: s.hexColor,
                    transform: `translate(${clampX * 20}px, ${clampZ * 20}px)`,
                  }}
                  title={s.title}
                />
              );
            })}
          </div>
          <div className="text-[11px] text-slate-300 space-y-0.5 tabular-nums">
            <div className="text-white font-medium">{stats.heading}°</div>
            <div>
              {stats.position.x}, {stats.position.z}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
