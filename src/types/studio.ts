export type CaptureMode = 'monitor' | 'window' | 'browser' | 'custom';

export type ResolutionPreset = 'source' | '1080p' | '720p' | 'vertical';

export type FpsOption = 15 | 24 | 30 | 60;

export type MaskShape =
  | 'circle'
  | 'rect'
  | 'diamond'
  | 'hexagon'
  | 'octagon'
  | 'star'
  | 'custom';

export interface CropRegion {
  /** Normalized 0..1 relative to source video dimensions */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WebcamConfig {
  enabled: boolean;
  deviceId: string;
  /** Normalized 0..1 center X on output canvas */
  x: number;
  /** Normalized 0..1 center Y on output canvas */
  y: number;
  /** Normalized 0..1 width relative to canvas width */
  width: number;
  /** Normalized 0..1 height relative to canvas height */
  height: number;
  /** Keep 1:1 or camera aspect ratio when resizing */
  lockAspect: boolean;
  /** Opacity 0.1..1.0 */
  opacity: number;
  /** Mask shape */
  maskShape: MaskShape;
  /** Corner roundness 0..50 (%) for 'rect' mask */
  cornerRadius: number;
  /** Number of sides 3..12 for 'custom' polygon */
  polygonSides: number;
  /** Rotation in degrees 0..360 for polygonal masks */
  polygonRotation: number;
  /** Star inner radius ratio 0.25..0.75 */
  starInnerRatio: number;
  /** Mirror horizontally */
  mirror: boolean;
  /** Border thickness in px (at 1080p scale) */
  borderWidth: number;
  /** Border color hex */
  borderColor: string;
}

export interface AudioConfig {
  micEnabled: boolean;
  micDeviceId: string;
  micVolume: number; // 0..1.5
  systemAudioEnabled: boolean;
  systemAudioVolume: number; // 0..1.5
}

export type RecordingStatus = 'idle' | 'countdown' | 'recording' | 'paused';

export type ExportFormat = 'mp4' | 'webm' | 'mov' | 'mkv' | 'gif' | 'mp3' | 'wav';

export type ExportQuality = 'high' | 'medium' | 'low';

export interface RecordedClip {
  id: string;
  name: string;
  blob: Blob;
  url: string;
  mimeType: string;
  durationMs: number;
  sizeBytes: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  createdAt: number;
}
