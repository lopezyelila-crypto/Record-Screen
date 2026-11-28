import type { ExportQuality } from '../types/studio';

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Pure client-side 16-bit PCM WAV encoder using Web Audio API.
 * Works 100% statically on GitHub Pages without a backend.
 */
export async function exportBlobToWavClient(blob: Blob): Promise<Blob> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();

  try {
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const numChannels = Math.min(2, audioBuffer.numberOfChannels || 1);
    const sampleRate = audioBuffer.sampleRate;
    const length = audioBuffer.length;
    const bytesPerSample = 2;
    const blockAlign = numChannels * bytesPerSample;
    const dataSize = length * blockAlign;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    writeAscii(view, 0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeAscii(view, 8, 'WAVE');
    writeAscii(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeAscii(view, 36, 'data');
    view.setUint32(40, dataSize, true);

    const channels: Float32Array[] = [];
    for (let c = 0; c < numChannels; c++) {
      channels.push(audioBuffer.getChannelData(c));
    }

    let offset = 44;
    for (let i = 0; i < length; i++) {
      for (let c = 0; c < numChannels; c++) {
        const sample = Math.max(-1, Math.min(1, channels[c][i]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
    }

    return new Blob([buffer], { type: 'audio/wav' });
  } finally {
    await ctx.close().catch(() => {});
  }
}

/**
 * Build a 256-color RGB 6-6-6 + grayscale palette for GIF89a quantization.
 */
function buildRgbPalette(): Uint8Array {
  const palette = new Uint8Array(256 * 3);
  let idx = 0;
  // 6x6x6 = 216 web-safe cube
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        palette[idx++] = Math.round((r * 255) / 5);
        palette[idx++] = Math.round((g * 255) / 5);
        palette[idx++] = Math.round((b * 255) / 5);
      }
    }
  }
  // Remaining 40 grayscale shades
  for (let i = 0; i < 40; i++) {
    const v = Math.round((i * 255) / 39);
    palette[idx++] = v;
    palette[idx++] = v;
    palette[idx++] = v;
  }
  return palette;
}

function mapRgbaToPalette(rgba: Uint8ClampedArray): Uint8Array {
  const count = rgba.length / 4;
  const indices = new Uint8Array(count);
  for (let i = 0, p = 0; i < count; i++, p += 4) {
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    const ri = Math.round((r * 5) / 255);
    const gi = Math.round((g * 5) / 255);
    const bi = Math.round((b * 5) / 255);
    indices[i] = ri * 36 + gi * 6 + bi;
  }
  return indices;
}

function lzwEncode(indices: Uint8Array, minCodeSize: number): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  const bytes: number[] = [];

  let curByte = 0;
  let curBits = 0;

  const writeBits = (code: number, bitCount: number) => {
    curByte |= code << curBits;
    curBits += bitCount;
    while (curBits >= 8) {
      bytes.push(curByte & 0xff);
      curByte >>= 8;
      curBits -= 8;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = endCode + 1;
  let dict = new Map<string, number>();

  const resetDict = () => {
    dict = new Map<string, number>();
    for (let i = 0; i < clearCode; i++) {
      dict.set(String(i), i);
    }
    codeSize = minCodeSize + 1;
    nextCode = endCode + 1;
  };

  resetDict();
  writeBits(clearCode, codeSize);

  let prefix = String(indices[0] ?? 0);
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const combined = `${prefix},${k}`;
    if (dict.has(combined)) {
      prefix = combined;
    } else {
      writeBits(dict.get(prefix)!, codeSize);
      if (nextCode < 4096) {
        dict.set(combined, nextCode++);
        if (nextCode > 1 << codeSize && codeSize < 12) {
          codeSize++;
        }
      } else {
        writeBits(clearCode, codeSize);
        resetDict();
      }
      prefix = String(k);
    }
  }

  writeBits(dict.get(prefix)!, codeSize);
  writeBits(endCode, codeSize);
  if (curBits > 0) {
    bytes.push(curByte & 0xff);
  }

  // Pack into GIF sub-blocks (max 255 bytes each)
  const out: number[] = [];
  for (let i = 0; i < bytes.length; i += 255) {
    const slice = bytes.slice(i, i + 255);
    out.push(slice.length, ...slice);
  }
  out.push(0); // block terminator
  return new Uint8Array(out);
}

/**
 * Pure client-side animated GIF89a encoder.
 */
export async function exportBlobToGifClient(
  blob: Blob,
  durationMs: number,
  quality: ExportQuality,
): Promise<Blob> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('No se pudo leer el video para generar el GIF.'));
    });

    const targetWidth = quality === 'high' ? 640 : quality === 'medium' ? 480 : 320;
    const aspect = video.videoWidth / Math.max(1, video.videoHeight);
    const width = Math.max(64, targetWidth);
    const height = Math.max(64, Math.round(width / aspect));

    const gifFps = quality === 'high' ? 10 : quality === 'medium' ? 8 : 6;
    const maxSec = Math.min(20, Math.max(0.5, (durationMs || video.duration * 1000) / 1000));
    const frameCount = Math.max(1, Math.min(180, Math.floor(maxSec * gifFps)));
    const delayCs = Math.round(100 / gifFps);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Contexto 2D no disponible.');

    const palette = buildRgbPalette();
    const parts: Uint8Array[] = [];

    // Header + Logical Screen Descriptor + Global Color Table
    const header = new Uint8Array(13 + 768 + 19);
    const enc = new TextEncoder();
    header.set(enc.encode('GIF89a'), 0);
    const dv = new DataView(header.buffer);
    dv.setUint16(6, width, true);
    dv.setUint16(8, height, true);
    header[10] = 0xf7; // Global color table flag + 8-bit color
    header[11] = 0;
    header[12] = 0;
    header.set(palette, 13);

    // Netscape 2.0 loop extension
    const netscapeOffset = 13 + 768;
    header[netscapeOffset] = 0x21;
    header[netscapeOffset + 1] = 0xff;
    header[netscapeOffset + 2] = 11;
    header.set(enc.encode('NETSCAPE2.0'), netscapeOffset + 3);
    header[netscapeOffset + 14] = 3;
    header[netscapeOffset + 15] = 1;
    header[netscapeOffset + 16] = 0;
    header[netscapeOffset + 17] = 0;
    header[netscapeOffset + 18] = 0;
    parts.push(header);

    for (let i = 0; i < frameCount; i++) {
      const targetTime = Math.min(maxSec - 0.02, i / gifFps);
      video.currentTime = Math.max(0, targetTime);
      await new Promise<void>((resolve) => {
        const onSeeked = () => {
          video.removeEventListener('seeked', onSeeked);
          resolve();
        };
        video.addEventListener('seeked', onSeeked);
      });

      ctx.drawImage(video, 0, 0, width, height);
      const imgData = ctx.getImageData(0, 0, width, height);
      const indices = mapRgbaToPalette(imgData.data);
      const compressed = lzwEncode(indices, 8);

      const frameMeta = new Uint8Array(19);
      const fdv = new DataView(frameMeta.buffer);
      // Graphic Control Extension
      frameMeta[0] = 0x21;
      frameMeta[1] = 0xf9;
      frameMeta[2] = 4;
      frameMeta[3] = 0x04;
      fdv.setUint16(4, delayCs, true);
      frameMeta[6] = 0;
      frameMeta[7] = 0;
      // Image Descriptor
      frameMeta[8] = 0x2c;
      fdv.setUint16(9, 0, true);
      fdv.setUint16(11, 0, true);
      fdv.setUint16(13, width, true);
      fdv.setUint16(15, height, true);
      frameMeta[17] = 0;
      frameMeta[18] = 8; // LZW min code size

      parts.push(frameMeta, compressed);
    }

    parts.push(new Uint8Array([0x3b])); // GIF trailer
    return new Blob(parts as unknown as BlobPart[], { type: 'image/gif' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function browserSupportsMime(mime: string): boolean {
  return typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime);
}

/**
 * Re-encode video client-side to WebM or MP4 when browser supports the target MediaRecorder codec.
 */
export async function transcodeVideoClient(
  blob: Blob,
  targetFormat: 'mp4' | 'webm',
  fps: number,
  quality: ExportQuality,
): Promise<Blob> {
  const candidates =
    targetFormat === 'mp4'
      ? ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4']
      : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

  const mime = candidates.find((m) => browserSupportsMime(m));
  if (!mime) {
    throw new Error(
      `Tu navegador no soporta conversión directa a ${targetFormat.toUpperCase()} sin servidor.`,
    );
  }

  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.src = url;
  video.playsInline = true;
  video.muted = false;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('Error al leer el video grabado.'));
    });

    const captureMethod =
      (video as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream ||
      (video as HTMLVideoElement & { mozCaptureStream?: () => MediaStream }).mozCaptureStream;

    if (!captureMethod) {
      throw new Error('Tu navegador no permite capturar el flujo de video para recodificar.');
    }

    const stream = captureMethod.call(video);
    const bitrate =
      quality === 'high' ? 5_000_000 : quality === 'medium' ? 2_500_000 : 1_200_000;
    const rec = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: bitrate,
    });
    const chunks: Blob[] = [];
    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<Blob>((resolve) => {
      rec.onstop = () => resolve(new Blob(chunks, { type: mime }));
    });

    video.currentTime = 0;
    rec.start(250);
    await video.play();

    await new Promise<void>((resolve) => {
      video.onended = () => resolve();
      // Safety timeout matching fps-adjusted duration
      const fallbackMs = Math.max(2000, Math.round((video.duration || 5) * 1000 + 1000));
      setTimeout(resolve, fallbackMs);
    });

    if (rec.state !== 'inactive') {
      rec.stop();
    }
    return await donePromise;
  } finally {
    video.pause();
    URL.revokeObjectURL(url);
    void fps;
  }
}
