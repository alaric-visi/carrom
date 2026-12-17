import { describe, expect, it } from 'vitest';
import { createLogger, errorFields, silentLogger } from './log';

const at = new Date('2026-01-02T03:04:05.000Z');

describe('createLogger', () => {
  it('writes one JSON object per line', () => {
    const lines: string[] = [];
    const log = createLogger(
      'info',
      (line) => lines.push(line),
      () => at,
    );
    log.info('room.opened', { room: 'abc', rooms: 1 });
    expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
      {
        time: '2026-01-02T03:04:05.000Z',
        level: 'info',
        event: 'room.opened',
        room: 'abc',
        rooms: 1,
      },
    ]);
  });

  it('leaves out anything below its level', () => {
    const lines: string[] = [];
    const log = createLogger(
      'warn',
      (line) => lines.push(line),
      () => at,
    );
    log.debug('a');
    log.info('b');
    log.warn('c');
    log.error('d');
    expect(lines.map((line) => (JSON.parse(line) as { event: string }).event)).toEqual(['c', 'd']);
  });

  it('writes to standard output by default', () => {
    expect(() => {
      createLogger('error').debug('quiet');
    }).not.toThrow();
  });

  it('has a logger for tests that writes nothing', () => {
    expect(() => {
      silentLogger.error('nothing');
    }).not.toThrow();
  });
});

describe('errorFields', () => {
  it('keeps an error short: its message and the top of its stack', () => {
    const fields = errorFields(new Error('broke'));
    expect(fields.error).toBe('broke');
    expect(String(fields.stack).split(' | ').length).toBeLessThanOrEqual(6);
  });

  it('copes with things thrown that are not errors', () => {
    expect(errorFields('oops')).toEqual({ error: 'oops' });
  });
});
