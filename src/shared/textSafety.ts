export const PLAYFUL_BANTER_PRESETS: ReadonlyArray<{ label: string; text: string }> = [
  { label: '🐟 Swam past', text: "Swam right past it, didn't you? 🐟" },
  { label: '😈 Spicier spot', text: 'Moved your stash somewhere way spicier 😈' },
  { label: '📡 Sonar test', text: "Bet your sonar can't spot where I tucked it now 📡" },
  { label: '✈️ Check wrecks', text: 'Good luck spotting it without a submarine 🚢' },
  { label: '👀 Too easy', text: 'Cracked your hiding spot! Try finding mine now 👀' },
  { label: '🪸 Canyon trap', text: 'Left you a little surprise deep in the canyon 🪸' },
];

export type TextSafetyResult = {
  ok: boolean;
  text: string;
  reason?: string;
};

const LEET_MAP: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
  '@': 'a',
  '$': 's',
  '!': 'i',
};

/**
 * Normalizes text for safety matching by folding accents, leetspeak,
 * repeated characters, and punctuation tricks into clean lowercase tokens.
 */
function normalizeForSafetyCheck(raw: string): { spaced: string; compact: string } {
  const folded = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  let mapped = '';
  for (let i = 0; i < folded.length; i++) {
    const ch = folded[i]!;
    mapped += LEET_MAP[ch] ?? ch;
  }

  // Collapse runs of 3+ identical letters (e.g. "niiiggg..." -> "niig") and 2+ for compact check
  const spaced = mapped
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/([a-z])\1{2,}/g, '$1$1')
    .replace(/\s+/g, ' ')
    .trim();

  const compact = mapped
    .replace(/[^a-z]+/g, '')
    .replace(/([a-z])\1+/g, '$1');

  return { spaced, compact };
}

// Strict word-boundary & compact patterns blocking hate speech, racial/ethnic/homophobic/ableist slurs,
// self-harm encouragement, violent threats, and severe bullying/harassment.
const BLOCKED_WORD_PATTERNS: ReadonlyArray<RegExp> = [
  // Racial, ethnic, religious & homophobic/transphobic/ableist slurs
  /\bnigg(?:a|er|ers|as|uh|ah|let)\b/i,
  /\bchink(?:s)?\b/i,
  /\bspic(?:s|k|ks)?\b/i,
  /\bkike(?:s)?\b/i,
  /\bgook(?:s)?\b/i,
  /\bwetback(?:s)?\b/i,
  /\bbeaner(?:s)?\b/i,
  /\bcoon(?:s)?\b/i,
  /\bpaki(?:s)?\b/i,
  /\braghead(?:s)?\b/i,
  /\btowelhead(?:s)?\b/i,
  /\bfag(?:s|got|gots|git|gy)?\b/i,
  /\bdyke(?:s)?\b/i,
  /\btrann(?:y|ies)\b/i,
  /\bretard(?:ed|s)?\b/i,
  /\bcripple(?:d|s)?\b/i,
  // Self-harm / suicide / violent threats & harassment
  /\bkys\b/i,
  /\bkill\s+(?:your\s*self|urself|yourself)\b/i,
  /\bgo\s+die\b/i,
  /\bend\s+your\s+life\b/i,
  /\bhang\s+yourself\b/i,
  /\bslit\s+your\b/i,
  /\bi\s+will\s+(?:kill|murder|hurt|find|dox|swat)\s+you\b/i,
  /\b(?:doxx?|swat)\s+(?:you|him|her|them)\b/i,
  /\brape(?:d|s|ist)?\b/i,
  // Severe abusive personal insults / sexual harassment
  /\bcunt(?:s)?\b/i,
  /\bwhore(?:s)?\b/i,
  /\bslut(?:s)?\b/i,
  /\bmotherfuck(?:er|ers|ing)?\b/i,
  /\bfuck\s+(?:you|off|u)\b/i,
  /\bsubhuman\b/i,
  /\bnazi(?:s)?\b/i,
  /\bhitler\b/i,
  /\bwhite\s+power\b/i,
];

// Compact substring patterns catch spacing/dot obfuscation like "n.i.g.g.e.r" or "k y s"
const BLOCKED_COMPACT_PATTERNS: ReadonlyArray<RegExp> = [
  /niger(?:s)?/i,
  /niga(?:s)?/i,
  /fagot/i,
  /chink/i,
  /wetback/i,
  /towelhead/i,
  /raghead/i,
  /kilyourself/i,
  /kilurself/i,
  /retard/i,
  /trany/i,
  /subhuman/i,
  /whitepower/i,
  /motherfuk/i,
];

// Exempt benign words whose collapsed letters could accidentally match compact stems (e.g., "bigger" -> "biger")
const COMPACT_FALSE_POSITIVE_GUARD = /\b(?:night|knight|snigger|bigger|trigger|digger|niggle|nigeria|nigerian|spices?|spicier|spicy|raccoon|lagoon|cocoon|tycoon|grape|drape|scrape|trapeze|crap)\b/i;

export const SAFETY_BLOCK_REASON =
  'Keep banter playful & reef-friendly — slurs, hate speech, threats, or personal attacks are not allowed!';

/**
 * Screens and sanitizes player-authored banter, bottle notes, taunts, and replies.
 * Allows funny, playful game teasing while blocking racism, slurs, bullying, and threats.
 */
export function sanitizeAndScreenUserText(raw: unknown, maxLen = 140): TextSafetyResult {
  if (typeof raw !== 'string') {
    return { ok: true, text: '' };
  }
  let printable = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    printable += code < 32 || code === 127 ? ' ' : raw[i]!;
  }
  const cleaned = printable.replace(/\s+/g, ' ').trim().slice(0, maxLen);

  if (cleaned.length === 0) {
    return { ok: true, text: '' };
  }

  const { spaced, compact } = normalizeForSafetyCheck(cleaned);

  for (const pat of BLOCKED_WORD_PATTERNS) {
    if (pat.test(spaced)) {
      return { ok: false, text: '', reason: SAFETY_BLOCK_REASON };
    }
  }

  // Strip known benign words before running compact obfuscation check (catches "n i g g e r" without flagging "spicier")
  const guardedSpaced = spaced.replace(new RegExp(COMPACT_FALSE_POSITIVE_GUARD.source, 'gi'), '');
  const guardedCompact = guardedSpaced
    .replace(/[^a-z]+/g, '')
    .replace(/([a-z])\1+/g, '$1');

  for (const pat of BLOCKED_COMPACT_PATTERNS) {
    if (pat.test(guardedCompact) && (guardedCompact.length >= 4 || pat.test(compact))) {
      return { ok: false, text: '', reason: SAFETY_BLOCK_REASON };
    }
  }

  return { ok: true, text: cleaned };
}
