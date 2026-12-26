// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A timer waits for a listener that has stopped reading, and the mat's computer with it. So if this
 * program ever hangs it must die: then the system closes its connections and the timers go on. This
 * file starts a thread that watches the main one; the same file is that thread.
 */
import { isMainThread, Worker, workerData } from "node:worker_threads";

const LOOK_MS = 1_000;
const LOOKS = 5;

/** Returns the way to stop watching. */
export function watch(): () => void {
  const beat = new Int32Array(new SharedArrayBuffer(4));
  const timer = setInterval(() => Atomics.add(beat, 0, 1), LOOK_MS / 2);
  const worker = new Worker(new URL(import.meta.url), { workerData: { watched: beat } });
  worker.unref();
  return () => {
    clearInterval(timer);
    void worker.terminate();
  };
}

const watched = isMainThread ? undefined : (workerData as { watched?: Int32Array<SharedArrayBuffer> } | null)?.watched;
if (watched !== undefined) {
  const never = new Int32Array(new SharedArrayBuffer(4));
  // Counts its own looks, not the time: a computer that has slept is not a program that hangs.
  for (let last = -1, same = 0; same < LOOKS; ) {
    Atomics.wait(never, 0, 0, LOOK_MS);
    const now = Atomics.load(watched, 0);
    same = now === last ? same + 1 : 0;
    last = now;
  }
  process.kill(process.pid, "SIGKILL");
}
