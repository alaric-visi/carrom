import { describe, expect, it, vi } from 'vitest';
import {
  createReporter,
  errorReport,
  scrubFrame,
  scrubText,
  type ReportContext,
} from './errorReport';

const CONTEXT: ReportContext = {
  origin: 'https://carrom.example.com',
  path: '/',
  release: 'abc123',
  ua: 'Mozilla/5.0 (Test)',
};

/** An error with this stack, as V8 writes it. */
function failure(message: string, frames: string[], name = 'TypeError'): Error {
  const error = new Error(message);
  error.name = name;
  error.stack = [`${name}: ${message}`, ...frames.map((frame) => `    at ${frame}`)].join('\n');
  return error;
}

describe('scrubbing', () => {
  it.each([
    ['No account for anna@example.com', 'No account for [email]'],
    ['Room 3f9a_Kq0-ZtR8mWb2LxP4c not found', 'Room [id] not found'],
    ['Bad token eyJhbGciOiJSUzI1NiIsImtpZCI6IjEifQ', 'Bad token [id]'],
    ['Code 042137 was wrong', 'Code [number] was wrong'],
    ['Fetching https://anna@example.com/x', 'Fetching https://[email]/x'],
    ['Stuck in commitPassiveMountOnFiber', 'Stuck in commitPassiveMountOnFiber'],
    ['Index 12345 out of range', 'Index 12345 out of range'],
  ])('%s → %s', (text, scrubbed) => {
    expect(scrubText(text, 500)).toBe(scrubbed);
  });

  it('cuts text to length', () => {
    expect(scrubText('x'.repeat(50), 10)).toBe('x'.repeat(10));
  });

  it('keeps a frame’s line and column, however long', () => {
    expect(scrubFrame('at f (/assets/index-abc.js:1:1234567)', 300)).toBe(
      'at f (/assets/index-abc.js:1:1234567)',
    );
  });
});

describe('a report', () => {
  it('says what failed and where, without the site’s address', () => {
    const error = failure("Cannot read properties of undefined (reading 'x')", [
      'drawBoard (https://carrom.example.com/assets/Scene-abc.js:1:2345)',
      'https://carrom.example.com/assets/index-def.js:3:44',
    ]);
    expect(errorReport('error', error, CONTEXT)).toEqual({
      kind: 'error',
      name: 'TypeError',
      message: "Cannot read properties of undefined (reading 'x')",
      stack: ['at drawBoard (/assets/Scene-abc.js:1:2345)', 'at /assets/index-def.js:3:44'],
      path: '/',
      release: 'abc123',
      ua: 'Mozilla/5.0 (Test)',
    });
  });

  it('reads Firefox and Safari stacks too', () => {
    const error = new Error('boom');
    error.stack = 'drawBoard@https://carrom.example.com/assets/a.js:1:2\n@debugger eval code:1:1\n';
    expect(errorReport('error', error, CONTEXT)?.stack).toEqual([
      'drawBoard@/assets/a.js:1:2',
      '@debugger eval code:1:1',
    ]);
  });

  it.each([
    ['a string', 'Network down', 'Network down'],
    ['an object', { status: 500 }, '{"status":500}'],
    ['undefined', undefined, 'undefined'],
  ])('describes %s that was thrown', (_, value, message) => {
    expect(errorReport('rejection', value, CONTEXT)).toMatchObject({
      kind: 'rejection',
      name: 'Error',
      message,
      stack: [],
    });
  });

  it('copes with what cannot be written as JSON', () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(errorReport('rejection', loop, CONTEXT)?.message).toBe('[object Object]');
  });

  it('keeps the player out of it', () => {
    const error = failure('Failed for anna@example.com in room 3f9a_Kq0-ZtR8mWb2LxP4c', [
      'f (https://carrom.example.com/assets/a.js:1:2)',
    ]);
    const report = errorReport('error', error, { ...CONTEXT, path: '/anna@example.com/' });
    expect(JSON.stringify(report)).not.toMatch(/anna|3f9a/);
  });

  it('holds only so much', () => {
    const frames = Array.from({ length: 50 }, (_, i) => `f${String(i)} (/a.js:1:${String(i)})`);
    const report = errorReport('error', failure('x'.repeat(2000), frames), {
      ...CONTEXT,
      ua: 'u'.repeat(1000),
    });
    expect(report?.message).toHaveLength(500);
    expect(report?.stack).toHaveLength(30);
    expect(report?.ua).toHaveLength(300);
  });

  it.each([
    ['other sites’ hidden errors', new Error('Script error.')],
    [
      'a harmless browser warning',
      new Error('ResizeObserver loop completed with undelivered notifications.'),
    ],
    [
      'a browser extension’s',
      failure('boom', ['inject (chrome-extension://abcdef/content.js:1:2)']),
    ],
  ])('is not made for %s', (_, error) => {
    expect(errorReport('error', error, CONTEXT)).toBeNull();
  });
});

describe('the reporter', () => {
  const setup = (enabled = true) => {
    const send = vi.fn<(body: string) => void>();
    const report = createReporter({ send, enabled: () => enabled, context: () => CONTEXT, max: 3 });
    return { send, report };
  };

  it('sends each report as JSON', () => {
    const { send, report } = setup();
    report('react', new Error('boom'));
    expect(send).toHaveBeenCalledOnce();
    expect(JSON.parse(send.mock.calls[0]?.[0] ?? '')).toMatchObject({
      kind: 'react',
      message: 'boom',
    });
  });

  it('sends the same error once, and only a few from one page', () => {
    const { send, report } = setup();
    for (let i = 0; i < 10; i++) report('error', new Error('boom'));
    expect(send).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 10; i++) report('error', new Error(`boom ${String(i)}`));
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('sends nothing when the player has turned reports off, or for noise', () => {
    const off = setup(false);
    off.report('error', new Error('boom'));
    expect(off.send).not.toHaveBeenCalled();
    const on = setup();
    on.report('error', new Error('Script error.'));
    expect(on.send).not.toHaveBeenCalled();
  });
});
