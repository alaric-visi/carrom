import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import nodemailer from 'nodemailer';
import { CODE_MINUTES } from './accounts';
import type { Logger } from './log';

/** Sends the server's emails: sign-in codes, and warnings before unused accounts are removed. */
export interface Mailer {
  send(email: Email): Promise<void>;
}

export interface Email {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

/**
 * The email with a sign-in code. Plain text, with no links or images: nothing
 * to track, and nothing for a fake copy to point somewhere else.
 */
export const codeEmail = (to: string, code: string): Email => ({
  to,
  subject: `${code} is your Carrom sign-in code`,
  text: [
    `Your Carrom sign-in code is ${code}`,
    '',
    `Type it into the game to sign in. It works once, for ${String(CODE_MINUTES)} minutes.`,
    '',
    "If you didn't ask for it, someone typed your address by mistake: ignore this email,",
    'and no account is made.',
  ].join('\n'),
});

const longDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/**
 * The warning that an unused account will be removed, sent once, a month
 * before. Plain text with no links, like the code email.
 */
export const noticeEmail = (to: string, name: string, deleteOn: Date): Email => {
  const date = longDate.format(deleteOn);
  return {
    to,
    subject: `Your Carrom account will be deleted on ${date}`,
    text: [
      `You haven't played Carrom signed in as ${name} for a long time, so your account`,
      `will be deleted on ${date}, with everything kept about it: your name, rating,`,
      'record and this email address.',
      '',
      'To keep it, sign in to Carrom with this email address before then. That is all.',
      '',
      "If you're happy for it to go, there's nothing to do. You can make a new account",
      'whenever you like.',
    ].join('\n'),
  };
};

/**
 * Sends email through any SMTP service (Postmark, Amazon SES, Mailgun,
 * Resend, SendGrid, a company mail server…), given its address with the
 * login in it: smtps://user:password@smtp.example.com:465.
 */
export function smtpMailer(url: string, from: string): Mailer {
  const transport = nodemailer.createTransport(url);
  return {
    async send(email) {
      await transport.sendMail({ from, to: email.to, subject: email.subject, text: email.text });
    },
  };
}

/**
 * For development and tests, where no email is sent: the subject (with any
 * code) goes to the server's log, and with `dir`, each email is also written
 * there as a JSON file, for the end-to-end tests to read. Never used in
 * production.
 */
export function devMailer(log: Logger, dir: string | null): Mailer {
  let sent = 0;
  return {
    async send(email) {
      log.info('mail.dev', { subject: email.subject });
      if (!dir) return;
      await mkdir(dir, { recursive: true });
      sent++;
      const file = `${String(Date.now())}-${String(process.pid)}-${String(sent)}.json`;
      await writeFile(join(dir, file), JSON.stringify(email));
    },
  };
}
