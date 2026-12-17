import { en, type Catalogue, type MessageKey } from './en';
import { format, type Params } from './format';

export type { MessageKey } from './en';

/**
 * The language the game is shown in. Only English exists so far. To add one:
 * copy en.ts to, say, hi.ts, translate the values (keep the keys and the
 * {arguments}), add it to CATALOGUES, and pick the locale from
 * `navigator.languages` or a setting.
 */
const CATALOGUES: Readonly<Record<string, Partial<Catalogue>>> = { en };

let locale = 'en';
let messages: Partial<Catalogue> = en;

/**
 * A development aid: with `?pseudo` on the URL (dev builds only), every
 * message is accented and bracketed, so any text that skipped the catalogue
 * stands out, and longer languages' overflow shows up.
 */
const pseudo =
  import.meta.env.DEV &&
  typeof location !== 'undefined' &&
  new URLSearchParams(location.search).has('pseudo');

const ACCENTS: Readonly<Record<string, string>> = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' };
/** Text as the pseudo-locale shows it: still readable, but plainly not from the source. */
export const pseudoLocalise = (text: string): string =>
  `[${text.replace(/[aeiou]/g, (vowel) => ACCENTS[vowel] ?? vowel)} ···]`;

/** Switches language. Unknown locales fall back to English. */
export function setLocale(next: string): void {
  const catalogue = CATALOGUES[next];
  locale = catalogue ? next : 'en';
  messages = catalogue ?? en;
  if (typeof document !== 'undefined') document.documentElement.lang = locale;
}

/** A message in the current language, with its arguments filled in. Missing translations fall back to English. */
export function t(key: MessageKey, params?: Params): string {
  const text = format(messages[key] ?? en[key], params, locale);
  return pseudo ? pseudoLocalise(text) : text;
}
