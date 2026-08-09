/**
 * Som curto de impacto do soco, gerado no AudioContext para não depender de
 * outro arquivo de áudio.
 */
export default class PlayerPunchSound {
  constructor(player) {
    this.player = player;
    this.context = null;
    this.buffer = null;
  }

  init() {
    const app = this.player.engine && this.player.engine.app;
    this.context = app && app.soundManager && app.soundManager.context;
    if (!this.context && app && app.getSoundManager) {
      this.context = app.getSoundManager().context;
    }
    if (!this.context) return;

    const sampleRate = 44100;
    const duration = 0.16;
    const samples = Math.floor(sampleRate * duration);
    this.buffer = this.context.createBuffer(1, samples, sampleRate);
    const data = this.buffer.getChannelData(0);

    for (let i = 0; i < samples; i++) {
      const t = i / sampleRate;
      const envelope = Math.pow(1 - t / duration, 3);
      const thump = Math.sin(2 * Math.PI * (115 - 65 * t / duration) * t);
      const click = (Math.random() * 2 - 1) * Math.exp(-42 * t);
      data[i] = (thump * 0.8 + click * 0.35) * envelope;
    }
  }

  play() {
    if (!this.context || !this.buffer) return;
    if (this.context.state === 'suspended' && this.context.resume) {
      this.context.resume().catch(() => {});
    }

    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = this.buffer;
    gain.gain.value = 0.7;
    source.connect(gain);
    gain.connect(this.context.destination);
    source.start();
  }
}
