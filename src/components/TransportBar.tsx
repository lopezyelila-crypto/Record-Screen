import {
  Camera,
  CameraOff,
  Circle,
  Mic,
  MicOff,
  Pause,
  Play,
  Square,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { FpsOption, RecordingStatus } from '../types/studio';

interface TransportBarProps {
  status: RecordingStatus;
  elapsedMs: number;
  canvasWidth: number;
  canvasHeight: number;
  fps: FpsOption;
  countdownEnabled: boolean;
  onToggleCountdown: () => void;
  onStartRecording: () => void;
  onPauseRecording: () => void;
  onResumeRecording: () => void;
  onStopRecording: () => void;
  micEnabled: boolean;
  onToggleMic: () => void;
  micLevel: number;
  systemAudioEnabled: boolean;
  hasSystemAudioTrack: boolean;
  onToggleSystemAudio: () => void;
  systemLevel: number;
  webcamEnabled: boolean;
  onToggleWebcam: () => void;
}

function formatDuration(ms: number): string {
  const totalTenths = Math.floor(ms / 100);
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(totalTenths / 10);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);

  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}.${tenths}`;
  }
  return `${mm}:${ss}.${tenths}`;
}

export function TransportBar({
  status,
  elapsedMs,
  canvasWidth,
  canvasHeight,
  fps,
  countdownEnabled,
  onToggleCountdown,
  onStartRecording,
  onPauseRecording,
  onResumeRecording,
  onStopRecording,
  micEnabled,
  onToggleMic,
  micLevel,
  systemAudioEnabled,
  hasSystemAudioTrack,
  onToggleSystemAudio,
  systemLevel,
  webcamEnabled,
  onToggleWebcam,
}: TransportBarProps) {
  const isRecording = status === 'recording';
  const isPaused = status === 'paused';
  const isCountdown = status === 'countdown';

  return (
    <div className="border-t border-white/10 bg-[#12151C] px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
      {/* Left: Live Recording Timer & Format Telemetry */}
      <div className="flex items-center gap-4 min-w-[200px]">
        <div className="flex items-center gap-2.5">
          {isRecording && (
            <span
              className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0"
              aria-hidden="true"
            />
          )}
          {isPaused && (
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-400 shrink-0" aria-hidden="true" />
          )}
          <span className="font-mono-tabular text-lg font-semibold tracking-tight text-slate-100">
            {formatDuration(elapsedMs)}
          </span>
          {isRecording && (
            <span className="text-xs font-medium text-rose-400 whitespace-nowrap">Grabando</span>
          )}
          {isPaused && (
            <span className="text-xs font-medium text-amber-400 whitespace-nowrap">En pausa</span>
          )}
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400 font-mono-tabular border-l border-white/10 pl-4">
          <span>
            {canvasWidth}×{canvasHeight}
          </span>
          <span aria-hidden="true">·</span>
          <span>{fps} FPS</span>
        </div>
      </div>

      {/* Center: Primary Recording Transport */}
      <div className="flex items-center gap-2.5">
        {status === 'idle' && (
          <>
            <button
              type="button"
              onClick={onToggleCountdown}
              title="Cuenta regresiva de 3 segundos antes de grabar"
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                countdownEnabled
                  ? 'bg-blue-500/15 border-blue-500/40 text-blue-300'
                  : 'bg-white/5 border-white/10 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Timer className="w-3.5 h-3.5" />
              <span>3s</span>
            </button>

            <button
              type="button"
              onClick={onStartRecording}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 shadow-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <Circle className="w-3.5 h-3.5 fill-current" />
              <span>Iniciar grabación</span>
            </button>
          </>
        )}

        {isCountdown && (
          <button
            type="button"
            onClick={onStopRecording}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-slate-200 bg-white/10 hover:bg-white/15 border border-white/15 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Cancelar</span>
          </button>
        )}

        {(isRecording || isPaused) && (
          <>
            {isRecording ? (
              <button
                type="button"
                onClick={onPauseRecording}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-slate-100 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Pause className="w-3.5 h-3.5 fill-current text-amber-400" />
                <span>Pausar</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onResumeRecording}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Reanudar</span>
              </button>
            )}

            <button
              type="button"
              onClick={onStopRecording}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Detener</span>
            </button>
          </>
        )}
      </div>

      {/* Right: Quick Mute & Device Toggles with VU Bars */}
      <div className="flex items-center gap-2">
        {/* Mic Quick Toggle */}
        <button
          type="button"
          onClick={onToggleMic}
          title={micEnabled ? 'Silenciar micrófono' : 'Activar micrófono'}
          className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
            micEnabled
              ? 'bg-white/6 border-white/12 text-slate-200 hover:bg-white/10'
              : 'bg-red-500/10 border-red-500/30 text-red-300 hover:bg-red-500/15'
          }`}
        >
          {micEnabled ? <Mic className="w-3.5 h-3.5 text-emerald-400" /> : <MicOff className="w-3.5 h-3.5" />}
          <span className="hidden sm:inline">Mic</span>
          <span className="w-8 h-1.5 bg-black/40 rounded-full overflow-hidden">
            <span
              className="block h-full bg-emerald-400 transition-[width] duration-75"
              style={{ width: `${micEnabled ? Math.round(micLevel * 100) : 0}%` }}
            />
          </span>
        </button>

        {/* System Audio Quick Toggle */}
        <button
          type="button"
          onClick={onToggleSystemAudio}
          title={
            hasSystemAudioTrack
              ? systemAudioEnabled
                ? 'Silenciar audio del equipo'
                : 'Activar audio del equipo'
              : 'No se detectó audio del equipo en la fuente actual'
          }
          className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
            !hasSystemAudioTrack
              ? 'bg-white/4 border-white/8 text-slate-500'
              : systemAudioEnabled
                ? 'bg-white/6 border-white/12 text-slate-200 hover:bg-white/10'
                : 'bg-red-500/10 border-red-500/30 text-red-300 hover:bg-red-500/15'
          }`}
        >
          {systemAudioEnabled && hasSystemAudioTrack ? (
            <Volume2 className="w-3.5 h-3.5 text-blue-400" />
          ) : (
            <VolumeX className="w-3.5 h-3.5" />
          )}
          <span className="hidden sm:inline">Equipo</span>
          <span className="w-8 h-1.5 bg-black/40 rounded-full overflow-hidden">
            <span
              className="block h-full bg-blue-400 transition-[width] duration-75"
              style={{
                width: `${systemAudioEnabled && hasSystemAudioTrack ? Math.round(systemLevel * 100) : 0}%`,
              }}
            />
          </span>
        </button>

        {/* Webcam Quick Toggle */}
        <button
          type="button"
          onClick={onToggleWebcam}
          title={webcamEnabled ? 'Ocultar cámara' : 'Mostrar cámara'}
          className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
            webcamEnabled
              ? 'bg-white/6 border-white/12 text-slate-200 hover:bg-white/10'
              : 'bg-white/4 border-white/8 text-slate-400 hover:text-slate-200'
          }`}
        >
          {webcamEnabled ? (
            <Camera className="w-3.5 h-3.5 text-blue-400" />
          ) : (
            <CameraOff className="w-3.5 h-3.5" />
          )}
          <span className="hidden sm:inline">Cámara</span>
        </button>
      </div>
    </div>
  );
}
