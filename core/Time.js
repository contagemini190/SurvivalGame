/**
 * Módulo Core: Time
 * Responsável por medir deltaTime, tempo acumulado,
 * escala de tempo e sincronização de frames.
 */
export default class Time {
  constructor() {
    this.deltaTime = 0;
    this.elapsedTime = 0;
    this.scale = 1.0;
    this.lastFrame = 0;
    this.isRunning = false;
  }

  start() {
    this.isRunning = true;
    this.lastFrame = performance.now();
  }

  stop() {
    this.isRunning = false;
  }

  update(currentTime) {
    const delta = (currentTime - this.lastFrame) / 1000;
    this.lastFrame = currentTime;
    this.deltaTime = delta * this.scale;
    this.elapsedTime += this.deltaTime;
  }
}
