import type { AiWorkerRequest, AiWorkerResponse } from './ai.worker';
import { chooseShot, type AiRequest } from './search';
import type { AiShot } from './trial';

export interface AiClient {
  /** Asks for the computer's shot. Resolves with null if cancelled first. */
  choose(request: AiRequest): Promise<AiShot | null>;
  /** Drops any question still being thought about; its answer is ignored. */
  cancel(): void;
  /** Cancels, and shuts the worker down. */
  dispose(): void;
}

/**
 * Runs the AI in a Web Worker, started on first use. Where workers aren't
 * available it thinks on the main thread instead, after a short pause.
 */
export function createAiClient(): AiClient {
  let worker: Worker | null = null;
  let nextId = 0;
  const waiting = new Map<number, (shot: AiShot | null) => void>();

  const startWorker = (): Worker | null => {
    if (worker || typeof Worker === 'undefined') return worker;
    worker = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<AiWorkerResponse>) => {
      waiting.get(data.id)?.(data.shot);
      waiting.delete(data.id);
    };
    return worker;
  };

  const cancel = () => {
    for (const resolve of waiting.values()) resolve(null);
    waiting.clear();
  };

  return {
    choose: (request) =>
      new Promise((resolve) => {
        const id = ++nextId;
        waiting.set(id, resolve);
        const thread = startWorker();
        if (thread) {
          const message: AiWorkerRequest = { ...request, id };
          thread.postMessage(message);
          return;
        }
        setTimeout(() => {
          if (waiting.delete(id)) resolve(chooseShot(request));
        }, 0);
      }),
    cancel,
    dispose: () => {
      cancel();
      worker?.terminate();
      worker = null;
    },
  };
}
