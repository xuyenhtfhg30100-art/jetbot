import React, { useEffect, useRef, useState } from 'react';
import { Video, RefreshCw, Minimize2, Maximize2 } from 'lucide-react';
import { GameEngine } from '../three/GameEngine';

interface MiniCameraOverlayProps {
  engine: GameEngine | null;
  visible: boolean;
  hasBottomRadar: boolean;
  isCodeOpen: boolean;
}

export const MiniCameraOverlay: React.FC<MiniCameraOverlayProps> = ({
  engine,
  visible,
  hasBottomRadar,
  isCodeOpen,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<'csi' | 'top'>('csi');
  const [isCollapsed, setIsCollapsed] = useState(false);

  useEffect(() => {
    if (!engine) return;
    if (visible && !isCollapsed && viewportRef.current) {
      engine.setMiniCamElement(viewportRef.current);
      engine.setMiniCamMode(mode);
    } else {
      engine.setMiniCamElement(null);
    }
    return () => {
      engine.setMiniCamElement(null);
    };
  }, [engine, visible, isCollapsed, mode, hasBottomRadar, isCodeOpen]);

  if (!visible) return null;

  // Position in bottom-left corner; shift neatly when Radar or Code drawer is present
  const positionClass = isCodeOpen
    ? 'hidden sm:flex left-[424px] bottom-6'
    : hasBottomRadar
    ? 'flex left-4 sm:left-6 bottom-[92px] sm:bottom-[104px]'
    : 'flex left-4 sm:left-6 bottom-4 sm:bottom-6';

  if (isCollapsed) {
    return (
      <button
        onClick={() => setIsCollapsed(false)}
        className={`fixed z-20 pointer-events-auto items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/85 border border-white/15 text-xs text-slate-200 hover:text-white hover:border-cyan-400/40 shadow-lg transition-colors ${positionClass}`}
        title="Mở camera nhỏ góc trái"
      >
        <Video className="w-3.5 h-3.5 text-cyan-400" />
        <span>Cam {mode === 'csi' ? 'CSI' : 'Trên'}</span>
        <Maximize2 className="w-3 h-3 text-slate-400" />
      </button>
    );
  }

  return (
    <div
      className={`fixed z-20 pointer-events-auto flex-col rounded-xl overflow-hidden border border-white/15 shadow-2xl w-[188px] sm:w-[224px] select-none ${positionClass}`}
    >
      {/* Compact Header Bar */}
      <div className="flex items-center justify-between px-2.5 py-1.5 bg-slate-950/90 border-b border-white/10">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />
          <span className="text-[11px] font-medium text-slate-200 truncate">
            {mode === 'csi' ? 'Camera CSI' : 'Góc từ trên'}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={() => setMode((prev) => (prev === 'csi' ? 'top' : 'csi'))}
            className="p-1 rounded text-slate-400 hover:text-cyan-300 hover:bg-white/10 transition-colors"
            title="Đổi góc camera nhỏ (CSI / Từ trên)"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
          <button
            onClick={() => setIsCollapsed(true)}
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            title="Thu gọn camera nhỏ"
          >
            <Minimize2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Transparent WebGL Scissor Viewport Window */}
      <div
        ref={viewportRef}
        className="relative w-full h-[108px] sm:h-[128px] bg-transparent pointer-events-none"
      >
        {/* Subtle Corner Reticle Marks */}
        <div className="absolute top-1.5 left-1.5 w-2.5 h-2.5 border-t border-l border-cyan-400/60" />
        <div className="absolute top-1.5 right-1.5 w-2.5 h-2.5 border-t border-r border-cyan-400/60" />
        <div className="absolute bottom-1.5 left-1.5 w-2.5 h-2.5 border-b border-l border-cyan-400/60" />
        <div className="absolute bottom-1.5 right-1.5 w-2.5 h-2.5 border-b border-r border-cyan-400/60" />
      </div>
    </div>
  );
};
