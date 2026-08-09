/**
 * Módulo Player: PlayerFootsteps
 * Sons de passos do jogador, gerados proceduralmente (WAV em memória via Web
 * Audio) — não depende de arquivo de áudio. Alterna volume/pitch pelo modo de
 * locomoção (sneak < walk < run) e cadência pela velocidade real.
 *
 * Usa o AudioContext compartilhado do PlayCanvas diretamente para evitar
 * falhas de carregamento de Blob/object URL em alguns navegadores.
 */

// Gera um WAV de passada curta (ruído filtrado + "tump" grave) como Uint8Array.
function makeStepWav(sampleRate, duration) {
  const numSamples = Math.round(sampleRate * duration);
  const data = new Int16Array(numSamples);
  let noise = 0;
  const alpha = 0.14;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    // Envelope de decaimento (passo curto e seco).
    const env = Math.pow(1 - t / duration, 2.4);
    // Ruído branco lowpass (textura de pisada).
    const white = Math.random() * 2 - 1;
    noise += alpha * (white - noise);
    // Tump grave que dá peso à pisada.
    const thump = Math.sin(2 * Math.PI * 62 * t) * Math.exp(-9 * t);
    const v = (noise * 0.65 + thump * 1.9) * env;
    data[i] = Math.round(Math.max(-1, Math.min(1, v)) * 32767);
  }
  return data;
}

// Converte os samples em um WAV PCM 16-bit mono (cabeçalho RCA + dados).
function buildWavBytes(sampleRate, samples) {
  const numSamples = samples.length;
  const bytesPerSample = 2;
  const dataSize = numSamples * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);              // subchunk1Size (PCM)
  view.setUint16(20, 1, true);               // audioFormat (PCM)
  view.setUint16(22, 1, true);               // numChannels (mono)
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true); // byteRate
  view.setUint16(32, bytesPerSample, true);  // blockAlign
  view.setUint16(34, 16, true);              // bitsPerSample
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    view.setInt16(offset, samples[i], true);
    offset += 2;
  }
  return new Uint8Array(buffer);
}

const STEP_DURATION = 0.16;

export default class PlayerFootsteps {
  constructor(player) {
    this.player = player;
    this.app = player.engine && player.engine.app;
    this.stepTimer = 0;
    this.stepPitch = 1;
    this.ready = false;
    this.loaded = false;
    this.context = null;
    this.buffer = null;
  }

  // Gera um AudioBuffer procedural no contexto de áudio do PlayCanvas.
  init() {
    if (!this.app || this.ready) return;
    this.context = this.app.soundManager && this.app.soundManager.context;
    if (!this.context && this.app.getSoundManager) {
      this.context = this.app.getSoundManager().context;
    }
    if (!this.context) return;

    const sampleRate = 44100;
    const samples = makeStepWav(sampleRate, STEP_DURATION);
    this.buffer = this.context.createBuffer(1, samples.length, sampleRate);
    const channel = this.buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) channel[i] = samples[i] / 32768;
    this.loaded = true;
    this.ready = true;
  }

  // Atualiza a cadência do passo e dispara o som quando o pé toca o chão.
  // `move` vem do PlayerMovement ({ moving, running, ducking, speed }).
  update(dt, move) {
    if (!this.loaded || !move || !move.moving) {
      this.stepTimer = 0;
      return;
    }

    const ducking = !!move.ducking;
    const running = !!move.running;
    // Cadência (s entre passos): correr acelera, agachar desacelera.
    const interval = running ? 0.34 : ducking ? 0.62 : 0.48;

    this.stepTimer -= dt;
    if (this.stepTimer > 0) return;
    this.stepTimer = interval;

    // Alterna leve variação de pitch entre os pés (evita ciclo monótono).
    const pitchJitter = 0.94 + Math.random() * 0.12;
    const pitch = pitchJitter * (running ? 1.12 : ducking ? 0.9 : 1);
    const volume = running ? 0.4 : ducking ? 0.16 : 0.3;
    this.playStep(pitch, volume);
  }

  playStep(pitch, volume) {
    if (!this.context || !this.buffer) return;
    if (this.context.state === 'suspended' && this.context.resume) {
      this.context.resume().catch(() => {});
    }
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = this.buffer;
    source.playbackRate.value = pitch;
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(this.context.destination);
    source.start();
  }
}
