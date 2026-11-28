export class StudioAudioMixer {
  private ctx: AudioContext | null = null;
  private destination: MediaStreamAudioDestinationNode | null = null;

  private micSource: MediaStreamAudioSourceNode | null = null;
  private micGain: GainNode | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private micData: Uint8Array<ArrayBuffer> | null = null;

  private sysSource: MediaStreamAudioSourceNode | null = null;
  private sysGain: GainNode | null = null;
  private sysAnalyser: AnalyserNode | null = null;
  private sysData: Uint8Array<ArrayBuffer> | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.destination = this.ctx.createMediaStreamDestination();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMicStream(stream: MediaStream | null, enabled: boolean, volume: number): void {
    const ctx = this.ensureContext();
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {}
      this.micSource = null;
    }

    if (!stream || stream.getAudioTracks().length === 0) {
      this.micAnalyser = null;
      this.micGain = null;
      this.micData = null;
      return;
    }

    const audioOnlyStream = new MediaStream(stream.getAudioTracks());
    this.micSource = ctx.createMediaStreamSource(audioOnlyStream);
    this.micGain = ctx.createGain();
    this.micAnalyser = ctx.createAnalyser();
    this.micAnalyser.fftSize = 256;
    this.micData = new Uint8Array(new ArrayBuffer(this.micAnalyser.frequencyBinCount));

    this.micGain.gain.value = enabled ? volume : 0;

    this.micSource.connect(this.micGain);
    this.micGain.connect(this.micAnalyser);
    if (this.destination) {
      this.micGain.connect(this.destination);
    }
  }

  public setSystemStream(stream: MediaStream | null, enabled: boolean, volume: number): void {
    const ctx = this.ensureContext();
    if (this.sysSource) {
      try {
        this.sysSource.disconnect();
      } catch {}
      this.sysSource = null;
    }

    if (!stream || stream.getAudioTracks().length === 0) {
      this.sysAnalyser = null;
      this.sysGain = null;
      this.sysData = null;
      return;
    }

    const audioOnlyStream = new MediaStream(stream.getAudioTracks());
    this.sysSource = ctx.createMediaStreamSource(audioOnlyStream);
    this.sysGain = ctx.createGain();
    this.sysAnalyser = ctx.createAnalyser();
    this.sysAnalyser.fftSize = 256;
    this.sysData = new Uint8Array(new ArrayBuffer(this.sysAnalyser.frequencyBinCount));

    this.sysGain.gain.value = enabled ? volume : 0;

    this.sysSource.connect(this.sysGain);
    this.sysGain.connect(this.sysAnalyser);
    if (this.destination) {
      this.sysGain.connect(this.destination);
    }
  }

  public updateMicVolume(enabled: boolean, volume: number): void {
    if (this.micGain && this.ctx) {
      this.micGain.gain.setTargetAtTime(enabled ? volume : 0, this.ctx.currentTime, 0.02);
    }
  }

  public updateSystemVolume(enabled: boolean, volume: number): void {
    if (this.sysGain && this.ctx) {
      this.sysGain.gain.setTargetAtTime(enabled ? volume : 0, this.ctx.currentTime, 0.02);
    }
  }

  public getMicLevel(): number {
    return this.computeRms(this.micAnalyser, this.micData);
  }

  public getSystemLevel(): number {
    return this.computeRms(this.sysAnalyser, this.sysData);
  }

  private computeRms(
    analyser: AnalyserNode | null,
    buffer: Uint8Array<ArrayBuffer> | null,
  ): number {
    if (!analyser || !buffer) return 0;
    analyser.getByteTimeDomainData(buffer);
    let sum = 0;
    for (let i = 0; i < buffer.length; i++) {
      const normalized = (buffer[i] - 128) / 128;
      sum += normalized * normalized;
    }
    const rms = Math.sqrt(sum / buffer.length);
    return Math.min(1, rms * 2.8);
  }

  public getMixedAudioTracks(): MediaStreamTrack[] {
    if (!this.destination) return [];
    const hasMic = Boolean(this.micSource);
    const hasSys = Boolean(this.sysSource);
    if (!hasMic && !hasSys) return [];
    return this.destination.stream.getAudioTracks();
  }

  public dispose(): void {
    try {
      this.micSource?.disconnect();
      this.sysSource?.disconnect();
      this.ctx?.close();
    } catch {}
    this.ctx = null;
    this.destination = null;
  }
}
