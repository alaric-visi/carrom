/// <reference lib="webworker" />
import { chooseShot, type AiRequest } from './search';
import type { AiShot } from './trial';

export interface AiWorkerRequest extends AiRequest {
  readonly id: number;
}

export interface AiWorkerResponse {
  readonly id: number;
  readonly shot: AiShot;
}

// The computer's thinking runs here, off the main thread, so play never stutters.
const scope = self as unknown as DedicatedWorkerGlobalScope;
scope.onmessage = (event: MessageEvent<AiWorkerRequest>) => {
  const { id, ...request } = event.data;
  const response: AiWorkerResponse = { id, shot: chooseShot(request) };
  scope.postMessage(response);
};
