import { useState } from 'react';
import {
  AppWindow,
  Camera,
  Crop,
  FlipHorizontal2,
  Globe,
  Lock,
  Mic,
  Monitor,
  RefreshCw,
  Sliders,
  Unlock,
  Volume2,
} from 'lucide-react';
import type {
  AudioConfig,
  CaptureMode,
  CropRegion,
  FpsOption,
  MaskShape,
  ResolutionPreset,
  WebcamConfig,
} from '../types/studio';
import { MASK_PRESETS } from '../utils/maskRenderer';
import { MaskIcon } from './MaskIcon';

interface InspectorPanelProps {
  captureMode: CaptureMode;
  onChangeCaptureMode: (mode: CaptureMode) => void;
  hasScreenStream: boolean;
  onSelectScreenSource: (mode?: CaptureMode) => void;
  isEditingCrop: boolean;
  onToggleEditCrop: () => void;
  cropRegion: CropRegion;
  onChangeCrop: (next: CropRegion) => void;
  fps: FpsOption;
  onChangeFps: (fps: FpsOption) => void;
  resolutionPreset: ResolutionPreset;
  onChangeResolutionPreset: (preset: ResolutionPreset) => void;
  isRecordingLocked: boolean;
  webcam: WebcamConfig;
  onChangeWebcam: (updater: (prev: WebcamConfig) => WebcamConfig) => void;
  onToggleWebcam: () => void;
  onSelectWebcamDevice: (deviceId: string) => void;
  cameraError: string | null;
  isInIframe?: boolean;
  videoDevices: MediaDeviceInfo[];
  audioDevices: MediaDeviceInfo[];
  onRefreshDevices: () => void;
  audio: AudioConfig;
  onChangeAudio: (updater: (prev: AudioConfig) => AudioConfig) => void;
  onToggleMic: () => void;
  onSelectMicDevice: (deviceId: string) => void;
  hasSystemAudioTrack: boolean;
  micLevel: number;
  systemLevel: number;
}

type InspectorTab = 'capture' | 'camera' | 'audio';

const BORDER_COLORS = [
  '#FFFFFF',
  '#3B82F6',
  '#E11D48',
  '#10B981',
  '#F59E0B',
  '#0F172A',
];

export function InspectorPanel({
  captureMode,
  onChangeCaptureMode,
  hasScreenStream,
  onSelectScreenSource,
  isEditingCrop,
  onToggleEditCrop,
  cropRegion,
  onChangeCrop,
  fps,
  onChangeFps,
  resolutionPreset,
  onChangeResolutionPreset,
  isRecordingLocked,
  webcam,
  onChangeWebcam,
  onToggleWebcam,
  onSelectWebcamDevice,
  cameraError,
  isInIframe = false,
  videoDevices,
  audioDevices,
  onRefreshDevices,
  audio,
  onChangeAudio,
  onToggleMic,
  onSelectMicDevice,
  hasSystemAudioTrack,
  micLevel,
  systemLevel,
}: InspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>('capture');

  const applyAspectCropPreset = (ratio: number | null) => {
    if (ratio === null) {
      onChangeCrop({ x: 0.08, y: 0.08, width: 0.84, height: 0.84 });
      return;
    }
    // Assume 16:9 baseline canvas for normalized ratio calculation
    const stageAspect = 16 / 9;
    let w = 0.7;
    let h = (w * stageAspect) / ratio;
    if (h > 0.85) {
      h = 0.85;
      w = (h * ratio) / stageAspect;
    }
    onChangeCrop({
      x: (1 - w) / 2,
      y: (1 - h) / 2,
      width: w,
      height: h,
    });
  };

  const snapWebcamCorner = (corner: 'tl' | 'tr' | 'bl' | 'br' | 'center') => {
    onChangeWebcam((prev) => {
      const margin = 0.03;
      const halfW = prev.width / 2;
      const halfH = prev.height / 2;
      switch (corner) {
        case 'tl':
          return { ...prev, x: margin + halfW, y: margin + halfH };
        case 'tr':
          return { ...prev, x: 1 - margin - halfW, y: margin + halfH };
        case 'bl':
          return { ...prev, x: margin + halfW, y: 1 - margin - halfH };
        case 'br':
          return { ...prev, x: 1 - margin - halfW, y: 1 - margin - halfH };
        case 'center':
          return { ...prev, x: 0.5, y: 0.5 };
      }
    });
  };

  return (
    <aside className="w-full lg:w-[360px] shrink-0 bg-[#12151C] border-t lg:border-t-0 lg:border-l border-white/10 flex flex-col overflow-hidden">
      {/* Segmented Inspector Tabs */}
      <div className="p-3 border-b border-white/10">
        <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B0D11] rounded-lg border border-white/5">
          <button
            type="button"
            onClick={() => setActiveTab('capture')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'capture'
                ? 'bg-[#1D222E] text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>Captura</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('camera')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'camera'
                ? 'bg-[#1D222E] text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Cámara</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('audio')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'audio'
                ? 'bg-[#1D222E] text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Audio</span>
          </button>
        </div>
      </div>

      {/* Tab Content Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {activeTab === 'capture' && (
          <>
            {/* Capture Source Mode */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-200">Modo de captura</h3>
                {isRecordingLocked && (
                  <span className="text-[11px] text-amber-400">Bloqueado en grabación</span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'monitor', label: 'Pantalla completa', icon: Monitor },
                    { id: 'window', label: 'Ventana', icon: AppWindow },
                    { id: 'browser', label: 'Pestaña', icon: Globe },
                    { id: 'custom', label: 'Área personalizada', icon: Crop },
                  ] as const
                ).map(({ id, label, icon: Icon }) => {
                  const active = captureMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={isRecordingLocked}
                      onClick={() => onChangeCaptureMode(id)}
                      className={`flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-medium border text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-blue-600/15 border-blue-500/50 text-blue-200'
                          : 'bg-[#171B24] border-white/8 text-slate-300 hover:border-white/20'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={isRecordingLocked}
                onClick={() => onSelectScreenSource(captureMode)}
                className="w-full py-2.5 px-4 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {hasScreenStream ? 'Cambiar fuente de pantalla' : 'Seleccionar pantalla o ventana'}
              </button>
            </section>

            {/* Custom Area Crop Settings */}
            {captureMode === 'custom' && (
              <section className="pt-5 border-t border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-200">Área de recorte</h3>
                  {hasScreenStream && (
                    <button
                      type="button"
                      disabled={isRecordingLocked}
                      onClick={onToggleEditCrop}
                      className={`text-xs font-medium px-2.5 py-1 rounded-md border transition-colors cursor-pointer disabled:opacity-50 ${
                        isEditingCrop
                          ? 'bg-blue-600 text-white border-blue-500'
                          : 'bg-white/5 text-blue-300 border-white/10 hover:bg-white/10'
                      }`}
                    >
                      {isEditingCrop ? 'Finalizar ajuste' : 'Ajustar en monitor'}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { label: 'Libre', ratio: null },
                    { label: '16:9', ratio: 16 / 9 },
                    { label: '9:16', ratio: 9 / 16 },
                    { label: '1:1', ratio: 1 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={isRecordingLocked}
                      onClick={() => applyAspectCropPreset(preset.ratio)}
                      className="py-1.5 px-2 rounded-md text-[11px] font-medium bg-[#171B24] hover:bg-[#1E2330] border border-white/8 text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs font-mono-tabular text-slate-400 pt-1">
                  <div className="flex items-center justify-between px-2.5 py-1.5 bg-[#0B0D11] rounded border border-white/5">
                    <span>X / Y</span>
                    <span className="text-slate-200">
                      {Math.round(cropRegion.x * 100)}% / {Math.round(cropRegion.y * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-2.5 py-1.5 bg-[#0B0D11] rounded border border-white/5">
                    <span>Tam.</span>
                    <span className="text-slate-200">
                      {Math.round(cropRegion.width * 100)}% × {Math.round(cropRegion.height * 100)}%
                    </span>
                  </div>
                </div>
              </section>
            )}

            {/* Frame Rate (FPS) before starting */}
            <section className="pt-5 border-t border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-200">Tasa de fotogramas</h3>
                <span className="text-xs font-mono-tabular text-blue-400">{fps} FPS</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 p-1 bg-[#0B0D11] rounded-lg border border-white/5">
                {([15, 24, 30, 60] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    disabled={isRecordingLocked}
                    onClick={() => onChangeFps(option)}
                    className={`py-1.5 rounded-md text-xs font-mono-tabular font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      fps === option
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Ajusta los fotogramas por segundo antes de grabar. 60 FPS ofrece máxima fluidez para movimiento rápido; 30 FPS es ideal para tutoriales.
              </p>
            </section>

            {/* Output Resolution */}
            <section className="pt-5 border-t border-white/10 space-y-3">
              <h3 className="text-xs font-semibold text-slate-200">Resolución de salida</h3>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'source', label: 'Original de fuente' },
                    { id: '1080p', label: 'Full HD 1080p' },
                    { id: '720p', label: 'HD 720p' },
                    { id: 'vertical', label: 'Vertical 9:16' },
                  ] as const
                ).map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    disabled={isRecordingLocked}
                    onClick={() => onChangeResolutionPreset(id)}
                    className={`px-3 py-2 rounded-lg text-xs font-medium border text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      resolutionPreset === id
                        ? 'bg-blue-600/15 border-blue-500/50 text-blue-200'
                        : 'bg-[#171B24] border-white/8 text-slate-300 hover:border-white/20'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>
          </>
        )}

        {activeTab === 'camera' && (
          <>
            {/* Camera Toggle & Source */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-200">Cámara web</h3>
                <button
                  type="button"
                  onClick={onToggleWebcam}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    webcam.enabled
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-white/6 text-slate-400 border border-white/10 hover:text-slate-200'
                  }`}
                >
                  {webcam.enabled ? 'Activa' : 'Desactivada'}
                </button>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={webcam.deviceId}
                  onChange={(e) => onSelectWebcamDevice(e.target.value)}
                  className="flex-1 min-w-0 bg-[#0B0D11] border border-white/12 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
                >
                  <option value="">Cámara predeterminada</option>
                  {videoDevices
                    .filter((dev) => dev.deviceId && dev.deviceId.trim() !== '')
                    .map((dev, idx) => (
                      <option key={dev.deviceId} value={dev.deviceId}>
                        {dev.label || `Cámara ${idx + 1}`}
                      </option>
                    ))}
                </select>

                <button
                  type="button"
                  onClick={onRefreshDevices}
                  title="Actualizar lista de cámaras"
                  className="p-2 bg-[#171B24] hover:bg-[#1E2330] border border-white/10 rounded-lg text-slate-300 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onChangeWebcam((prev) => ({ ...prev, mirror: !prev.mirror }))
                  }
                  title="Voltear horizontalmente (modo espejo)"
                  className={`p-2 border rounded-lg cursor-pointer transition-colors ${
                    webcam.mirror
                      ? 'bg-blue-600/20 border-blue-500/50 text-blue-300'
                      : 'bg-[#171B24] border-white/10 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {cameraError && (
                <div className="p-2.5 bg-red-950/50 border border-red-500/40 rounded-lg text-[11px] text-red-200 space-y-2">
                  <p className="leading-relaxed">{cameraError}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onToggleWebcam}
                      className="px-2.5 py-1 bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 rounded text-[11px] font-medium text-red-100 cursor-pointer"
                    >
                      Reintentar acceso
                    </button>
                    {isInIframe && (
                      <a
                        href={typeof window !== 'undefined' ? window.location.href : '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 bg-white/10 hover:bg-white/18 border border-white/20 rounded text-[11px] font-medium text-white"
                      >
                        Abrir en pestaña nueva
                      </a>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Mask Shape Selector */}
            <section className="pt-5 border-t border-white/10 space-y-3">
              <h3 className="text-xs font-semibold text-slate-200">Máscara de cámara</h3>

              <div className="grid grid-cols-4 gap-2">
                {MASK_PRESETS.map((preset) => {
                  const active = webcam.maskShape === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        onChangeWebcam((prev) => ({
                          ...prev,
                          maskShape: preset.id as MaskShape,
                        }))
                      }
                      className={`flex flex-col items-center justify-center gap-1.5 py-2.5 px-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-600/18 border-blue-500 text-blue-200'
                          : 'bg-[#171B24] border-white/8 text-slate-400 hover:text-slate-200 hover:border-white/20'
                      }`}
                    >
                      <MaskIcon
                        shape={preset.id}
                        sides={webcam.polygonSides}
                        cornerRadius={webcam.cornerRadius}
                        className="w-4 h-4"
                      />
                      <span className="truncate max-w-full">{preset.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Dynamic Mask Geometry Controls */}
              {webcam.maskShape === 'rect' && (
                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Redondez de esquinas</span>
                    <span className="font-mono-tabular text-slate-200">
                      {webcam.cornerRadius}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={50}
                    step={1}
                    value={webcam.cornerRadius}
                    onChange={(e) =>
                      onChangeWebcam((prev) => ({
                        ...prev,
                        cornerRadius: Number(e.target.value),
                      }))
                    }
                    className="w-full studio-slider"
                  />
                </div>
              )}

              {webcam.maskShape === 'custom' && (
                <div className="space-y-3 pt-2">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">Lados del polígono</span>
                      <span className="font-mono-tabular text-slate-200">
                        {webcam.polygonSides} lados
                      </span>
                    </div>
                    <input
                      type="range"
                      min={3}
                      max={12}
                      step={1}
                      value={webcam.polygonSides}
                      onChange={(e) =>
                        onChangeWebcam((prev) => ({
                          ...prev,
                          polygonSides: Number(e.target.value),
                        }))
                      }
                      className="w-full studio-slider"
                    />
                  </div>
                </div>
              )}

              {webcam.maskShape === 'star' && (
                <div className="space-y-1.5 pt-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Profundidad de puntas</span>
                    <span className="font-mono-tabular text-slate-200">
                      {Math.round(webcam.starInnerRatio * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={25}
                    max={75}
                    step={1}
                    value={Math.round(webcam.starInnerRatio * 100)}
                    onChange={(e) =>
                      onChangeWebcam((prev) => ({
                        ...prev,
                        starInnerRatio: Number(e.target.value) / 100,
                      }))
                    }
                    className="w-full studio-slider"
                  />
                </div>
              )}

              {(webcam.maskShape === 'custom' ||
                webcam.maskShape === 'hexagon' ||
                webcam.maskShape === 'octagon' ||
                webcam.maskShape === 'diamond' ||
                webcam.maskShape === 'star') && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Rotación del polígono</span>
                    <span className="font-mono-tabular text-slate-200">
                      {webcam.polygonRotation}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    step={1}
                    value={webcam.polygonRotation}
                    onChange={(e) =>
                      onChangeWebcam((prev) => ({
                        ...prev,
                        polygonRotation: Number(e.target.value),
                      }))
                    }
                    className="w-full studio-slider"
                  />
                </div>
              )}
            </section>

            {/* Opacity, Size & Aspect Ratio */}
            <section className="pt-5 border-t border-white/10 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Opacidad de cámara</span>
                  <span className="font-mono-tabular text-slate-200">
                    {Math.round(webcam.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={1}
                  value={Math.round(webcam.opacity * 100)}
                  onChange={(e) =>
                    onChangeWebcam((prev) => ({
                      ...prev,
                      opacity: Number(e.target.value) / 100,
                    }))
                  }
                  className="w-full studio-slider"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Tamaño</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeWebcam((prev) => ({ ...prev, lockAspect: !prev.lockAspect }))
                      }
                      title={
                        webcam.lockAspect
                          ? 'Proporción bloqueada'
                          : 'Redimensionado libre'
                      }
                      className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      {webcam.lockAspect ? (
                        <Lock className="w-3 h-3 text-blue-400" />
                      ) : (
                        <Unlock className="w-3 h-3" />
                      )}
                      <span>{webcam.lockAspect ? 'Proporcional' : 'Libre'}</span>
                    </button>
                    <span className="font-mono-tabular text-slate-200">
                      {Math.round(webcam.width * 100)}%
                    </span>
                  </div>
                </div>
                <input
                  type="range"
                  min={10}
                  max={60}
                  step={1}
                  value={Math.round(webcam.width * 100)}
                  onChange={(e) => {
                    const nextW = Number(e.target.value) / 100;
                    onChangeWebcam((prev) => {
                      const ratio = prev.height / Math.max(0.05, prev.width);
                      const nextH = prev.lockAspect ? Math.min(0.8, nextW * ratio) : prev.height;
                      return {
                        ...prev,
                        width: nextW,
                        height: nextH,
                        x: Math.max(nextW / 2, Math.min(1 - nextW / 2, prev.x)),
                        y: Math.max(nextH / 2, Math.min(1 - nextH / 2, prev.y)),
                      };
                    });
                  }}
                  className="w-full studio-slider"
                />
              </div>
            </section>

            {/* Border & Quick Position */}
            <section className="pt-5 border-t border-white/10 space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Borde de máscara</span>
                  <span className="font-mono-tabular text-slate-200">
                    {webcam.borderWidth} px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={14}
                  step={1}
                  value={webcam.borderWidth}
                  onChange={(e) =>
                    onChangeWebcam((prev) => ({
                      ...prev,
                      borderWidth: Number(e.target.value),
                    }))
                  }
                  className="w-full studio-slider"
                />
                {webcam.borderWidth > 0 && (
                  <div className="flex items-center gap-2 pt-1">
                    {BORDER_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          onChangeWebcam((prev) => ({ ...prev, borderColor: hex }))
                        }
                        style={{ backgroundColor: hex }}
                        aria-label={`Color de borde ${hex}`}
                        className={`w-5 h-5 rounded-full border cursor-pointer transition-transform ${
                          webcam.borderColor === hex
                            ? 'scale-115 ring-2 ring-blue-500 border-white'
                            : 'border-white/25'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <span className="text-xs text-slate-300 block">Posición rápida</span>
                <div className="grid grid-cols-5 gap-1.5">
                  {(
                    [
                      { id: 'tl', label: 'Sup. Izq.' },
                      { id: 'tr', label: 'Sup. Der.' },
                      { id: 'center', label: 'Centro' },
                      { id: 'bl', label: 'Inf. Izq.' },
                      { id: 'br', label: 'Inf. Der.' },
                    ] as const
                  ).map((pos) => (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() => snapWebcamCorner(pos.id)}
                      className="py-1.5 px-1 rounded bg-[#171B24] hover:bg-[#1E2330] border border-white/8 text-[10px] font-medium text-slate-300 cursor-pointer truncate"
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </>
        )}

        {activeTab === 'audio' && (
          <>
            {/* Microphone Source */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Mic className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-xs font-semibold text-slate-200">Micrófono</h3>
                </div>
                <button
                  type="button"
                  onClick={onToggleMic}
                  className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    audio.micEnabled
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-white/6 text-slate-400 border border-white/10'
                  }`}
                >
                  {audio.micEnabled ? 'Activo' : 'Silenciado'}
                </button>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={audio.micDeviceId}
                  onChange={(e) => onSelectMicDevice(e.target.value)}
                  className="flex-1 min-w-0 bg-[#0B0D11] border border-white/12 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
                >
                  <option value="">Micrófono predeterminado</option>
                  {audioDevices
                    .filter((dev) => dev.deviceId && dev.deviceId.trim() !== '')
                    .map((dev, idx) => (
                      <option key={dev.deviceId} value={dev.deviceId}>
                        {dev.label || `Micrófono ${idx + 1}`}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  onClick={onRefreshDevices}
                  title="Actualizar dispositivos de audio"
                  className="p-2 bg-[#171B24] hover:bg-[#1E2330] border border-white/10 rounded-lg text-slate-300 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Ganancia de entrada</span>
                  <span className="font-mono-tabular text-slate-200">
                    {Math.round(audio.micVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={150}
                  step={1}
                  value={Math.round(audio.micVolume * 100)}
                  onChange={(e) =>
                    onChangeAudio((prev) => ({
                      ...prev,
                      micVolume: Number(e.target.value) / 100,
                    }))
                  }
                  className="w-full studio-slider"
                />
              </div>

              {/* Live Mic VU Meter */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Nivel en vivo</span>
                  <span className="font-mono-tabular">
                    {audio.micEnabled ? `${Math.round(micLevel * 100)}%` : 'Silencio'}
                  </span>
                </div>
                <div className="h-2 bg-[#0B0D11] rounded-full overflow-hidden border border-white/5">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 via-emerald-400 to-amber-400 transition-[width] duration-75"
                    style={{ width: `${audio.micEnabled ? Math.round(micLevel * 100) : 0}%` }}
                  />
                </div>
              </div>
            </section>

            {/* System Audio Source */}
            <section className="pt-5 border-t border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-blue-400" />
                  <h3 className="text-xs font-semibold text-slate-200">
                    Audio del equipo (Sistema)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChangeAudio((prev) => ({
                      ...prev,
                      systemAudioEnabled: !prev.systemAudioEnabled,
                    }))
                  }
                  className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    audio.systemAudioEnabled
                      ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                      : 'bg-white/6 text-slate-400 border border-white/10'
                  }`}
                >
                  {audio.systemAudioEnabled ? 'Activo' : 'Silenciado'}
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Volumen del equipo</span>
                  <span className="font-mono-tabular text-slate-200">
                    {Math.round(audio.systemAudioVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={150}
                  step={1}
                  value={Math.round(audio.systemAudioVolume * 100)}
                  onChange={(e) =>
                    onChangeAudio((prev) => ({
                      ...prev,
                      systemAudioVolume: Number(e.target.value) / 100,
                    }))
                  }
                  className="w-full studio-slider"
                />
              </div>

              {/* Live System VU Meter */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Señal del sistema</span>
                  <span className="font-mono-tabular">
                    {!hasSystemAudioTrack
                      ? 'Sin pista'
                      : audio.systemAudioEnabled
                        ? `${Math.round(systemLevel * 100)}%`
                        : 'Silencio'}
                  </span>
                </div>
                <div className="h-2 bg-[#0B0D11] rounded-full overflow-hidden border border-white/5">
                  <div
                    className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 transition-[width] duration-75"
                    style={{
                      width: `${
                        hasSystemAudioTrack && audio.systemAudioEnabled
                          ? Math.round(systemLevel * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
                {hasSystemAudioTrack
                  ? 'Audio del equipo conectado y mezclado junto con tu micrófono.'
                  : 'Al elegir pantalla completa o pestaña en el navegador, activa la casilla «Compartir audio del sistema» para capturarlo aquí.'}
              </p>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
