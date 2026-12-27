// Runs on the browser's audio thread: gathers what the microphone hears into blocks and hands them to the page.
// A busy page gets its blocks late instead of losing them.
registerProcessor(
  'hear',
  class extends AudioWorkletProcessor {
    block = new Float32Array(4096);
    at = 0;
    process([[samples]]) {
      if (!samples) return true;
      this.block.set(samples, this.at);
      this.at += samples.length;
      if (this.at === this.block.length) {
        this.port.postMessage(this.block);
        this.at = 0;
      }
      return true;
    }
  },
);
