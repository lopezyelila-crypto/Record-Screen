import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

type ExportFormat = 'mp4' | 'webm' | 'mov' | 'mkv' | 'gif' | 'mp3' | 'wav';
type QualityPreset = 'high' | 'medium' | 'low';

const ALLOWED_FORMATS = new Set<ExportFormat>(['mp4', 'webm', 'mov', 'mkv', 'gif', 'mp3', 'wav']);

const MIME_BY_FORMAT: Record<ExportFormat, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
};

function sanitizeBaseName(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 64);
  return cleaned || 'captura-studio';
}

function buildFfmpegArgs(
  inputPath: string,
  outputPath: string,
  format: ExportFormat,
  quality: QualityPreset,
  fps: number,
): string[] {
  const crfH264 = quality === 'high' ? '18' : quality === 'medium' ? '23' : '28';
  const crfVp9 = quality === 'high' ? '24' : quality === 'medium' ? '30' : '36';
  const clampedFps = Math.min(60, Math.max(10, Math.round(fps) || 30));

  const commonPrefix = ['-y', '-fflags', '+genpts', '-i', inputPath];

  switch (format) {
    case 'mp4':
      return [
        ...commonPrefix,
        '-map',
        '0:v:0',
        '-map',
        '0:a?',
        '-r',
        String(clampedFps),
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        crfH264,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        quality === 'high' ? '192k' : '128k',
        '-movflags',
        '+faststart',
        outputPath,
      ];

    case 'mov':
      return [
        ...commonPrefix,
        '-map',
        '0:v:0',
        '-map',
        '0:a?',
        '-r',
        String(clampedFps),
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        crfH264,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        quality === 'high' ? '192k' : '128k',
        '-f',
        'mov',
        outputPath,
      ];

    case 'mkv':
      return [
        ...commonPrefix,
        '-map',
        '0:v:0',
        '-map',
        '0:a?',
        '-r',
        String(clampedFps),
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        crfH264,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        quality === 'high' ? '192k' : '128k',
        '-f',
        'matroska',
        outputPath,
      ];

    case 'webm':
      return [
        ...commonPrefix,
        '-map',
        '0:v:0',
        '-map',
        '0:a?',
        '-r',
        String(clampedFps),
        '-c:v',
        'libvpx-vp9',
        '-crf',
        crfVp9,
        '-b:v',
        '0',
        '-deadline',
        'realtime',
        '-cpu-used',
        '4',
        '-c:a',
        'libopus',
        '-b:a',
        '128k',
        outputPath,
      ];

    case 'gif': {
      const gifFps = quality === 'high' ? 15 : quality === 'medium' ? 12 : 8;
      const gifWidth = quality === 'high' ? 960 : quality === 'medium' ? 720 : 480;
      return [
        ...commonPrefix,
        '-vf',
        `fps=${gifFps},scale=${gifWidth}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=5`,
        '-loop',
        '0',
        outputPath,
      ];
    }

    case 'mp3':
      return [
        ...commonPrefix,
        '-vn',
        '-c:a',
        'libmp3lame',
        '-b:a',
        quality === 'high' ? '256k' : quality === 'medium' ? '192k' : '128k',
        outputPath,
      ];

    case 'wav':
      return [...commonPrefix, '-vn', '-c:a', 'pcm_s16le', outputPath];
  }
}

function cleanupFiles(paths: string[]): void {
  for (const filePath of paths) {
    fs.promises.unlink(filePath).catch(() => {});
  }
}

async function startServer(): Promise<void> {
  const app = express();

  app.use((_req: Request, res: Response, next) => {
    res.setHeader('Permissions-Policy', 'camera=*, microphone=*, display-capture=*');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, ffmpeg: true });
  });

  app.post('/api/export', async (req: Request, res: Response) => {
    const rawFormat = String(req.query.format || 'mp4').toLowerCase() as ExportFormat;
    if (!ALLOWED_FORMATS.has(rawFormat)) {
      res.status(400).json({ error: 'Formato de exportación no soportado.' });
      return;
    }

    const rawQuality = String(req.query.quality || 'high').toLowerCase();
    const quality: QualityPreset =
      rawQuality === 'low' || rawQuality === 'medium' ? rawQuality : 'high';
    const fps = Number(req.query.fps) || 30;
    const rawInputExt = String(req.query.inputExt || 'webm').toLowerCase();
    const inputExt = rawInputExt === 'mp4' ? 'mp4' : 'webm';
    const baseName = sanitizeBaseName(String(req.query.filename || 'captura-studio'));

    const jobId = crypto.randomUUID();
    const inputPath = path.join(os.tmpdir(), `captura-in-${jobId}.${inputExt}`);
    const outputPath = path.join(os.tmpdir(), `captura-out-${jobId}.${rawFormat}`);

    try {
      await new Promise<void>((resolve, reject) => {
        const writeStream = fs.createWriteStream(inputPath);
        req.pipe(writeStream);
        writeStream.on('finish', () => resolve());
        writeStream.on('error', reject);
        req.on('error', reject);
      });

      const stats = await fs.promises.stat(inputPath);
      if (stats.size === 0) {
        cleanupFiles([inputPath]);
        res.status(400).json({ error: 'El archivo de grabación recibido está vacío.' });
        return;
      }

      const args = buildFfmpegArgs(inputPath, outputPath, rawFormat, quality, fps);

      await new Promise<void>((resolve, reject) => {
        const proc = spawn('ffmpeg', args);
        let stderr = '';
        proc.stderr.on('data', (chunk: Buffer) => {
          stderr += chunk.toString();
          if (stderr.length > 4000) {
            stderr = stderr.slice(-4000);
          }
        });
        proc.on('error', (err) => reject(err));
        proc.on('close', (code) => {
          if (code === 0) {
            resolve();
          } else {
            const noAudio =
              (rawFormat === 'mp3' || rawFormat === 'wav') &&
              (stderr.includes('does not contain any stream') ||
                stderr.includes('Output file #0 does not contain any stream'));
            reject(
              new Error(
                noAudio
                  ? 'La grabación no contiene ninguna pista de audio para extraer.'
                  : `Error al transcodificar el video (código ${code}).`,
              ),
            );
          }
        });
      });

      const outStat = await fs.promises.stat(outputPath);
      res.setHeader('Content-Type', MIME_BY_FORMAT[rawFormat]);
      res.setHeader('Content-Length', String(outStat.size));
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${baseName}.${rawFormat}"`,
      );

      const readStream = fs.createReadStream(outputPath);
      readStream.on('close', () => cleanupFiles([inputPath, outputPath]));
      readStream.on('error', () => cleanupFiles([inputPath, outputPath]));
      readStream.pipe(res);
    } catch (error) {
      cleanupFiles([inputPath, outputPath]);
      const message =
        error instanceof Error ? error.message : 'Error interno durante la exportación.';
      if (!res.headersSent) {
        res.status(500).json({ error: message });
      }
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Captura Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
