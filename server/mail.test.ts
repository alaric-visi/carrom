import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { codeEmail, devMailer, noticeEmail, smtpMailer } from './mail';
import type { Logger } from './log';

const sendMail = vi.fn<(message: unknown) => Promise<void>>(() => Promise.resolve());
const createTransport = vi.fn<(url: string) => { sendMail: typeof sendMail }>(() => ({
  sendMail,
}));
vi.mock('nodemailer', () => ({
  default: { createTransport: (url: string) => createTransport(url) },
}));

const logger = () => {
  const lines: [string, Record<string, unknown> | undefined][] = [];
  const log: Logger = {
    debug: () => undefined,
    info: (event, fields) => lines.push([event, fields]),
    warn: () => undefined,
    error: () => undefined,
  };
  return { log, lines };
};

let dir: string | null = null;
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = null;
});

describe('the sign-in email', () => {
  it('gives the code in the subject and the text, with no links', () => {
    const email = codeEmail('anna@example.com', '042137');
    expect(email.to).toBe('anna@example.com');
    expect(email.subject).toBe('042137 is your Carrom sign-in code');
    expect(email.text).toContain('042137');
    expect(email.text).toContain('10 minutes');
    expect(email.text).not.toMatch(/https?:/);
  });
});

describe('the warning before an unused account is removed', () => {
  it('says when, what goes, and how to keep it, with no links', () => {
    const email = noticeEmail(
      'anna@example.com',
      'Brisk Heron 42',
      new Date(Date.UTC(2027, 0, 16, 9)),
    );
    expect(email.to).toBe('anna@example.com');
    expect(email.subject).toBe('Your Carrom account will be deleted on 16 January 2027');
    expect(email.text).toContain('Brisk Heron 42');
    expect(email.text).toContain('sign in to Carrom with this email address before then');
    expect(email.text).not.toMatch(/https?:/);
  });
});

describe('sending', () => {
  it('sends through the SMTP service it is given', async () => {
    const mailer = smtpMailer(
      'smtps://user:secret@smtp.example.com:465',
      'Carrom <play@example.com>',
    );
    await mailer.send(codeEmail('anna@example.com', '042137'));
    expect(createTransport).toHaveBeenCalledWith('smtps://user:secret@smtp.example.com:465');
    expect(sendMail).toHaveBeenCalledWith({
      from: 'Carrom <play@example.com>',
      to: 'anna@example.com',
      subject: '042137 is your Carrom sign-in code',
      text: expect.stringContaining('042137') as unknown,
    });
  });

  it('in development, logs the code without the address, and can keep each email as a file', async () => {
    dir = await mkdtemp(join(tmpdir(), 'carrom-mail-'));
    const { log, lines } = logger();
    await devMailer(log, dir).send(codeEmail('anna@example.com', '042137'));
    expect(lines).toEqual([['mail.dev', { subject: '042137 is your Carrom sign-in code' }]]);
    expect(JSON.stringify(lines)).not.toContain('anna@');
    const [file] = await readdir(dir);
    const email = JSON.parse(await readFile(join(dir, file ?? ''), 'utf8')) as unknown;
    expect(email).toEqual(codeEmail('anna@example.com', '042137'));
  });

  it('in development without a folder, only logs', async () => {
    const { log, lines } = logger();
    await devMailer(log, null).send(codeEmail('anna@example.com', '042137'));
    expect(lines).toHaveLength(1);
  });
});
