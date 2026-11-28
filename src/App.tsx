import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Monitor } from 'lucide-react';
import { ExportLibraryView } from './components/ExportLibraryView';
import { InspectorPanel } from './components/InspectorPanel';
import { StudioStage } from './components/StudioStage';
import { TransportBar } from './components/TransportBar';
import type {
  AudioConfig,
  CaptureMode,
  CropRegion,
  FpsOption,
  RecordedClip,
  RecordingStatus,
  ResolutionPreset,
  WebcamConfig,
} from './types/studio';
import { StudioAudioMixer } from './utils/audioMixer';
import { drawWebcamWithMask } from './utils/maskRenderer';

type ActiveView = 'studio' | 'library';

function makeEven(n: number): number {
  const rounded = Math.round(n);
  return rounded % 2 === 0 ? Math.max(2, rounded) : Math.max(2, rounded - 1);
}

function getSupportedRecorderMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=h264,opus',
    'video/webm',
    'video/mp4',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('studio');

  // Capture & Output settings
  const [captureMode, setCaptureMode] = useState<CaptureMode>('monitor');
  const [resolutionPreset, setResolutionPreset] = useState<ResolutionPreset>('1080p');
  const [fps, setFps] = useState<FpsOption>(30);
  const [cropRegion, setCropRegion] = useState<CropRegion>({
    x: 0.1,
    y: 0.1,
    width: 0.8,
    height: 0.8,
  });
  const [isEditingCrop, setIsEditingCrop] = useState(false);

  // Source streams & dimensions
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [screenDims, setScreenDims] = useState<{ width: number; height: number }>({
    width: 1920,
    height: 1080,
  });
  const [hasSystemAudioTrack, setHasSystemAudioTrack] = useState(false);
  const [webcamStream, setWebcamStream] = useState<MediaStream | null>(null);
  const [micStream, setMicStream] = useState<MediaStream | null>(null);

  // Device lists
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);

  // Webcam & Mask config (0.18 width x 0.32 height is 1:1 square in 16:9 pixels)
  const [webcam, setWebcam] = useState<WebcamConfig>({
    enabled: false,
    deviceId: '',
    x: 0.87,
    y: 0.78,
    width: 0.18,
    height: 0.32,
    lockAspect: true,
    opacity: 1,
    maskShape: 'circle',
    cornerRadius: 18,
    polygonSides: 6,
    polygonRotation: 0,
    starInnerRatio: 0.48,
    mirror: true,
    borderWidth: 4,
    borderColor: '#FFFFFF',
  });

  // Audio config
  const [audio, setAudio] = useState<AudioConfig>({
    micEnabled: true,
    micDeviceId: '',
    micVolume: 1,
    systemAudioEnabled: true,
    systemAudioVolume: 1,
  });
  const [micLevel, setMicLevel] = useState(0);
  const [systemLevel, setSystemLevel] = useState(0);

  // Recording state
  const [status, setStatus] = useState<RecordingStatus>('idle');
  const [countdownEnabled, setCountdownEnabled] = useState(true);
  const [countdownValue, setCountdownValue] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const isInIframe = useMemo(() => {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  }, []);

  // Clips library
  const [clips, setClips] = useState<RecordedClip[]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);

  // Refs for DOM elements & recording internals
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const webcamStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const pendingCameraRetryRef = useRef<boolean>(false);
  const audioMixerRef = useRef<StudioAudioMixer | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const countdownTimerRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef<number>(0);
  const segmentStartRef = useRef<number>(0);

  // Latest state refs for the render loop
  const webcamRef = useRef(webcam);
  webcamRef.current = webcam;
  const cropRef = useRef(cropRegion);
  cropRef.current = cropRegion;
  const captureModeRef = useRef(captureMode);
  captureModeRef.current = captureMode;
  const isEditingCropRef = useRef(isEditingCrop);
  isEditingCropRef.current = isEditingCrop;
  const hasScreenRef = useRef(Boolean(screenStream));
  hasScreenRef.current = Boolean(screenStream);

  // Compute exact output canvas dimensions
  const { canvasWidth, canvasHeight } = useMemo(() => {
    const useCrop = captureMode === 'custom' && !isEditingCrop && Boolean(screenStream);
    const srcW = useCrop ? screenDims.width * cropRegion.width : screenDims.width;
    const srcH = useCrop ? screenDims.height * cropRegion.height : screenDims.height;
    const srcAspect = Math.max(0.2, srcW / Math.max(1, srcH));

    if (isEditingCrop && screenStream) {
      const w = Math.min(1920, screenDims.width);
      const h = w / Math.max(0.2, screenDims.width / Math.max(1, screenDims.height));
      return { canvasWidth: makeEven(w), canvasHeight: makeEven(h) };
    }

    switch (resolutionPreset) {
      case 'vertical':
        return { canvasWidth: 1080, canvasHeight: 1920 };
      case '1080p':
        if (srcAspect >= 1) {
          return { canvasWidth: makeEven(Math.min(1920, 1080 * srcAspect)), canvasHeight: 1080 };
        }
        return { canvasWidth: 1080, canvasHeight: makeEven(1080 / srcAspect) };
      case '720p':
        if (srcAspect >= 1) {
          return { canvasWidth: makeEven(Math.min(1280, 720 * srcAspect)), canvasHeight: 720 };
        }
        return { canvasWidth: 720, canvasHeight: makeEven(720 / srcAspect) };
      case 'source': {
        const cappedW = Math.min(2560, srcW);
        const cappedH = cappedW / srcAspect;
        return { canvasWidth: makeEven(cappedW), canvasHeight: makeEven(cappedH) };
      }
    }
  }, [captureMode, cropRegion, isEditingCrop, resolutionPreset, screenDims, screenStream]);

  // Enumerate connected cameras and microphones
  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const vids = devices.filter((d) => d.kind === 'videoinput');
      const auds = devices.filter((d) => d.kind === 'audioinput');
      setVideoDevices(vids);
      setAudioDevices(auds);
    } catch {
      // Ignore enumeration errors before permission is granted
    }
  }, []);

  useEffect(() => {
    audioMixerRef.current = new StudioAudioMixer();
    refreshDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices);
      audioMixerRef.current?.dispose();
    };
  }, [refreshDevices]);

  // Stop webcam helper
  const stopWebcamStream = useCallback(() => {
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getTracks().forEach((t) => t.stop());
      webcamStreamRef.current = null;
    }
    setWebcamStream(null);
    if (webcamVideoRef.current) {
      webcamVideoRef.current.srcObject = null;
    }
  }, []);

  // Acquire webcam stream directly from user gesture or device change
  const requestWebcam = useCallback(
    async (targetDeviceId?: string) => {
      setCameraError(null);
      setErrorMessage(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        const msg =
          'El acceso a la cámara no está disponible en este contexto (se requiere HTTPS o permiso del navegador).';
        setCameraError(msg);
        setErrorMessage(msg);
        setWebcam((prev) => ({ ...prev, enabled: false }));
        return;
      }

      // Always release any active camera track before opening a new one (avoids NotReadableError)
      stopWebcamStream();

      const preferredConstraints: MediaStreamConstraints = {
        video: targetDeviceId
          ? {
              deviceId: { exact: targetDeviceId },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            }
          : { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      };

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia(preferredConstraints);
      } catch (err) {
        const errName = err instanceof DOMException ? err.name : '';
        // Fallback to unconstrained video if exact deviceId or 720p failed
        if (
          errName === 'OverconstrainedError' ||
          errName === 'NotFoundError' ||
          errName === 'ConstraintNotSatisfiedError'
        ) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          } catch (fallbackErr) {
            const fbName = fallbackErr instanceof DOMException ? fallbackErr.name : '';
            const msg =
              fbName === 'NotFoundError' || fbName === 'DevicesNotFoundError'
                ? 'No se detectó ninguna cámara conectada en tu equipo.'
                : fbName === 'NotAllowedError' || fbName === 'PermissionDeniedError'
                  ? 'Permiso de cámara denegado. Habilita el acceso a la cámara en tu navegador e inténtalo de nuevo.'
                  : 'No se pudo iniciar la cámara seleccionada.';
            setCameraError(msg);
            setErrorMessage(msg);
            setWebcam((prev) => ({ ...prev, enabled: false }));
            return;
          }
        } else {
          let msg = 'No se pudo acceder a la cámara. Verifica los permisos del navegador.';
          if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
            pendingCameraRetryRef.current = true;
            msg = isInIframe
              ? 'El permiso de cámara está bloqueado en la barra de direcciones o en el marco de vista previa. Permite la cámara en el icono junto a la URL (arriba) o abre la app en una pestaña nueva.'
              : 'Permiso de cámara bloqueado en la barra de direcciones. Haz clic en el icono de candado/ajustes junto a la URL → Cámara → Permitir; se activará automáticamente.';
          } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
            msg = 'No se encontró ninguna cámara conectada en este equipo.';
          } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
            msg =
              'La cámara está siendo utilizada por otra aplicación o pestaña. Ciérrala y vuelve a intentarlo.';
          } else if (errName === 'SecurityError') {
            msg = 'El navegador bloqueó el acceso a la cámara por restricciones de seguridad.';
          }
          setCameraError(msg);
          setErrorMessage(msg);
          setWebcam((prev) => ({ ...prev, enabled: false }));
          return;
        }
      }

      webcamStreamRef.current = stream;
      setWebcamStream(stream);

      const videoTrack = stream.getVideoTracks()[0];
      const resolvedDeviceId = videoTrack?.getSettings()?.deviceId || targetDeviceId || '';

      videoTrack?.addEventListener('ended', () => {
        stopWebcamStream();
        setWebcam((prev) => ({ ...prev, enabled: false }));
      });

      const vidEl = webcamVideoRef.current;
      if (vidEl) {
        vidEl.srcObject = stream;
        try {
          await vidEl.play();
        } catch {
          // Muted inline playback usually resolves immediately; ignore transient play race
        }
      }

      setWebcam((prev) => ({
        ...prev,
        enabled: true,
        deviceId: resolvedDeviceId || prev.deviceId,
      }));
      refreshDevices();
    },
    [isInIframe, refreshDevices, stopWebcamStream],
  );

  const handleToggleWebcam = useCallback(() => {
    if (webcamRef.current.enabled) {
      stopWebcamStream();
      setCameraError(null);
      setWebcam((prev) => ({ ...prev, enabled: false }));
    } else {
      requestWebcam(webcamRef.current.deviceId);
    }
  }, [requestWebcam, stopWebcamStream]);

  const handleSelectWebcamDevice = useCallback(
    (deviceId: string) => {
      setWebcam((prev) => ({ ...prev, deviceId }));
      if (webcamRef.current.enabled) {
        requestWebcam(deviceId);
      }
    },
    [requestWebcam],
  );

  // Listen to browser camera permission changes so allowing in address bar auto-activates
  useEffect(() => {
    let statusObj: PermissionStatus | null = null;
    let active = true;

    async function watchCameraPermission() {
      if (!navigator.permissions?.query) return;
      try {
        statusObj = await navigator.permissions.query({ name: 'camera' as PermissionName });
        if (!active) return;
        statusObj.onchange = () => {
          if (statusObj?.state === 'granted' && pendingCameraRetryRef.current) {
            pendingCameraRetryRef.current = false;
            requestWebcam(webcamRef.current.deviceId);
          }
        };
      } catch {
        // Permissions API for 'camera' not supported in all browsers (e.g. Safari)
      }
    }

    watchCameraPermission();
    return () => {
      active = false;
      if (statusObj) statusObj.onchange = null;
    };
  }, [requestWebcam]);

  const stopMicStream = useCallback(() => {
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setMicStream(null);
    audioMixerRef.current?.setMicStream(null, false, 0);
  }, []);

  const requestMic = useCallback(
    async (targetDeviceId?: string, volume = 1): Promise<boolean> => {
      if (!navigator.mediaDevices?.getUserMedia) return false;
      stopMicStream();

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: targetDeviceId
              ? {
                  deviceId: { exact: targetDeviceId },
                  echoCancellation: true,
                  noiseSuppression: true,
                }
              : { echoCancellation: true, noiseSuppression: true },
            video: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        }

        micStreamRef.current = stream;
        setMicStream(stream);
        audioMixerRef.current?.setMicStream(stream, true, volume);
        refreshDevices();
        return true;
      } catch {
        audioMixerRef.current?.setMicStream(null, false, 0);
        return false;
      }
    },
    [refreshDevices, stopMicStream],
  );

  // On mount, only auto-connect microphone if permission is already granted (avoid unprompted mount request)
  useEffect(() => {
    let active = true;
    async function initMicIfGranted() {
      if (!navigator.permissions?.query) return;
      try {
        const perm = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        if (active && perm.state === 'granted') {
          await requestMic('', 1);
        }
      } catch {
        // Ignore if Permissions API unavailable
      }
    }
    initMicIfGranted();
    return () => {
      active = false;
    };
  }, [requestMic]);

  const handleToggleMic = useCallback(async () => {
    if (audio.micEnabled && micStreamRef.current) {
      stopMicStream();
      setAudio((prev) => ({ ...prev, micEnabled: false }));
    } else {
      setAudio((prev) => ({ ...prev, micEnabled: true }));
      await requestMic(audio.micDeviceId, audio.micVolume);
    }
  }, [audio.micDeviceId, audio.micEnabled, audio.micVolume, requestMic, stopMicStream]);

  const handleSelectMicDevice = useCallback(
    async (deviceId: string) => {
      setAudio((prev) => ({ ...prev, micDeviceId: deviceId, micEnabled: true }));
      await requestMic(deviceId, audio.micVolume);
    },
    [audio.micVolume, requestMic],
  );

  // Sync live audio volumes without restarting streams
  useEffect(() => {
    audioMixerRef.current?.updateMicVolume(audio.micEnabled, audio.micVolume);
  }, [audio.micEnabled, audio.micVolume]);

  useEffect(() => {
    audioMixerRef.current?.updateSystemVolume(audio.systemAudioEnabled, audio.systemAudioVolume);
  }, [audio.systemAudioEnabled, audio.systemAudioVolume]);

  // Poll live audio VU levels
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!audioMixerRef.current) return;
      setMicLevel(audioMixerRef.current.getMicLevel());
      setSystemLevel(audioMixerRef.current.getSystemLevel());
    }, 60);
    return () => window.clearInterval(id);
  }, []);

  // Select Screen / Window / Tab / Custom source via getDisplayMedia
  const handleSelectScreenSource = useCallback(
    async (requestedMode?: CaptureMode) => {
      const mode = requestedMode || captureMode;
      setErrorMessage(null);

      try {
        const videoConstraints: MediaTrackConstraints & { displaySurface?: string } = {
          frameRate: { ideal: fps, max: 60 },
        };
        if (mode === 'monitor') videoConstraints.displaySurface = 'monitor';
        if (mode === 'window') videoConstraints.displaySurface = 'window';
        if (mode === 'browser') videoConstraints.displaySurface = 'browser';

        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: videoConstraints,
          audio: true,
        });

        // Stop old stream cleanly
        screenStream?.getTracks().forEach((t) => t.stop());

        const videoTrack = stream.getVideoTracks()[0];
        const settings = videoTrack?.getSettings();
        const actualW = settings?.width || 1920;
        const actualH = settings?.height || 1080;
        setScreenDims({ width: actualW, height: actualH });

        const hasAudio = stream.getAudioTracks().length > 0;
        setHasSystemAudioTrack(hasAudio);
        audioMixerRef.current?.setSystemStream(
          hasAudio ? stream : null,
          audio.systemAudioEnabled,
          audio.systemAudioVolume,
        );

        if (screenVideoRef.current) {
          screenVideoRef.current.srcObject = stream;
          screenVideoRef.current.onloadedmetadata = () => {
            const vw = screenVideoRef.current?.videoWidth || actualW;
            const vh = screenVideoRef.current?.videoHeight || actualH;
            setScreenDims({ width: vw, height: vh });
          };
          screenVideoRef.current.play().catch(() => {});
        }

        // Handle user stopping screen share from browser native banner
        videoTrack?.addEventListener('ended', () => {
          setScreenStream(null);
          setHasSystemAudioTrack(false);
          audioMixerRef.current?.setSystemStream(null, false, 0);
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop();
          }
        });

        setScreenStream(stream);
        if (mode === 'custom') {
          setIsEditingCrop(true);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'NotAllowedError') {
          // User cancelled picker — no error banner needed unless blocked
          return;
        }
        setErrorMessage(
          'No fue posible iniciar la captura de pantalla en este navegador. Asegúrate de otorgar permiso.',
        );
      }
    },
    [audio.systemAudioEnabled, audio.systemAudioVolume, captureMode, fps, screenStream],
  );

  // Canvas Compositing Loop (uses Web Worker clock so background tabs never freeze during recording)
  useEffect(() => {
    const drawFrame = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const cw = canvas.width;
      const ch = canvas.height;

      // Studio backdrop
      ctx.fillStyle = '#0D1017';
      ctx.fillRect(0, 0, cw, ch);

      const sVid = screenVideoRef.current;
      if (hasScreenRef.current && sVid && sVid.readyState >= 2 && sVid.videoWidth > 0) {
        const vw = sVid.videoWidth;
        const vh = sVid.videoHeight;

        const shouldApplyCrop =
          captureModeRef.current === 'custom' && !isEditingCropRef.current;

        const sx = shouldApplyCrop ? cropRef.current.x * vw : 0;
        const sy = shouldApplyCrop ? cropRef.current.y * vh : 0;
        const sw = shouldApplyCrop ? cropRef.current.width * vw : vw;
        const sh = shouldApplyCrop ? cropRef.current.height * vh : vh;

        // Contain-fit source region inside output canvas preserving aspect ratio
        const srcAspect = sw / Math.max(1, sh);
        const dstAspect = cw / Math.max(1, ch);

        let dw = cw;
        let dh = ch;
        let dx = 0;
        let dy = 0;

        if (srcAspect > dstAspect) {
          dh = cw / srcAspect;
          dy = (ch - dh) / 2;
        } else {
          dw = ch * srcAspect;
          dx = (cw - dw) / 2;
        }

        ctx.drawImage(sVid, sx, sy, sw, sh, dx, dy, dw, dh);
      }

      // Draw webcam overlay with chosen mask (unless currently editing crop box)
      const wVid = webcamVideoRef.current;
      if (wVid && !isEditingCropRef.current) {
        drawWebcamWithMask(ctx, wVid, cw, ch, webcamRef.current);
      }
    };

    const intervalMs = Math.max(15, Math.round(1000 / fps));
    let worker: Worker | null = null;
    let fallbackTimer: number | null = null;

    try {
      const workerCode = `
        let timer = null;
        self.onmessage = (e) => {
          if (e.data.type === 'start') {
            if (timer) clearInterval(timer);
            timer = setInterval(() => self.postMessage('tick'), e.data.interval);
          } else if (e.data.type === 'stop') {
            if (timer) clearInterval(timer);
          }
        };
      `;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      const workerUrl = URL.createObjectURL(blob);
      worker = new Worker(workerUrl);
      worker.onmessage = drawFrame;
      worker.postMessage({ type: 'start', interval: intervalMs });
      URL.revokeObjectURL(workerUrl);
    } catch {
      fallbackTimer = window.setInterval(drawFrame, intervalMs);
    }

    drawFrame();

    return () => {
      if (worker) {
        worker.postMessage({ type: 'stop' });
        worker.terminate();
      }
      if (fallbackTimer !== null) {
        window.clearInterval(fallbackTimer);
      }
    };
  }, [fps, canvasWidth, canvasHeight]);

  // Live recording timer ticker
  useEffect(() => {
    if (status !== 'recording') return;
    const id = window.setInterval(() => {
      setElapsedMs(accumulatedMsRef.current + (Date.now() - segmentStartRef.current));
    }, 80);
    return () => window.clearInterval(id);
  }, [status]);

  // Start actual MediaRecorder capture
  const beginMediaRecorder = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    setIsEditingCrop(false);
    const canvasStream = canvas.captureStream(fps);
    const mixedAudioTracks = audioMixerRef.current?.getMixedAudioTracks() || [];

    const combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...mixedAudioTracks,
    ]);

    const mimeType = getSupportedRecorderMimeType();
    const options: MediaRecorderOptions = {
      videoBitsPerSecond: fps >= 60 ? 8_000_000 : 5_000_000,
    };
    if (mimeType) {
      options.mimeType = mimeType;
    }

    recordedChunksRef.current = [];
    const recorder = new MediaRecorder(combinedStream, options);

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        recordedChunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = () => {
      const finalDuration =
        accumulatedMsRef.current +
        (segmentStartRef.current > 0 ? Date.now() - segmentStartRef.current : 0);

      const finalMime = recorder.mimeType || mimeType || 'video/webm';
      const blob = new Blob(recordedChunksRef.current, { type: finalMime });
      const url = URL.createObjectURL(blob);
      const id = crypto.randomUUID();
      const now = new Date();
      const stamp = `${String(now.getHours()).padStart(2, '0')}-${String(
        now.getMinutes(),
      ).padStart(2, '0')}`;

      const newClip: RecordedClip = {
        id,
        name: `Grabación ${stamp}`,
        blob,
        url,
        mimeType: finalMime,
        durationMs: finalDuration,
        sizeBytes: blob.size,
        width: canvas.width,
        height: canvas.height,
        fps,
        hasAudio: mixedAudioTracks.length > 0,
        createdAt: Date.now(),
      };

      setClips((prev) => [newClip, ...prev]);
      setSelectedClipId(id);
      setStatus('idle');
      setElapsedMs(0);
      accumulatedMsRef.current = 0;
      segmentStartRef.current = 0;
      setActiveView('library');
    };

    mediaRecorderRef.current = recorder;
    accumulatedMsRef.current = 0;
    segmentStartRef.current = Date.now();
    setElapsedMs(0);
    setStatus('recording');
    recorder.start(500);
  }, [fps]);

  const handleStartRecording = async () => {
    setErrorMessage(null);

    // Ensure mic is connected on user gesture if micEnabled is true
    if (audio.micEnabled && !micStreamRef.current) {
      await requestMic(audio.micDeviceId, audio.micVolume);
    }

    // If neither screen nor camera is active, prompt for screen first
    if (!screenStream && !webcam.enabled) {
      await handleSelectScreenSource(captureMode);
      return;
    }

    if (isEditingCrop) {
      setIsEditingCrop(false);
    }

    if (!countdownEnabled) {
      beginMediaRecorder();
      return;
    }

    setStatus('countdown');
    setCountdownValue(3);

    let current = 3;
    countdownTimerRef.current = window.setInterval(() => {
      current -= 1;
      if (current <= 0) {
        if (countdownTimerRef.current !== null) {
          window.clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        setCountdownValue(null);
        beginMediaRecorder();
      } else {
        setCountdownValue(current);
      }
    }, 1000);
  };

  const handlePauseRecording = () => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state !== 'recording') return;
    rec.pause();
    accumulatedMsRef.current += Date.now() - segmentStartRef.current;
    segmentStartRef.current = 0;
    setElapsedMs(accumulatedMsRef.current);
    setStatus('paused');
  };

  const handleResumeRecording = () => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state !== 'paused') return;
    rec.resume();
    segmentStartRef.current = Date.now();
    setStatus('recording');
  };

  const handleStopRecording = () => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
      setCountdownValue(null);
      setStatus('idle');
      return;
    }

    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      if (rec.state === 'paused') {
        segmentStartRef.current = 0;
      }
      rec.stop();
    }
  };

  const handleChangeCaptureMode = (mode: CaptureMode) => {
    setCaptureMode(mode);
    if (mode === 'custom' && screenStream) {
      setIsEditingCrop(true);
    } else {
      setIsEditingCrop(false);
    }
  };

  const handleDeleteClip = (id: string) => {
    setClips((prev) => {
      const target = prev.find((c) => c.id === id);
      if (target) URL.revokeObjectURL(target.url);
      const next = prev.filter((c) => c.id !== id);
      if (selectedClipId === id) {
        setSelectedClipId(next[0]?.id || null);
      }
      return next;
    });
  };

  const handleRenameClip = (id: string, name: string) => {
    setClips((prev) => prev.map((c) => (c.id === id ? { ...c, name } : c)));
  };

  const latestStreamsRef = useRef<{
    screen: MediaStream | null;
    webcam: MediaStream | null;
    mic: MediaStream | null;
  }>({ screen: null, webcam: null, mic: null });
  latestStreamsRef.current = {
    screen: screenStream,
    webcam: webcamStream,
    mic: micStream,
  };

  // Cleanup all streams on unmount only
  useEffect(() => {
    return () => {
      latestStreamsRef.current.screen?.getTracks().forEach((t) => t.stop());
      latestStreamsRef.current.webcam?.getTracks().forEach((t) => t.stop());
      latestStreamsRef.current.mic?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const isRecordingLocked = status !== 'idle';

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0D11] text-[#F1F5F9] overflow-hidden">
      {/* Hidden DOM video decoders (mounted in DOM so browsers never suspend frame decoding) */}
      <video
        ref={screenVideoRef}
        muted
        playsInline
        autoPlay
        className="fixed -left-[9999px] -top-[9999px] w-px h-px opacity-0 pointer-events-none"
      />
      <video
        ref={webcamVideoRef}
        muted
        playsInline
        autoPlay
        className="fixed -left-[9999px] -top-[9999px] w-px h-px opacity-0 pointer-events-none"
      />

      {/* 3-Zone Top Bar Contract */}
      <header className="h-14 shrink-0 px-5 lg:px-6 border-b border-white/10 bg-[#12151C] flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          Captura Studio
        </span>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="flex items-center gap-6 text-xs font-medium">
          <button
            type="button"
            onClick={() => setActiveView('studio')}
            className={`py-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeView === 'studio'
                ? 'border-blue-500 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Estudio
          </button>
          <button
            type="button"
            onClick={() => setActiveView('library')}
            className={`py-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeView === 'library'
                ? 'border-blue-500 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Grabaciones ({clips.length})
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          {activeView === 'studio' ? (
            <button
              type="button"
              disabled={isRecordingLocked}
              onClick={() => handleSelectScreenSource(captureMode)}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold text-white bg-white/8 hover:bg-white/14 border border-white/12 rounded-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Monitor className="w-3.5 h-3.5 text-blue-400" />
              <span>{screenStream ? 'Cambiar fuente' : 'Elegir pantalla'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveView('studio')}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Volver al estudio</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      {activeView === 'studio' ? (
        <main className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Left/Center: Live Monitor + Transport Bar */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0">
            <StudioStage
              canvasRef={canvasRef}
              canvasWidth={canvasWidth}
              canvasHeight={canvasHeight}
              hasScreenStream={Boolean(screenStream)}
              captureMode={captureMode}
              isEditingCrop={isEditingCrop}
              setIsEditingCrop={setIsEditingCrop}
              cropRegion={cropRegion}
              onChangeCrop={setCropRegion}
              webcam={webcam}
              onChangeWebcam={setWebcam}
              onSelectScreenSource={handleSelectScreenSource}
              onToggleWebcam={handleToggleWebcam}
              countdownValue={countdownValue}
              isRecordingOrPaused={isRecordingLocked}
              errorMessage={errorMessage}
              onDismissError={() => setErrorMessage(null)}
              isInIframe={isInIframe}
            />

            <TransportBar
              status={status}
              elapsedMs={elapsedMs}
              canvasWidth={canvasWidth}
              canvasHeight={canvasHeight}
              fps={fps}
              countdownEnabled={countdownEnabled}
              onToggleCountdown={() => setCountdownEnabled((v) => !v)}
              onStartRecording={handleStartRecording}
              onPauseRecording={handlePauseRecording}
              onResumeRecording={handleResumeRecording}
              onStopRecording={handleStopRecording}
              micEnabled={audio.micEnabled}
              onToggleMic={handleToggleMic}
              micLevel={micLevel}
              systemAudioEnabled={audio.systemAudioEnabled}
              hasSystemAudioTrack={hasSystemAudioTrack}
              onToggleSystemAudio={() =>
                setAudio((prev) => ({
                  ...prev,
                  systemAudioEnabled: !prev.systemAudioEnabled,
                }))
              }
              systemLevel={systemLevel}
              webcamEnabled={webcam.enabled}
              onToggleWebcam={handleToggleWebcam}
            />
          </div>

          {/* Right: Studio Inspector Controls */}
          <InspectorPanel
            captureMode={captureMode}
            onChangeCaptureMode={handleChangeCaptureMode}
            hasScreenStream={Boolean(screenStream)}
            onSelectScreenSource={handleSelectScreenSource}
            isEditingCrop={isEditingCrop}
            onToggleEditCrop={() => setIsEditingCrop((v) => !v)}
            cropRegion={cropRegion}
            onChangeCrop={setCropRegion}
            fps={fps}
            onChangeFps={setFps}
            resolutionPreset={resolutionPreset}
            onChangeResolutionPreset={setResolutionPreset}
            isRecordingLocked={isRecordingLocked}
            webcam={webcam}
            onChangeWebcam={setWebcam}
            onToggleWebcam={handleToggleWebcam}
            onSelectWebcamDevice={handleSelectWebcamDevice}
            cameraError={cameraError}
            isInIframe={isInIframe}
            videoDevices={videoDevices}
            audioDevices={audioDevices}
            onRefreshDevices={refreshDevices}
            audio={audio}
            onChangeAudio={setAudio}
            onToggleMic={handleToggleMic}
            onSelectMicDevice={handleSelectMicDevice}
            hasSystemAudioTrack={hasSystemAudioTrack}
            micLevel={micLevel}
            systemLevel={systemLevel}
          />
        </main>
      ) : (
        <ExportLibraryView
          clips={clips}
          selectedClipId={selectedClipId}
          onSelectClip={setSelectedClipId}
          onDeleteClip={handleDeleteClip}
          onRenameClip={handleRenameClip}
          onBackToStudio={() => setActiveView('studio')}
        />
      )}
    </div>
  );
}
