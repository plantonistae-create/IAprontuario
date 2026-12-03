// Synthetic audio stream only. Never request access to a physical microphone.
(() => {
  const get = async () => {
    const context = new (window.AudioContext || window.webkitAudioContext)();
    const destination = context.createMediaStreamDestination();
    const source = context.createOscillator();
    const gain = context.createGain();
    gain.gain.value = 0.003;
    source.connect(gain).connect(destination);
    source.start();
    void context.resume().catch(() => {});
    for (const track of destination.stream.getTracks()) {
      const stop = track.stop.bind(track);
      track.stop = () => {
        stop();
        try { source.stop(); } catch {}
        void context.close().catch(() => {});
      };
    }
    return destination.stream;
  };
  Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable:true, value:get });
})();
