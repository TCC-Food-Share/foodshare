import { normalizeText } from '../common/normalize-text';

export const PROHIBITED_CONTENT = 'PROHIBITED_CONTENT';

const KNOWN_TLDS = [
  'com',
  'net',
  'org',
  'br',
  'gov',
  'edu',
  'io',
  'co',
  'info',
  'biz',
  'xyz',
  'site',
  'online',
  'store',
  'shop',
  'app',
  'link',
  'ly',
  'tv',
  'gg',
];

const LINK_PATTERNS = [
  /[a-z][a-z0-9+.-]*:\/\//,
  /\bwww\.\S/,
  /[a-z0-9._+-]+@[a-z0-9-]+\.[a-z]{2,}/,
  new RegExp(`\\b(?:[a-z0-9-]+\\.)+(?:${KNOWN_TLDS.join('|')})(?![a-z0-9-])`),
  /\b[a-z0-9-]+\.[a-z]{2,}\/\S/,
];

export function containsLink(text: string): boolean {
  const normalized = normalizeText(text);
  return LINK_PATTERNS.some((pattern) => pattern.test(normalized));
}
