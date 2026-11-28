import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Film,
  Loader2,
  Music,
  Trash2,
  Video,
} from 'lucide-react';
import type { ExportFormat, ExportQuality, RecordedClip } from '../types/studio';
import {
  browserSupportsMime,
  exportBlobToGifClient,
  exportBlobToWavClient,
  transcodeVideoClient,
} from '../utils/clientExporter';

interface ExportLibraryViewProps {
  clips: RecordedClip[];
  selectedClipId: string | null;
  onSelectClip: (id: string) => void;
  onDeleteClip: (id: string) => void;
  onRenameClip: (id: string, name: string) => void;
  onBackToStudio: () => void;
}

const FORMAT_OPTIONS: Array<{
  id: ExportFormat;
  label: string;
  desc: string;
  kind: 'video' | 'audio';
}> = [
  { id: 'webm', label: 'WebM', desc: 'VP9 · Web optimizado', kind: 'video' },
  { id: 'mp4', label: 'MP4', desc: 'H.264 · Universal', kind: 'video' },
  { id: 'mov', label: 'MOV', desc: 'QuickTime · Edición', kind: 'video' },
  { id: 'mkv', label: 'MKV', desc: 'Matroska · Archivo', kind: 'video' },
  { id: 'gif', label: 'GIF', desc: 'Animación sin audio', kind: 'video' },
  { id: 'mp3', label: 'MP3', desc: 'Solo audio comprimido', kind: 'audio' },
  { id: 'wav', label: 'WAV', desc: 'Audio PCM sin pérdida', kind: 'audio' },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

function formatDurationHuman(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function formatEstimateRange(minSec: number, maxSec: number): string {
  const low = Math.max(1, Math.round(minSec));
  const high = Math.max(low + 1, Math.round(maxSec));
  if (high < 60) {
    return `~${low} a ${high} segundos`;
  }
  const lowMin = (low / 60).toFixed(1);
  const highMin = (high / 60).toFixed(1);
  return `~${lowMin} a ${highMin} minutos`;
}

function estimateConversionTime(
  clip: RecordedClip,
  targetFormat: ExportFormat,
  quality: ExportQuality,
  usingServer: boolean,
): string {
  const durSec = Math.max(1, clip.durationMs / 1000);
  const pxFactor = Math.max(
    0.45,
    Math.min(2.2, (clip.width * clip.height) / (1920 * 1080)),
  );
  const qFactor = quality === 'high' ? 1.25 : quality === 'medium' ? 0.95 : 0.7;

  let baseSec = 3;
  if (usingServer) {
    switch (targetFormat) {
      case 'mp3':
      case 'wav':
        baseSec = Math.max(1.5, durSec * 0.15);
        break;
      case 'mp4':
      case 'mov':
      case 'mkv':
        baseSec = Math.max(2, durSec * 0.45 * pxFactor * qFactor);
        break;
      case 'webm':
        baseSec = Math.max(3, durSec * 0.85 * pxFactor * qFactor);
        break;
      case 'gif':
        baseSec = Math.max(2, Math.min(durSec, 30) * 0.6 * qFactor);
        break;
    }
  } else {
    switch (targetFormat) {
      case 'wav':
        baseSec = Math.max(1.5, durSec * 0.25);
        break;
      case 'gif':
        baseSec = Math.max(3, Math.min(durSec, 20) * 0.9 * qFactor + 2);
        break;
      case 'mp4':
      case 'webm':
        // Browser MediaRecorder re-encodes during real-time playback (~1x duration)
        baseSec = Math.max(2, durSec * 1.05 + 1.5);
        break;
      default:
        baseSec = Math.max(3, durSec * 0.6);
        break;
    }
  }

  return formatEstimateRange(baseSec * 0.8, baseSec * 1.3);
}

export function ExportLibraryView({
  clips,
  selectedClipId,
  onSelectClip,
  onDeleteClip,
  onRenameClip,
  onBackToStudio,
}: ExportLibraryViewProps) {
  const selectedClip = clips.find((c) => c.id === selectedClipId) || clips[0] || null;
  const nativeFormat: ExportFormat = selectedClip?.mimeType.includes('mp4')
    ? 'mp4'
    : 'webm';

  const [format, setFormat] = useState<ExportFormat>(nativeFormat);
  const [quality, setQuality] = useState<ExportQuality>('high');
  const [showOtherFormats, setShowOtherFormats] = useState(false);
  const [serverFfmpeg, setServerFfmpeg] = useState<boolean | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportElapsedSec, setExportElapsedSec] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportDoneFormat, setExportDoneFormat] = useState<string | null>(null);

  const supportsClientMp4 =
    browserSupportsMime('video/mp4;codecs=avc1,mp4a.40.2') ||
    browserSupportsMime('video/mp4');

  // Always default to the exact format in which the selected clip was recorded
  useEffect(() => {
    if (!selectedClip) return;
    const clipNative: ExportFormat = selectedClip.mimeType.includes('mp4') ? 'mp4' : 'webm';
    setFormat(clipNative);
    setQuality('high');
    setShowOtherFormats(false);
    setExportDoneFormat(null);
    setExportError(null);
  }, [selectedClip?.id, selectedClip?.mimeType]);

  useEffect(() => {
    let active = true;
    fetch('./api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { ffmpeg?: boolean } | null) => {
        if (!active) return;
        setServerFfmpeg(Boolean(data?.ffmpeg));
      })
      .catch(() => {
        if (!active) return;
        setServerFfmpeg(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isExporting) {
      setExportElapsedSec(0);
      return;
    }
    const start = Date.now();
    const id = window.setInterval(() => {
      setExportElapsedSec(Math.floor((Date.now() - start) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [isExporting]);

  const needsConversion = format !== nativeFormat || quality !== 'high';

  const estimatedTimeText = useMemo(() => {
    if (!selectedClip || !needsConversion) return null;
    return estimateConversionTime(
      selectedClip,
      format,
      quality,
      serverFfmpeg === true,
    );
  }, [format, needsConversion, quality, selectedClip, serverFfmpeg]);

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const runClientExport = async (
    clip: RecordedClip,
    targetFormat: ExportFormat,
    baseName: string,
    nativeExt: string,
  ) => {
    if (targetFormat === nativeExt && quality === 'high') {
      triggerDownload(clip.blob, `${baseName}.${nativeExt}`);
      return;
    }
    if (targetFormat === 'wav') {
      const wavBlob = await exportBlobToWavClient(clip.blob);
      triggerDownload(wavBlob, `${baseName}.wav`);
      return;
    }
    if (targetFormat === 'gif') {
      const gifBlob = await exportBlobToGifClient(clip.blob, clip.durationMs, quality);
      triggerDownload(gifBlob, `${baseName}.gif`);
      return;
    }
    if (targetFormat === 'mp4' || targetFormat === 'webm') {
      const outBlob = await transcodeVideoClient(clip.blob, targetFormat, clip.fps, quality);
      triggerDownload(outBlob, `${baseName}.${targetFormat}`);
      return;
    }
    throw new Error(
      `El formato ${targetFormat.toUpperCase()} requiere el servidor Node/FFmpeg; usa el formato original ${nativeExt.toUpperCase()}, GIF o WAV.`,
    );
  };

  const handleExport = async () => {
    if (!selectedClip || isExporting) return;
    setExportError(null);
    setExportDoneFormat(null);

    const baseName =
      selectedClip.name.trim().replace(/\.[^/.]+$/, '') || 'captura-studio';

    // Direct native download when format matches the recorded container and high quality
    if (format === nativeFormat && quality === 'high') {
      triggerDownload(selectedClip.blob, `${baseName}.${nativeFormat}`);
      setExportDoneFormat(nativeFormat.toUpperCase());
      return;
    }

    setIsExporting(true);
    try {
      if (serverFfmpeg) {
        const params = new URLSearchParams({
          format,
          quality,
          fps: String(selectedClip.fps),
          inputExt: nativeFormat,
          filename: baseName,
        });

        const response = await fetch(`./api/export?${params.toString()}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
          },
          body: selectedClip.blob,
        });

        if (response.ok) {
          const outBlob = await response.blob();
          triggerDownload(outBlob, `${baseName}.${format}`);
          setExportDoneFormat(format.toUpperCase());
          return;
        }

        if (response.status !== 404 && response.status !== 405) {
          let message = 'No se pudo completar la exportación.';
          try {
            const data = (await response.json()) as { error?: string };
            if (data.error) message = data.error;
          } catch {}
          throw new Error(message);
        }
      }

      await runClientExport(selectedClip, format, baseName, nativeFormat);
      setExportDoneFormat(format.toUpperCase());
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Error inesperado al exportar el video.',
      );
    } finally {
      setIsExporting(false);
    }
  };

  if (clips.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[#08090C]">
        <div className="max-w-md bg-[#12151C] border border-white/10 rounded-xl p-8">
          <div className="w-12 h-12 mx-auto mb-4 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-slate-400">
            <Film className="w-6 h-6" />
          </div>
          <h2 className="text-base font-semibold text-slate-100 mb-2">
            Todavía no hay grabaciones
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed mb-6">
            Cuando grabes tu pantalla y detengas la captura, tus videos aparecerán aquí listos para descargar en su formato original de inmediato o convertirlos a otro formato.
          </p>
          <button
            type="button"
            onClick={onBackToStudio}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
          >
            Volver al estudio
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 bg-[#08090C] overflow-hidden">
      {/* Left: Clips list */}
      <aside className="w-full lg:w-[290px] shrink-0 bg-[#12151C] border-b lg:border-b-0 lg:border-r border-white/10 flex flex-col max-h-[220px] lg:max-h-none">
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-200">
            Grabaciones ({clips.length})
          </h2>
          <button
            type="button"
            onClick={onBackToStudio}
            className="text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
          >
            + Nueva toma
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/6">
          {clips.map((clip) => {
            const active = selectedClip?.id === clip.id;
            return (
              <div
                key={clip.id}
                onClick={() => onSelectClip(clip.id)}
                className={`px-4 py-3 flex items-start justify-between gap-3 cursor-pointer transition-colors ${
                  active ? 'bg-blue-600/12' : 'hover:bg-white/4'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-100 truncate">
                    {clip.name}
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400 font-mono-tabular">
                    <span>{formatDurationHuman(clip.durationMs)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {clip.width}×{clip.height}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(clip.sizeBytes)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteClip(clip.id);
                  }}
                  title="Eliminar grabación"
                  className="p-1.5 text-slate-500 hover:text-rose-400 rounded transition-colors shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Center + Right: Video Preview & Export */}
      {selectedClip && (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden">
          {/* Video Player Viewport */}
          <div className="flex-1 p-4 lg:p-6 flex flex-col min-h-[300px]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <input
                type="text"
                value={selectedClip.name}
                onChange={(e) => onRenameClip(selectedClip.id, e.target.value)}
                aria-label="Nombre del archivo"
                className="bg-[#12151C] border border-white/10 focus:border-blue-500 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-100 focus:outline-none min-w-[220px]"
              />
              <div className="flex items-center gap-3 text-xs text-slate-400 font-mono-tabular">
                <span>{nativeFormat.toUpperCase()}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {selectedClip.width}×{selectedClip.height}
                </span>
                <span aria-hidden="true">·</span>
                <span>{selectedClip.fps} FPS</span>
                <span aria-hidden="true">·</span>
                <span>{formatDurationHuman(selectedClip.durationMs)}</span>
                <span aria-hidden="true">·</span>
                <span>{formatBytes(selectedClip.sizeBytes)}</span>
              </div>
            </div>

            <div className="flex-1 bg-black border border-white/10 rounded-xl overflow-hidden flex items-center justify-center min-h-0">
              <video
                key={selectedClip.id}
                src={selectedClip.url}
                controls
                playsInline
                className="w-full h-full max-h-[65vh] object-contain"
              />
            </div>
          </div>

          {/* Export Options Panel */}
          <div className="w-full lg:w-[360px] shrink-0 bg-[#12151C] border-t lg:border-t-0 lg:border-l border-white/10 p-5 flex flex-col justify-between gap-5 overflow-y-auto">
            <div className="space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 mb-1">
                  Exportar grabación
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Por defecto se descarga en el formato original en que fue grabado ({nativeFormat.toUpperCase()}) sin espera.
                </p>
              </div>

              {/* Default Native Format Option */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setFormat(nativeFormat);
                    setQuality('high');
                    setExportDoneFormat(null);
                    setExportError(null);
                  }}
                  className={`w-full flex items-center justify-between p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                    format === nativeFormat && quality === 'high'
                      ? 'bg-blue-600/18 border-blue-500 text-white'
                      : 'bg-[#171B24] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <Video className="w-3.5 h-3.5 text-blue-400" />
                      <span>{nativeFormat.toUpperCase()} (Original grabado)</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Descarga inmediata · Sin tiempo de conversión
                    </p>
                  </div>
                </button>
              </div>

              {/* Optional Conversion Toggle & Format Selector */}
              <div className="pt-4 border-t border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-300">
                    Convertir a otro formato (opcional)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowOtherFormats((v) => !v)}
                    className="text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
                  >
                    {showOtherFormats || needsConversion ? 'Ocultar' : 'Elegir formato'}
                  </button>
                </div>

                {(showOtherFormats || needsConversion) && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-2">
                      {FORMAT_OPTIONS.filter((opt) => opt.id !== nativeFormat).map((opt) => {
                        const active = format === opt.id;
                        const disabledAudioOnly =
                          opt.kind === 'audio' && !selectedClip.hasAudio;
                        const requiresServer =
                          serverFfmpeg === false &&
                          (opt.id === 'mov' ||
                            opt.id === 'mkv' ||
                            opt.id === 'mp3' ||
                            (opt.id === 'mp4' &&
                              !supportsClientMp4 &&
                              !selectedClip.mimeType.includes('mp4')));
                        const isDisabled = disabledAudioOnly || requiresServer;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={isDisabled}
                            onClick={() => {
                              setFormat(opt.id);
                              setExportDoneFormat(null);
                              setExportError(null);
                            }}
                            className={`flex flex-col items-start p-2.5 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              active
                                ? 'bg-blue-600/18 border-blue-500 text-white'
                                : 'bg-[#171B24] border-white/8 text-slate-300 hover:border-white/20'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 text-xs font-semibold">
                              {opt.kind === 'video' ? (
                                <Video className="w-3.5 h-3.5 text-blue-400" />
                              ) : (
                                <Music className="w-3.5 h-3.5 text-emerald-400" />
                              )}
                              <span>{opt.label}</span>
                            </div>
                            <span className="text-[10px] text-slate-400 mt-0.5 truncate w-full">
                              {requiresServer ? 'Solo servidor FFmpeg' : opt.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Quality Selector for Conversion */}
                    <div className="space-y-2">
                      <span className="text-xs font-medium text-slate-300 block">
                        Calidad de conversión
                      </span>
                      <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#0B0D11] rounded-lg border border-white/5">
                        {(
                          [
                            { id: 'high', label: 'Alta' },
                            { id: 'medium', label: 'Media' },
                            { id: 'low', label: 'Ligera' },
                          ] as const
                        ).map((q) => (
                          <button
                            key={q.id}
                            type="button"
                            onClick={() => setQuality(q.id)}
                            className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                              quality === q.id
                                ? 'bg-blue-600 text-white'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {q.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Conversion Time Warning */}
              {needsConversion && estimatedTimeText && (
                <div className="p-3 bg-amber-950/35 border border-amber-500/35 rounded-lg text-xs text-amber-100 space-y-1.5">
                  <div className="flex items-center gap-2 font-semibold text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Conversión requerida</span>
                  </div>
                  <p className="text-[11px] text-amber-200/90 leading-relaxed">
                    Convertir de {nativeFormat.toUpperCase()} a{' '}
                    <strong>{format.toUpperCase()}</strong> procesará el archivo antes de descargarlo.
                  </p>
                  <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular text-amber-200 pt-0.5">
                    <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Tiempo estimado: {estimatedTimeText}</span>
                  </div>
                </div>
              )}

              {exportError && (
                <div className="p-3 bg-red-950/50 border border-red-500/40 rounded-lg text-xs text-red-200">
                  {exportError}
                </div>
              )}

              {exportDoneFormat && (
                <div className="p-3 bg-emerald-950/40 border border-emerald-500/35 rounded-lg text-xs text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Archivo {exportDoneFormat} descargado correctamente.</span>
                </div>
              )}
            </div>

            {/* Export Action */}
            <div className="space-y-2.5 pt-4 border-t border-white/10">
              <button
                type="button"
                disabled={isExporting}
                onClick={handleExport}
                className="w-full py-2.5 px-4 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 disabled:cursor-wait transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      Convirtiendo a {format.toUpperCase()}… ({exportElapsedSec}s)
                    </span>
                  </>
                ) : needsConversion ? (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Convertir y descargar {format.toUpperCase()}</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Descargar {nativeFormat.toUpperCase()} original</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
