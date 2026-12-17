import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** A room code: 128 random bits, so codes can't be guessed or worked through. */
export const newRoomCode = (): string => randomBytes(16).toString('base64url');

/** A seat token: 256 random bits that prove which player a connection is. */
export const newSeatToken = (): string => randomBytes(32).toString('base64url');

/** Compares two tokens in constant time, so timing reveals nothing about a token. */
export function sameToken(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** A short, one-way name for a room in logs. The code itself would let a reader join. */
export const logName = (code: string): string =>
  createHash('sha256').update(code).digest('hex').slice(0, 10);

/** A random number from 0 to 1 from the operating system, for the toss. */
export const secureRandom = (): number => randomBytes(4).readUInt32BE(0) / 2 ** 32;
