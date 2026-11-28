import React, { useRef, useState } from 'react';
import {
  Camera,
  Check,
  Crop,
  Maximize2,
  Monitor,
  Move,
  RotateCcw,
} from 'lucide-react';
import type { CaptureMode, CropRegion, WebcamConfig } from '../types/studio';

interface StudioStageProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  canvasWidth: number;
  canvasHeight: number;
  hasScreenStream: boolean;
  captureMode: CaptureMode;
  isEditingCrop: boolean;
  setIsEditingCrop: (editing: boolean) => void;
  cropRegion: CropRegion;
  onChangeCrop: (next: CropRegion) => void;
  webcam: WebcamConfig;
  onChangeWebcam: (updater: (prev: WebcamConfig) => WebcamConfig) => void;
  onSelectScreenSource: (mode?: CaptureMode) => void;
  onToggleWebcam: () => void;
  countdownValue: number | null;
  isRecordingOrPaused: boolean;
  errorMessage: string | null;
  onDismissError?: () => void;
  isInIframe?: boolean;
}

type DragType =
  | { kind: 'webcam-move'; startX: number; startY: number; origX: number; origY: number }
  | {
      kind: 'webcam-resize';
      corner: 'nw' | 'ne' | 'sw' | 'se';
      startX: number;
      startY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
    }
  | {
      kind: 'crop-move';
      startX: number;
      startY: number;
      orig: CropRegion;
    }
  | {
      kind: 'crop-resize';
      handle: 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';
      startX: number;
      startY: number;
      orig: CropRegion;
    };

export function StudioStage({
  canvasRef,
  canvasWidth,
  canvasHeight,
  hasScreenStream,
  captureMode,
  isEditingCrop,
  setIsEditingCrop,
  cropRegion,
  onChangeCrop,
  webcam,
  onChangeWebcam,
  onSelectScreenSource,
  onToggleWebcam,
  countdownValue,
  isRecordingOrPaused,
  errorMessage,
  onDismissError,
  isInIframe = false,
}: StudioStageProps) {
  const stageBoxRef = useRef<HTMLDivElement>(null);
  const [dragState, setDragState] = useState<DragType | null>(null);
  const [hoveredWebcam, setHoveredWebcam] = useState(false);

  const handlePointerDownWebcamMove = (e: React.PointerEvent) => {
    if (isEditingCrop) return;
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragState({
      kind: 'webcam-move',
      startX: e.clientX,
      startY: e.clientY,
      origX: webcam.x,
      origY: webcam.y,
    });
  };

  const handlePointerDownWebcamResize = (
    corner: 'nw' | 'ne' | 'sw' | 'se',
    e: React.PointerEvent,
  ) => {
    if (isEditingCrop) return;
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragState({
      kind: 'webcam-resize',
      corner,
      startX: e.clientX,
      startY: e.clientY,
      origX: webcam.x,
      origY: webcam.y,
      origW: webcam.width,
      origH: webcam.height,
    });
  };

  const handlePointerDownCropMove = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragState({
      kind: 'crop-move',
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...cropRegion },
    });
  };

  const handlePointerDownCropResize = (
    handle: 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w',
    e: React.PointerEvent,
  ) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragState({
      kind: 'crop-resize',
      handle,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...cropRegion },
    });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragState || !stageBoxRef.current) return;
    const rect = stageBoxRef.current.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const dx = (e.clientX - dragState.startX) / rect.width;
    const dy = (e.clientY - dragState.startY) / rect.height;

    if (dragState.kind === 'webcam-move') {
      const halfW = webcam.width / 2;
      const halfH = webcam.height / 2;
      let nextX = Math.max(halfW, Math.min(1 - halfW, dragState.origX + dx));
      let nextY = Math.max(halfH, Math.min(1 - halfH, dragState.origY + dy));

      // Gentle magnetic center snap
      if (Math.abs(nextX - 0.5) < 0.015) nextX = 0.5;
      if (Math.abs(nextY - 0.5) < 0.015) nextY = 0.5;

      onChangeWebcam((prev) => ({
        ...prev,
        x: nextX,
        y: nextY,
      }));
      return;
    }

    if (dragState.kind === 'webcam-resize') {
      const signX = dragState.corner.includes('e') ? 1 : -1;
      const signY = dragState.corner.includes('s') ? 1 : -1;

      const deltaW = dx * signX * 2;
      const deltaH = dy * signY * 2;

      let nextW = Math.max(0.08, Math.min(0.75, dragState.origW + deltaW));
      let nextH = Math.max(0.08, Math.min(0.75, dragState.origH + deltaH));

      if (webcam.lockAspect) {
        const aspectRatio = rect.width / rect.height;
        const origPixelRatio = (dragState.origW * rect.width) / Math.max(1, dragState.origH * rect.height);
        const dominantDelta = Math.abs(dx) >= Math.abs(dy) ? deltaW : deltaH;
        nextW = Math.max(0.08, Math.min(0.75, dragState.origW + dominantDelta));
        nextH = Math.max(0.08, Math.min(0.85, (nextW * aspectRatio) / origPixelRatio));
      }

      onChangeWebcam((prev) => ({
        ...prev,
        width: nextW,
        height: nextH,
        x: Math.max(nextW / 2, Math.min(1 - nextW / 2, prev.x)),
        y: Math.max(nextH / 2, Math.min(1 - nextH / 2, prev.y)),
      }));
      return;
    }

    if (dragState.kind === 'crop-move') {
      const nextX = Math.max(0, Math.min(1 - dragState.orig.width, dragState.orig.x + dx));
      const nextY = Math.max(0, Math.min(1 - dragState.orig.height, dragState.orig.y + dy));
      onChangeCrop({
        ...dragState.orig,
        x: nextX,
        y: nextY,
      });
      return;
    }

    if (dragState.kind === 'crop-resize') {
      const minSize = 0.1;
      let left = dragState.orig.x;
      let top = dragState.orig.y;
      let right = dragState.orig.x + dragState.orig.width;
      let bottom = dragState.orig.y + dragState.orig.height;

      if (dragState.handle.includes('w')) {
        left = Math.max(0, Math.min(right - minSize, left + dx));
      }
      if (dragState.handle.includes('e')) {
        right = Math.min(1, Math.max(left + minSize, right + dx));
      }
      if (dragState.handle.includes('n')) {
        top = Math.max(0, Math.min(bottom - minSize, top + dy));
      }
      if (dragState.handle.includes('s')) {
        bottom = Math.min(1, Math.max(top + minSize, bottom + dy));
      }

      onChangeCrop({
        x: left,
        y: top,
        width: right - left,
        height: bottom - top,
      });
    }
  };

  const handlePointerUp = () => {
    setDragState(null);
  };

  const webcamLeftPct = (webcam.x - webcam.width / 2) * 100;
  const webcamTopPct = (webcam.y - webcam.height / 2) * 100;
  const webcamWidthPct = webcam.width * 100;
  const webcamHeightPct = webcam.height * 100;

  return (
    <div className="relative flex-1 flex flex-col items-center justify-center bg-[#08090C] p-4 lg:p-6 overflow-hidden min-h-[380px]">
      {/* Crop editing top banner */}
      {isEditingCrop && hasScreenStream && (
        <div className="mb-3 w-full max-w-4xl flex items-center justify-between gap-4 px-4 py-2.5 bg-[#141821] border border-blue-500/40 rounded-lg text-xs">
          <div className="flex items-center gap-2.5 text-slate-200">
            <Crop className="w-4 h-4 text-blue-400 shrink-0" />
            <span>
              Arrastra y redimensiona el recuadro azul para definir el área exacta de grabación.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onChangeCrop({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 })}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 rounded-md transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restablecer
            </button>
            <button
              type="button"
              onClick={() => setIsEditingCrop(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              Aplicar recorte
            </button>
          </div>
        </div>
      )}

      {/* Error alert if permissions or capture fails */}
      {errorMessage && (
        <div className="mb-3 w-full max-w-4xl px-4 py-2.5 bg-red-950/60 border border-red-500/40 rounded-lg text-xs text-red-200 flex flex-wrap items-center justify-between gap-3">
          <span className="flex-1 min-w-[220px] leading-relaxed">{errorMessage}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleWebcam}
              className="px-2.5 py-1 bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 rounded text-[11px] font-medium text-red-100 cursor-pointer whitespace-nowrap"
            >
              Reintentar cámara
            </button>
            {isInIframe && (
              <a
                href={typeof window !== 'undefined' ? window.location.href : '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 bg-white/10 hover:bg-white/18 border border-white/20 rounded text-[11px] font-medium text-white whitespace-nowrap"
              >
                Abrir en pestaña nueva
              </a>
            )}
            {onDismissError && (
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Cerrar aviso"
                className="px-2 py-1 text-red-200/70 hover:text-white cursor-pointer"
              >
                ×
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main aspect-locked monitor frame */}
      <div className="relative w-full h-full flex items-center justify-center min-h-0">
        <div
          ref={stageBoxRef}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            aspectRatio: `${canvasWidth} / ${canvasHeight}`,
          }}
          className="relative max-w-full max-h-full w-auto h-auto bg-[#0F1218] border border-white/10 rounded-lg shadow-2xl overflow-hidden select-none"
        >
          {/* Live compositing Canvas */}
          <canvas
            ref={canvasRef}
            width={canvasWidth}
            height={canvasHeight}
            className="block w-full h-full object-contain"
          />

          {/* Empty state overlay when no screen stream is selected */}
          {!hasScreenStream && !webcam.enabled && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center pointer-events-none">
              <div className="max-w-md pointer-events-auto bg-[#12151C]/92 backdrop-blur-md border border-white/10 rounded-xl p-6 shadow-xl">
                <div className="w-11 h-11 mx-auto mb-3.5 rounded-lg bg-blue-500/15 border border-blue-500/25 flex items-center justify-center text-blue-400">
                  <Monitor className="w-5 h-5" />
                </div>
                <h2 className="text-base font-semibold text-slate-100 mb-1.5">
                  Prepara tu escena de grabación
                </h2>
                <p className="text-xs text-slate-400 leading-relaxed mb-5">
                  Elige una pantalla completa, una ventana de aplicación o un área personalizada. Si activas tu cámara, ya puedes arrastrarla y darle forma aquí mismo.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectScreenSource(captureMode)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    Seleccionar pantalla o ventana
                  </button>
                  <button
                    type="button"
                    onClick={onToggleWebcam}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-200 bg-white/6 hover:bg-white/12 border border-white/10 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Activar cámara
                  </button>
                </div>
              </div>
            </div>
          )}

          {!hasScreenStream && webcam.enabled && (
            <div className="absolute top-3 left-3 z-10 flex items-center gap-3 px-3.5 py-2 bg-[#12151C]/90 backdrop-blur-md border border-white/12 rounded-lg text-xs text-slate-300 shadow-lg">
              <span>Cámara activa · Arrástrala por el lienzo</span>
              <button
                type="button"
                onClick={() => onSelectScreenSource(captureMode)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <Monitor className="w-3 h-3" />
                Elegir pantalla
              </button>
            </div>
          )}

          {/* Snap guide crosshairs while dragging webcam */}
          {dragState?.kind === 'webcam-move' && (
            <div className="absolute inset-0 pointer-events-none">
              {Math.abs(webcam.x - 0.5) < 0.01 && (
                <div className="absolute top-0 bottom-0 left-1/2 w-px bg-blue-400/60" />
              )}
              {Math.abs(webcam.y - 0.5) < 0.01 && (
                <div className="absolute left-0 right-0 top-1/2 h-px bg-blue-400/60" />
              )}
            </div>
          )}

          {/* Draggable & Resizable Webcam Bounding Box */}
          {webcam.enabled && !isEditingCrop && (
            <div
              onPointerEnter={() => setHoveredWebcam(true)}
              onPointerLeave={() => setHoveredWebcam(false)}
              onPointerDown={handlePointerDownWebcamMove}
              style={{
                left: `${webcamLeftPct}%`,
                top: `${webcamTopPct}%`,
                width: `${webcamWidthPct}%`,
                height: `${webcamHeightPct}%`,
              }}
              className={`absolute cursor-move transition-colors ${
                dragState?.kind === 'webcam-move' ||
                dragState?.kind === 'webcam-resize' ||
                hoveredWebcam
                  ? 'ring-2 ring-blue-500/85 bg-blue-500/5'
                  : 'ring-1 ring-transparent'
              }`}
            >
              {/* Drag indicator pill on hover */}
              {(hoveredWebcam ||
                dragState?.kind === 'webcam-move' ||
                dragState?.kind === 'webcam-resize') && (
                <>
                  <div className="absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 bg-[#0F172A]/90 border border-blue-500/40 rounded text-[10px] font-mono-tabular text-blue-200 whitespace-nowrap flex items-center gap-1 pointer-events-none">
                    <Move className="w-2.5 h-2.5" />
                    <span>
                      {Math.round(webcam.width * canvasWidth)}×
                      {Math.round(webcam.height * canvasHeight)}
                    </span>
                  </div>

                  {/* 4 corner resize handles */}
                  {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => {
                    const posClass =
                      corner === 'nw'
                        ? '-top-1.5 -left-1.5 cursor-nwse-resize'
                        : corner === 'ne'
                          ? '-top-1.5 -right-1.5 cursor-nesw-resize'
                          : corner === 'sw'
                            ? '-bottom-1.5 -left-1.5 cursor-nesw-resize'
                            : '-bottom-1.5 -right-1.5 cursor-nwse-resize';

                    return (
                      <div
                        key={corner}
                        onPointerDown={(e) => handlePointerDownWebcamResize(corner, e)}
                        className={`absolute w-3 h-3 rounded-sm bg-white border-2 border-blue-500 shadow ${posClass}`}
                      />
                    );
                  })}
                </>
              )}
            </div>
          )}

          {/* Interactive Crop Region Editor Overlay */}
          {isEditingCrop && hasScreenStream && (
            <div className="absolute inset-0">
              {/* Dimmed outside regions using 4 blocks around crop box */}
              <div
                className="absolute left-0 right-0 top-0 bg-black/60 pointer-events-none"
                style={{ height: `${cropRegion.y * 100}%` }}
              />
              <div
                className="absolute left-0 right-0 bottom-0 bg-black/60 pointer-events-none"
                style={{ top: `${(cropRegion.y + cropRegion.height) * 100}%` }}
              />
              <div
                className="absolute left-0 bg-black/60 pointer-events-none"
                style={{
                  top: `${cropRegion.y * 100}%`,
                  height: `${cropRegion.height * 100}%`,
                  width: `${cropRegion.x * 100}%`,
                }}
              />
              <div
                className="absolute right-0 bg-black/60 pointer-events-none"
                style={{
                  top: `${cropRegion.y * 100}%`,
                  height: `${cropRegion.height * 100}%`,
                  left: `${(cropRegion.x + cropRegion.width) * 100}%`,
                }}
              />

              {/* Active crop rectangle */}
              <div
                onPointerDown={handlePointerDownCropMove}
                style={{
                  left: `${cropRegion.x * 100}%`,
                  top: `${cropRegion.y * 100}%`,
                  width: `${cropRegion.width * 100}%`,
                  height: `${cropRegion.height * 100}%`,
                }}
                className="absolute border-2 border-blue-400 cursor-move"
              >
                {/* Rule-of-thirds subtle grid */}
                <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none">
                  <div className="border-r border-b border-white/15" />
                  <div className="border-r border-b border-white/15" />
                  <div className="border-b border-white/15" />
                  <div className="border-r border-b border-white/15" />
                  <div className="border-r border-b border-white/15" />
                  <div className="border-b border-white/15" />
                  <div className="border-r border-white/15" />
                  <div className="border-r border-white/15" />
                  <div />
                </div>

                {/* Crop percentage badge */}
                <div className="absolute top-2 left-2 px-2 py-0.5 bg-black/80 rounded text-[11px] font-mono-tabular text-blue-200 pointer-events-none">
                  {Math.round(cropRegion.width * 100)}% × {Math.round(cropRegion.height * 100)}%
                </div>

                {/* 8 resize handles */}
                {(
                  [
                    { h: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                    { h: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                    { h: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                    { h: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                    { h: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                    { h: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                    { h: 'w', cls: 'top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize' },
                    { h: 'e', cls: 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize' },
                  ] as const
                ).map(({ h, cls }) => (
                  <div
                    key={h}
                    onPointerDown={(e) => handlePointerDownCropResize(h, e)}
                    className={`absolute w-3 h-3 rounded-sm bg-blue-400 border border-white shadow ${cls}`}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Quick floating button to edit crop when in custom mode */}
          {captureMode === 'custom' && hasScreenStream && !isEditingCrop && !isRecordingOrPaused && (
            <button
              type="button"
              onClick={() => setIsEditingCrop(true)}
              className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0F1218]/90 hover:bg-[#191F2A] border border-white/15 rounded-md text-xs font-medium text-slate-200 shadow-lg transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5 text-blue-400" />
              Ajustar área de recorte
            </button>
          )}

          {/* 3-2-1 Countdown Overlay */}
          {countdownValue !== null && (
            <div className="absolute inset-0 bg-black/65 backdrop-blur-xs flex flex-col items-center justify-center z-20">
              <div className="text-7xl font-display font-bold text-white font-mono-tabular">
                {countdownValue}
              </div>
              <p className="mt-2 text-xs text-slate-300">Preparando grabación…</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
