import { describe, expect, it, vi } from 'vitest';
import { announce, onAnnounce } from './announcer';

describe('announce', () => {
  it('passes each message to every listener until it stops listening', () => {
    const heard = vi.fn();
    const stop = onAnnounce(heard);
    announce('Your turn');
    stop();
    announce('Not heard');
    expect(heard.mock.calls).toEqual([['Your turn']]);
  });
});
