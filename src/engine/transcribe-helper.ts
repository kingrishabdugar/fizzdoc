// One extra thread for TinyASR: the same WebAssembly module on the shared memory, with its own stack.
// It takes a share of every step the speech worker hands out (see parallelFor there).
export interface HelperStart {
  module: WebAssembly.Module;
  memory: WebAssembly.Memory;
  /** step, tasks in it, next task, helpers finished, task, context */
  control: Int32Array;
  stack: number;
  tls: number;
}

self.onmessage = ({ data: { module, memory, control, stack, tls } }: MessageEvent<HelperStart>) => {
  const parallel_for = () => {
    throw new Error('nested parallel step');
  };
  const engine = new WebAssembly.Instance(module, { env: { memory, now: () => performance.now() / 1000, parallel_for } }).exports as any;
  engine.__stack_pointer.value = stack;
  engine.__wasm_init_tls(tls);
  self.postMessage('ready');
  for (let seen = 0; ; ) {
    // The next step usually comes within microseconds, so look a while before sleeping.
    for (let i = 0; Atomics.load(control, 0) === seen; i++) if (i > 2000) Atomics.wait(control, 0, seen);
    seen = Atomics.load(control, 0);
    const [, count, , , task, context] = control;
    for (let i; (i = Atomics.add(control, 2, 1)) < count; ) engine.tinyasr_web_task(task, context, i);
    Atomics.add(control, 3, 1);
    Atomics.notify(control, 3);
  }
};
