import { describe, expect, it, vi } from 'vitest';
import { createHaptics } from './haptics';

describe('haptics', () => {
  it('buzzes longer for harder shots', () => {
    const vibrate = vi.fn(() => true);
    const haptics = createHaptics(vibrate);
    haptics.shot(0);
    haptics.shot(1);
    expect(vibrate.mock.calls).toEqual([[12], [40]]);
  });

  it('buzzes when a piece is pocketed, but not for every knock', () => {
    const vibrate = vi.fn(() => true);
    const haptics = createHaptics(vibrate);
    haptics.play([{ type: 'collision', a: 'striker', b: 'c1', speed: 2 }]);
    expect(vibrate).not.toHaveBeenCalled();
    haptics.play([{ type: 'pocketed', id: 'c1' }]);
    expect(vibrate).toHaveBeenCalledOnce();
  });

  it('stays still when switched off or unsupported', () => {
    const vibrate = vi.fn(() => true);
    const haptics = createHaptics(vibrate);
    haptics.setEnabled(false);
    haptics.armed();
    expect(vibrate).not.toHaveBeenCalled();
    expect(() => {
      createHaptics(null).armed();
    }).not.toThrow();
  });

  it("uses the browser's vibration where there is one", async () => {
    const vibrate = vi.fn(() => true);
    vi.stubGlobal('navigator', { vibrate });
    vi.resetModules();
    const { haptics } = await import('./haptics');
    haptics.armed();
    expect(vibrate).toHaveBeenCalledWith(8);
    vi.unstubAllGlobals();
  });

  it('survives a browser that refuses to vibrate', () => {
    const haptics = createHaptics(() => {
      throw new Error('Not allowed');
    });
    expect(() => {
      haptics.shot(1);
    }).not.toThrow();
  });
});
