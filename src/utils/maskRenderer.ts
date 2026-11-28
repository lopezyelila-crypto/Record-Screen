import type { MaskShape, WebcamConfig } from '../types/studio';

function tracePolygonPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  sides: number,
  rotationDeg: number,
): void {
  const count = Math.max(3, Math.min(16, Math.round(sides)));
  const startAngle = ((rotationDeg - 90) * Math.PI) / 180;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const angle = startAngle + (i * 2 * Math.PI) / count;
    const px = cx + rx * Math.cos(angle);
    const py = cy + ry * Math.sin(angle);
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
}

function traceStarPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  points: number,
  innerRatio: number,
  rotationDeg: number,
): void {
  const spikes = Math.max(4, Math.min(12, Math.round(points)));
  const startAngle = ((rotationDeg - 90) * Math.PI) / 180;
  const step = Math.PI / spikes;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const isOuter = i % 2 === 0;
    const scale = isOuter ? 1 : innerRatio;
    const angle = startAngle + i * step;
    const px = cx + rx * scale * Math.cos(angle);
    const py = cy + ry * scale * Math.sin(angle);
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
}

function traceRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  width: number,
  height: number,
  radiusPct: number,
): void {
  const minSide = Math.min(width, height);
  const r = Math.min(minSide / 2, (Math.max(0, Math.min(50, radiusPct)) / 100) * minSide);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(left, top, width, height, r);
  } else {
    ctx.moveTo(left + r, top);
    ctx.lineTo(left + width - r, top);
    ctx.quadraticCurveTo(left + width, top, left + width, top + r);
    ctx.lineTo(left + width, top + height - r);
    ctx.quadraticCurveTo(left + width, top + height, left + width - r, top + height);
    ctx.lineTo(left + r, top + height);
    ctx.quadraticCurveTo(left, top + height, left, top + height - r);
    ctx.lineTo(left, top + r);
    ctx.quadraticCurveTo(left, top, left + r, top);
    ctx.closePath();
  }
}

export function traceMaskPath(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  width: number,
  height: number,
  config: Pick<
    WebcamConfig,
    'maskShape' | 'cornerRadius' | 'polygonSides' | 'polygonRotation' | 'starInnerRatio'
  >,
): void {
  const cx = left + width / 2;
  const cy = top + height / 2;
  const rx = width / 2;
  const ry = height / 2;

  switch (config.maskShape) {
    case 'circle':
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.closePath();
      break;
    case 'rect':
      traceRoundedRectPath(ctx, left, top, width, height, config.cornerRadius);
      break;
    case 'diamond':
      tracePolygonPath(ctx, cx, cy, rx, ry, 4, config.polygonRotation);
      break;
    case 'hexagon':
      tracePolygonPath(ctx, cx, cy, rx, ry, 6, config.polygonRotation);
      break;
    case 'octagon':
      tracePolygonPath(ctx, cx, cy, rx, ry, 8, 22.5 + config.polygonRotation);
      break;
    case 'star':
      traceStarPath(
        ctx,
        cx,
        cy,
        rx,
        ry,
        5,
        config.starInnerRatio || 0.48,
        config.polygonRotation,
      );
      break;
    case 'custom':
      tracePolygonPath(
        ctx,
        cx,
        cy,
        rx,
        ry,
        config.polygonSides,
        config.polygonRotation,
      );
      break;
  }
}

export function drawWebcamWithMask(
  ctx: CanvasRenderingContext2D,
  videoEl: HTMLVideoElement,
  canvasWidth: number,
  canvasHeight: number,
  webcam: WebcamConfig,
): void {
  if (!webcam.enabled || videoEl.readyState < 2 || videoEl.videoWidth === 0) {
    return;
  }

  const drawW = Math.max(40, webcam.width * canvasWidth);
  const drawH = Math.max(40, webcam.height * canvasHeight);
  const left = webcam.x * canvasWidth - drawW / 2;
  const top = webcam.y * canvasHeight - drawH / 2;

  // Cover-fit source video into target bounding box so face is never stretched
  const srcW = videoEl.videoWidth;
  const srcH = videoEl.videoHeight;
  const srcAspect = srcW / srcH;
  const dstAspect = drawW / drawH;

  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;

  if (srcAspect > dstAspect) {
    sw = srcH * dstAspect;
    sx = (srcW - sw) / 2;
  } else if (srcAspect < dstAspect) {
    sh = srcW / dstAspect;
    sy = (srcH - sh) / 2;
  }

  ctx.save();
  ctx.globalAlpha = Math.max(0.05, Math.min(1, webcam.opacity));

  // Subtle ambient shadow behind mask
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = Math.max(12, canvasWidth * 0.012);
  ctx.shadowOffsetY = Math.max(4, canvasHeight * 0.005);
  traceMaskPath(ctx, left, top, drawW, drawH, webcam);
  ctx.fillStyle = '#000000';
  ctx.fill();
  ctx.restore();

  // Clip to mask shape and draw camera video
  ctx.save();
  traceMaskPath(ctx, left, top, drawW, drawH, webcam);
  ctx.clip();

  if (webcam.mirror) {
    ctx.translate(left + drawW, top);
    ctx.scale(-1, 1);
    ctx.drawImage(videoEl, sx, sy, sw, sh, 0, 0, drawW, drawH);
  } else {
    ctx.drawImage(videoEl, sx, sy, sw, sh, left, top, drawW, drawH);
  }
  ctx.restore();

  // Optional crisp border along mask perimeter
  if (webcam.borderWidth > 0) {
    const scaleFactor = canvasHeight / 1080;
    const strokePx = Math.max(1.5, webcam.borderWidth * scaleFactor);
    traceMaskPath(ctx, left, top, drawW, drawH, webcam);
    ctx.lineWidth = strokePx;
    ctx.strokeStyle = webcam.borderColor;
    ctx.stroke();
  }

  ctx.restore();
}

export const MASK_PRESETS: Array<{ id: MaskShape; label: string }> = [
  { id: 'circle', label: 'Circular' },
  { id: 'rect', label: 'Cuadrado' },
  { id: 'hexagon', label: 'Hexágono' },
  { id: 'octagon', label: 'Octágono' },
  { id: 'diamond', label: 'Rombo' },
  { id: 'star', label: 'Estrella' },
  { id: 'custom', label: 'Polígono' },
];
