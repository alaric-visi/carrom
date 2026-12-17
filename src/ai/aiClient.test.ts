import { describe, expect, it } from 'vitest';
import { BASELINE_Z } from '../game/constants';
import { createWorld } from '../game/physics/world';
import { createBoardState } from '../game/rules/board';
import { createAiClient } from './aiClient';

// Node has no Web Workers, so these run the client's main-thread fallback.
const request = () => ({
  world: createWorld([{ id: 'inner-0', x: 0.5, z: -0.5 }], { x: 0, z: BASELINE_Z }),
  board: createBoardState(),
  difficulty: 'easy' as const,
  seed: 1,
});

describe('the AI client', () => {
  it('answers with a shot', async () => {
    const shot = await createAiClient().choose(request());
    expect(shot?.power).toBeGreaterThan(0);
  });

  it('answers null to a question cancelled before it was answered', async () => {
    const client = createAiClient();
    const answer = client.choose(request());
    client.cancel();
    expect(await answer).toBeNull();
  });

  it('can be shut down, cancelling what it was asked', async () => {
    const client = createAiClient();
    const answer = client.choose(request());
    client.dispose();
    expect(await answer).toBeNull();
  });
});
