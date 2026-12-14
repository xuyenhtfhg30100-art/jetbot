import React, { useEffect, useState } from 'react';
import {
  Volume2,
  VolumeX,
  Play,
  Layers,
  Sliders,
  Image,
  Code2,
  Navigation,
  Eye,
  EyeOff,
  QrCode,
} from 'lucide-react';
import { MAP_PRESETS, MapId } from '../data/maps';
import { settingsManager } from '../utils/settings';

interface TitleScreenProps {
  onStart: () => void;
  onOpenSpecs: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  onToggleExploded?: () => void;
  onOpenSettings?: () => void;
  onOpenCode?: () => void;
  onStartAutopilot?: () => void;
  onStartAprilTag?: () => void;
  onUiVisibilityChange?: (visible: boolean) => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  onStart,
  onOpenSpecs,
  isMuted,
  onToggleMute,
  onToggleExploded,
  onOpenSettings,
  onOpenCode,
  onStartAutopilot,
  onStartAprilTag,
  onUiVisibilityChange,
}) => {
  const [activeMap, setActiveMap] = useState<MapId>(settingsManager.get().mapId);
  const [isUiHidden, setIsUiHidden] = useState(false);

  useEffect(() => {
    return settingsManager.subscribe((s) => setActiveMap(s.mapId));
  }, []);

  useEffect(() => {
    onUiVisibilityChange?.(!isUiHidden);
  }, [isUiHidden, onUiVisibilityChange]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'KeyH' &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        setIsUiHidden((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (isUiHidden) {
    return (
      <div className="absolute inset-0 z-30 pointer-events-none flex items-start justify-end p-5 select-none">
        <button
          onClick={() => setIsUiHidden(false)}
          className="pointer-events-auto p-2 rounded-xl bg-slate-950/25 backdrop-blur-md border border-white/15 text-slate-200 hover:text-white hover:bg-slate-950/45 transition-colors"
          title="Hiện giao diện (H)"
        >
          <EyeOff className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-30 pointer-events-none flex flex-col justify-between p-5 sm:p-8 select-none">
      {/* Minimal Transparent Top Bar */}
      <div className="relative flex items-center justify-between w-full pointer-events-auto">
        <div className="px-3 py-1.5 rounded-xl bg-slate-950/25 backdrop-blur-md border border-white/12 flex items-center gap-2">
          <span className="font-display text-sm font-semibold tracking-wide text-white/95">
            JetBot 3D
          </span>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950/25 backdrop-blur-md border border-white/12">
          <button
            onClick={onOpenSpecs}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:text-white hover:bg-white/10 transition-colors"
            title="Ảnh thực tế"
          >
            <Image className="w-4 h-4 text-slate-300" />
            <span className="hidden sm:inline">Phần cứng</span>
          </button>

          {onOpenSettings && (
            <button
              onClick={onOpenSettings}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:text-white hover:bg-white/10 transition-colors"
              title="Cài đặt"
            >
              <Sliders className="w-4 h-4 text-slate-300" />
              <span className="hidden sm:inline">Cài đặt</span>
            </button>
          )}

          <button
            onClick={onToggleMute}
            className="p-1.5 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 transition-colors"
            title={isMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
          >
            {isMuted ? (
              <VolumeX className="w-4 h-4 text-rose-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-slate-200" />
            )}
          </button>

          <button
            onClick={() => setIsUiHidden(true)}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            title="Ẩn giao diện (H)"
          >
            <Eye className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Minimalist Bottom Controls */}
      <div className="relative max-w-2xl mx-auto text-center flex flex-col items-center mt-auto mb-2">
        <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white drop-shadow">
          Nexus JetBot
        </h1>

        <div className="mt-4 inline-flex flex-wrap items-center justify-center gap-1 p-1 rounded-xl bg-slate-950/25 backdrop-blur-md border border-white/12 pointer-events-auto">
          {MAP_PRESETS.map((m) => {
            const selected = activeMap === m.id;
            return (
              <button
                key={m.id}
                onClick={() => settingsManager.update({ mapId: m.id })}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  selected
                    ? 'bg-white/90 text-slate-950'
                    : 'text-slate-200 hover:text-white hover:bg-white/10'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: m.badgeColor }}
                />
                <span>{m.name}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5 pointer-events-auto">
          <button
            onClick={onStart}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-500/90 hover:bg-emerald-400 backdrop-blur-md text-slate-950 font-semibold text-sm transition-all active:scale-[0.98]"
          >
            <Play className="w-4 h-4 fill-slate-950" />
            <span>Bắt đầu</span>
          </button>

          {onToggleExploded && (
            <button
              onClick={onToggleExploded}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950/25 hover:bg-slate-950/45 backdrop-blur-md border border-white/15 text-white font-medium text-sm transition-all active:scale-[0.98]"
            >
              <Layers className="w-4 h-4 text-emerald-400" />
              <span>Tách bộ phận</span>
            </button>
          )}

          {onStartAprilTag && (
            <button
              onClick={onStartAprilTag}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950/25 hover:bg-slate-950/45 backdrop-blur-md border border-white/15 text-white font-medium text-sm transition-all active:scale-[0.98]"
            >
              <QrCode className="w-4 h-4 text-cyan-400" />
              <span>AprilTag 4 trạm</span>
            </button>
          )}

          {onStartAutopilot && (
            <button
              onClick={onStartAutopilot}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950/25 hover:bg-slate-950/45 backdrop-blur-md border border-white/15 text-white font-medium text-sm transition-all active:scale-[0.98]"
            >
              <Navigation className="w-4 h-4 text-emerald-400" />
              <span>Tự động lái</span>
            </button>
          )}

          {onOpenCode && (
            <button
              onClick={onOpenCode}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950/25 hover:bg-slate-950/45 backdrop-blur-md border border-white/15 text-white font-medium text-sm transition-all active:scale-[0.98]"
            >
              <Code2 className="w-4 h-4 text-cyan-400" />
              <span>Code tự lái</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
