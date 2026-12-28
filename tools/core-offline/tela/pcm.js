// PCM mono. A média ponderada das amostras converte a taxa do dispositivo
// para 16 kHz sem depender de MediaRecorder, codecs ou rede.
class CapturaPCM extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bloco = new Int16Array(2048);
    this.n = this.total = this.soma = this.peso = this.pico = 0;
    this.ativo = true;
    this.port.onmessage = () => this.terminar();
  }
  enviar() {
    if (!this.n) return;
    const pcm = this.bloco.slice(0, this.n);
    this.port.postMessage({ pcm, nivel: this.pico, total: this.total }, [pcm.buffer]);
    this.n = this.pico = 0;
  }
  terminar() {
    if (!this.ativo) return;
    this.ativo = false;
    this.enviar();
    this.port.postMessage({ fim: true });
  }
  process(entradas) {
    if (!this.ativo) return false;
    const canal = entradas[0]?.[0];
    if (!canal) return true;
    const intervalo = sampleRate / 16000;
    for (const v of canal) {
      let resto = 1;
      while (resto > 1e-8) {
        const peso = Math.min(resto, intervalo - this.peso);
        this.soma += v * peso;
        this.peso += peso;
        resto -= peso;
        if (this.peso >= intervalo - 1e-8) {
          const amostra = Math.max(-1, Math.min(1, this.soma / intervalo));
          this.bloco[this.n++] = Math.round(amostra * (amostra < 0 ? 32768 : 32767));
          this.pico = Math.max(this.pico, Math.abs(amostra));
          this.soma = this.peso = 0;
          this.total++;
          if (this.n === this.bloco.length) this.enviar();
          if (this.total === 480 * 16000) { this.terminar(); return false; }
        }
      }
    }
    return true;
  }
}
registerProcessor('captura-pcm', CapturaPCM);
