export const MAX_DAILY_BANTER_PINGS = 5;

export const CLASSIC_REDDIT_RAGEBAITS: ReadonlyArray<string> = [
  'Tagged this as "Medium" but honestly it\'s a 3-second find, not sure why the comments are struggling.',
  'Found the relic before the map even finished rendering—convinced half of you are playing with your monitors off.',
  'Genuinely thought this was a tutorial level until I saw people complaining in the thread.',
  'Made the relic way too obvious on this one, kind of ruined the challenge tbh.',
  "Downvote if you want, I'm not making the hitbox bigger just because you have bad eyesight.",
  'Built this map specifically to humble the "I always find it in 5 seconds" crowd.',
  'Do not click this if you get tilted easily—already had two people DM me accusing me of deleting the relic.',
  'Put it dead center on purpose so everyone could feel smart today. Somehow still watching people swim past it.',
  "Didn't even use sonar on this run, just blinked and clicked—wait are you guys actually getting stuck here?",
  'Almost felt bad hiding it in plain sight, then I checked the average clear time in this thread.',
  'If you need a red circle for this one, maybe sit the next dive out.',
  "Was going to pick an actually hard hiding spot, figured I'd go easy on the subreddit today.",
  "Saw three people swear it wasn't even on the map. Spotted it from the surface while eating lunch.",
  'Honestly embarrassed how fast I cleared this—please tell me someone hid a real challenge down there.',
  "Left it basically glowing in the open and y'all are still burning sonar pings on empty rocks.",
];

export const PLAYFUL_BANTER_PRESETS: ReadonlyArray<{ label: string; text: string }> = [
  { label: '😎 3-sec find', text: CLASSIC_REDDIT_RAGEBAITS[0]! },
  { label: '🖥️ Monitors off', text: CLASSIC_REDDIT_RAGEBAITS[1]! },
  { label: '🎓 Tutorial?', text: CLASSIC_REDDIT_RAGEBAITS[2]! },
  { label: '👀 Too obvious', text: CLASSIC_REDDIT_RAGEBAITS[3]! },
  { label: '🎯 Humblebrag', text: CLASSIC_REDDIT_RAGEBAITS[5]! },
  { label: '🔥 Tilted?', text: CLASSIC_REDDIT_RAGEBAITS[6]! },
];

/**
 * Formats the single pinned daily leaderboard comment body as a Markdown table for:
 * - 'morning' (08:00 UTC — pins today's leaderboard comment),
 * - 'midday'  (16:00 UTC — edits the same pinned comment with live afternoon standings), or
 * - 'eod'     (23:55 UTC — edits the same pinned comment with final daily winners & crown).
 */
export function buildDailyLeaderboardCommentText(params: {
  phase: 'morning' | 'midday' | 'eod';
  dateKey: string;
  leaders: ReadonlyArray<{ username: string; score: number }>;
}): string {
  const { phase, dateKey, leaders } = params;
  const daySeed = Number.parseInt(dateKey.replace(/-/g, ''), 10) || 1;
  const phaseOffset = phase === 'eod' ? 7 : phase === 'midday' ? 3 : 0;
  const baitIdx = (daySeed + phaseOffset) % CLASSIC_REDDIT_RAGEBAITS.length;
  const baitLine = CLASSIC_REDDIT_RAGEBAITS[baitIdx] ?? CLASSIC_REDDIT_RAGEBAITS[0]!;

  const heading =
    phase === 'morning'
      ? `🌅 **TIDEVAULT · MORNING LEADERBOARD (${dateKey})** 🌊`
      : phase === 'midday'
        ? `🏆 **TIDEVAULT · AFTERNOON LEADERBOARD (${dateKey})** 🌊`
        : `👑 **TIDEVAULT · FINAL DAILY LEADERBOARD (${dateKey})** 🌊`;

  const tableHeader = ['| Rank | Diver | Score |', '| :---: | :--- | ---: |'].join('\n');

  if (leaders.length === 0) {
    const emptyTable = `${tableHeader}\n| 🥇 #1 | *Open Throne — Dive In!* | — |`;
    const footer =
      phase === 'eod'
        ? `*Final daily board locked — dive back in above to claim tomorrow's top spot!*`
        : `*Pinned & updated 3× daily — dive in above to claim #1 and drop your banter below!*`;
    return `${heading}\n\n${emptyTable}\n\n> *"${baitLine}"*\n\n${footer}`;
  }

  const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];
  const tableRows = leaders
    .slice(0, 5)
    .map((e, idx) => {
      const rankCell = `${medals[idx] ?? '🏅'} #${idx + 1}`;
      const scoreCell = `${Math.round(e.score).toLocaleString('en-US')} pts`;
      return `| ${rankCell} | **u/${e.username}** | **${scoreCell}** |`;
    })
    .join('\n');
  const boardTable = `${tableHeader}\n${tableRows}`;

  const topName = leaders[0]!.username;
  const ctaLine =
    phase === 'morning'
      ? `Early tides are in — can anyone overtake **u/${topName}** before the afternoon check-in?`
      : phase === 'midday'
        ? `Final stretch — can anyone knock **u/${topName}** off #1 before tonight's final lock?`
        : `**u/${topName}** takes today's crown! Reply below with banter or dive back in to beat them tomorrow.`;

  return `${heading}\n\n${boardTable}\n\n> *"${baitLine}"*\n\n${ctaLine}`;
}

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
