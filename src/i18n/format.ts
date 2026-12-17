/**
 * A small subset of ICU MessageFormat, the syntax translators and tools such
 * as Crowdin and FormatJS use, so the catalogues can move to a full library
 * later without being rewritten:
 *
 *   {name}                                          a value
 *   {count, plural, =0 {none} one {# coin} other {# coins}}   CLDR plural categories
 *   {who, select, you {Your} other {{who}'s}}       a choice by value
 *
 * `#` inside a plural is the number, formatted for the locale. Apostrophes are
 * plain text (ICU's quoting rules aren't supported, and aren't needed here).
 */

export type Params = Readonly<Record<string, string | number>>;

/** The index of the brace that closes the one at `open`. */
function closing(pattern: string, open: number): number {
  let depth = 0;
  for (let i = open; i < pattern.length; i++) {
    if (pattern[i] === '{') depth++;
    else if (pattern[i] === '}' && --depth === 0) return i;
  }
  throw new Error(`Unclosed brace in message: ${pattern}`);
}

/** The `key {message}` pairs of a plural or select argument. */
function options(body: string): Map<string, string> {
  const found = new Map<string, string>();
  let i = 0;
  while (i < body.length) {
    const open = body.indexOf('{', i);
    if (open === -1) break;
    const key = body.slice(i, open).trim();
    const close = closing(body, open);
    found.set(key, body.slice(open + 1, close));
    i = close + 1;
  }
  return found;
}

function argument(inner: string, params: Params, locale: string): string {
  const [name = '', kind, ...rest] = inner.split(',');
  const key = name.trim();
  const value = params[key];
  if (kind === undefined) {
    if (value === undefined) throw new Error(`Missing value for {${key}}`);
    return typeof value === 'number' ? new Intl.NumberFormat(locale).format(value) : value;
  }
  const choices = options(rest.join(','));
  const pick = (choice: string | undefined) => {
    const message = choice ?? choices.get('other');
    if (message === undefined) throw new Error(`No "other" case for {${key}}`);
    return message;
  };
  if (kind.trim() === 'plural') {
    if (typeof value !== 'number') throw new Error(`{${key}} must be a number`);
    const exact = choices.get(`=${String(value)}`);
    const message = exact ?? pick(choices.get(new Intl.PluralRules(locale).select(value)));
    const number = new Intl.NumberFormat(locale).format(value);
    return format(message.replaceAll('#', number), params, locale);
  }
  if (kind.trim() === 'select') return format(pick(choices.get(String(value))), params, locale);
  throw new Error(`Unknown argument type "${kind.trim()}" in {${inner}}`);
}

/** The message with its arguments filled in. Throws on a malformed message or a missing value. */
export function format(pattern: string, params: Params = {}, locale = 'en'): string {
  let result = '';
  let i = 0;
  while (i < pattern.length) {
    const open = pattern.indexOf('{', i);
    if (open === -1) return result + pattern.slice(i);
    const close = closing(pattern, open);
    result += pattern.slice(i, open) + argument(pattern.slice(open + 1, close), params, locale);
    i = close + 1;
  }
  return result;
}
