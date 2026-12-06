import type { ArtifactKind, CamoSurfaceType, DailyDiveSpec } from './dailyDive';

const SEAT_RELIC_LABELS: ReadonlyArray<{ shortName: string; emoji: string }> = [
  { shortName: 'Flower Pot', emoji: '🪴' },
  { shortName: 'Wooden Boat', emoji: '⛵' },
  { shortName: 'Statue', emoji: '🗿' },
  { shortName: 'Seashell', emoji: '🐚' },
];

function getSeatRelicLabel(seatIndex: number): { shortName: string; emoji: string } {
  const safe = ((seatIndex % SEAT_RELIC_LABELS.length) + SEAT_RELIC_LABELS.length) % SEAT_RELIC_LABELS.length;
  return SEAT_RELIC_LABELS[safe] ?? SEAT_RELIC_LABELS[0]!;
}

export type MedalRank = 'S' | 'A' | 'B' | 'C';

export type SeekMetrics = {
  mySeatIndex: number;
  artifactsFound: ArtifactKind[];
  seekTimeSec: number;
  sonarPingsUsed: number;
  maxDepthMeters: number;
};

export type GroupScoreBreakdown = {
  rank: MedalRank;
  foundCount: number;
  targetCount: number;
  artifactPoints: number;
  seekSpeedBonus: number;
  sonarBonus: number;
  seekTotalScore: number;
  hideCraftScore: number;
  hideDefenseScore: number;
  hideTotalScore: number;
  totalScore: number;
  styleBadges: string[];
};

export function computeSingleSeekDefenseAward(
  seekerElapsedSec: number,
  seekerSonarPingsUsed: number
): number {
  const clampedTime = Math.max(0, Math.min(480, seekerElapsedSec));
  const timePts = Math.round(clampedTime * 4.5);
  const sonarPts = Math.min(450, Math.max(0, seekerSonarPingsUsed) * 90);
  return Math.min(1250, Math.max(40, timePts + sonarPts));
}

export function calculateGroupScore(params: {
  mySeatIndex: number;
  foundCount: number;
  targetCount?: number;
  seekTimeSec: number;
  sonarPingsUsed: number;
  hideCraftScore: number;
  hideDefenseScore: number;
  completedAll: boolean;
  modifierBonus?: number;
  bountyBonus?: number;
}): GroupScoreBreakdown {
  const targetCount = params.targetCount ?? (params.foundCount > 3 ? 4 : params.foundCount <= 2 ? 2 : 3);
  const foundCount = Math.max(0, Math.min(targetCount, Math.round(params.foundCount)));
  const seekTime = Math.max(0, Number(params.seekTimeSec.toFixed(1)));
  const pings = Math.max(0, Math.round(params.sonarPingsUsed));
  const craft = Math.max(0, Math.round(params.hideCraftScore));
  const defense = Math.max(0, Math.round(params.hideDefenseScore));
  const modBonus = params.completedAll ? Math.max(0, Math.round(params.modifierBonus ?? 0)) : 0;
  const bountyBonus = Math.max(0, Math.round(params.bountyBonus ?? 0));

  const perRelicPts = targetCount === 2 ? 1100 : targetCount === 4 ? 550 : 700;
  const artifactPoints = foundCount * perRelicPts;
  const seekSpeedBonus = params.completedAll
    ? Math.max(120, Math.round(1600 - seekTime * 4.2))
    : 0;
  const extraPings = Math.max(0, pings - 1);
  const sonarBonus = params.completedAll ? Math.max(140, 800 - extraPings * 120) : 0;
  const seekTotalScore = artifactPoints + seekSpeedBonus + sonarBonus + modBonus + bountyBonus;

  const hideTotalScore = craft + defense;
  const totalScore = seekTotalScore + hideTotalScore;

  let rank: MedalRank = 'C';
  if (params.completedAll && totalScore >= 5400) {
    rank = 'S';
  } else if (params.completedAll && totalScore >= 4200) {
    rank = 'A';
  } else if (totalScore >= 3000) {
    rank = 'B';
  }

  const styleBadges: string[] = [];
  if (params.completedAll) styleBadges.push(`🔍 ${targetCount}/${targetCount} SEEKER`);
  if (bountyBonus > 0) styleBadges.push('💀 BOUNTY BREAKER');
  if (craft >= 1100) styleBadges.push('🪸 MASTER HIDER');
  if (defense >= 500) styleBadges.push('🛡️ ELUSIVE STASH');
  if (params.completedAll && pings <= 2) styleBadges.push('🦅 SHARP EYES');
  if (params.completedAll && seekTime <= 95) styleBadges.push('⚡ CANYON TRACKER');
  if (styleBadges.length === 0) {
    const myRelic = getSeatRelicLabel(params.mySeatIndex);
    styleBadges.push(`${myRelic.emoji} ${myRelic.shortName.toUpperCase()} HIDDEN`);
  }

  return {
    rank,
    foundCount,
    targetCount,
    artifactPoints,
    seekSpeedBonus,
    sonarBonus,
    seekTotalScore,
    hideCraftScore: craft,
    hideDefenseScore: defense,
    hideTotalScore,
    totalScore,
    styleBadges,
  };
}

export type ShareMoodPreset = 'clue' | 'spoiler_ladder' | 'brag' | 'bait';

export type PlacementTeaseInfo = {
  surfaceType: CamoSurfaceType;
  depthMeters: number;
  zoneHint?: string;
};

function describeSurfaceCamo(surface: CamoSurfaceType): string {
  switch (surface) {
    case 'wood':
      return 'blending right into old sunken timbers';
    case 'coral':
      return 'tucked into a bright reef coral cluster';
    case 'rock':
      return 'camouflaged along a rocky canyon ledge';
    case 'sand':
      return 'nested low in canyon seabed sand';
  }
}

function formatHideTease(hint?: PlacementTeaseInfo | null): string {
  if (!hint) return 'somewhere sneaky deep in the canyon';
  const approxDepth = Math.max(4, Math.round(hint.depthMeters / 2) * 2);
  const surfaceDesc = describeSurfaceCamo(hint.surfaceType);
  const zonePart = hint.zoneHint && hint.zoneHint !== 'Unknown Sector' ? ` near ${hint.zoneHint}` : '';
  return `around ${approxDepth}m down, ${surfaceDesc}${zonePart}`;
}

function formatSpoilerLadder(hint?: PlacementTeaseInfo | null): string {
  if (!hint) {
    return 'Clue 1: >!look mid-canyon!< · Clue 2: >!check textured cover!<';
  }
  const approxDepth = Math.max(4, Math.round(hint.depthMeters / 2) * 2);
  const zoneStr =
    hint.zoneHint && hint.zoneHint !== 'Unknown Sector' ? hint.zoneHint : 'canyon shelves';
  return `Warm: >!~${approxDepth}m down!< · Hot: >!near ${zoneStr}!< · Tell: >!${describeSurfaceCamo(hint.surfaceType)}!<`;
}

function sanitizeQuip(customQuip?: string | null): string {
  const cleaned = (customQuip ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return cleaned.length > 0 ? ` "${cleaned}"` : '';
}

export function buildMidDiveShareText(params: {
  dive: DailyDiveSpec;
  groupName: string;
  mySeatIndex: number;
  teammates: ReadonlyArray<string>;
  placementHint?: PlacementTeaseInfo | null;
  mood?: ShareMoodPreset;
  customQuip?: string | null;
}): string {
  const { dive, groupName, mySeatIndex, teammates, placementHint, mood, customQuip } = params;
  const myRelic = getSeatRelicLabel(mySeatIndex);
  const matesMention =
    teammates.length > 0 ? teammates.map((u) => `u/${u}`).join(', ') : 'anyone brave enough to join next';
  const matesNote =
    teammates.length > 0 ? ` with ${teammates.map((u) => `u/${u}`).join(', ')}` : '';
  const quip = sanitizeQuip(customQuip);
  if (!placementHint) {
    return `Scouting ${dive.trenchName} right now in ${groupName}${matesNote} — eyeing a filthy hiding spot for my ${myRelic.emoji} ${myRelic.shortName}. Step up, ${matesMention}!${quip}`;
  }

  const clue = formatHideTease(placementHint);
  const ladder = formatSpoilerLadder(placementHint);
  const autoVariant = Math.abs(
    groupName.length + mySeatIndex * 13 + Math.round(placementHint.depthMeters)
  );
  if (mood === 'spoiler_ladder') {
    return `Stashed my ${myRelic.emoji} ${myRelic.shortName} in ${groupName}${matesNote} 🐒 Spoilers if ${matesMention} wants help: ${ladder}.${quip}`;
  }
  if (mood === 'bait') {
    return `Dropped a sneaky ${myRelic.emoji} ${myRelic.shortName} ${clue} (${groupName}${matesNote}) — bet ${matesMention} swims past it twice 😈${quip}`;
  }
  const midVariants = [
    `Just wedged my ${myRelic.emoji} ${myRelic.shortName} ${clue} while diving ${groupName}${matesNote} 🐒 Good luck spotting it before your sonar cools down!${quip}`,
    `Hey ${matesMention}, dropped my ${myRelic.emoji} ${myRelic.shortName} inside ${groupName}—want training wheels? ${ladder} 👀${quip}`,
    `Currently giggling in ${dive.trenchName} after stashing my ${myRelic.emoji} ${myRelic.shortName} ${clue} (${groupName}). Your move, ${matesMention}!${quip}`,
  ];
  return midVariants[autoVariant % midVariants.length]!;
}

export function buildGroupShareText(params: {
  dive: DailyDiveSpec;
  groupName: string;
  mySeatIndex: number;
  teammates: ReadonlyArray<string>;
  seekTimeSec: number;
  sonarPingsUsed: number;
  breakdown: GroupScoreBreakdown;
  placementHint?: PlacementTeaseInfo | null;
  mood?: ShareMoodPreset;
  customQuip?: string | null;
}): string {
  const {
    dive,
    groupName,
    mySeatIndex,
    teammates,
    seekTimeSec,
    sonarPingsUsed,
    breakdown,
    placementHint,
    mood,
    customQuip,
  } = params;
  const myRelic = getSeatRelicLabel(mySeatIndex);
  const timeStr = `${seekTimeSec.toFixed(1)}s`;
  const scoreStr = breakdown.totalScore.toLocaleString();
  const clue = formatHideTease(placementHint);
  const ladder = formatSpoilerLadder(placementHint);
  const quip = sanitizeQuip(customQuip);

  const countWord =
    breakdown.targetCount === 2
      ? 'both relics'
      : breakdown.targetCount === 4
        ? 'all 4 relics'
        : 'all 3 relics';
  let achievementLine: string;
  if (sonarPingsUsed === 0) {
    achievementLine = `swept ${countWord} in ${timeStr} with ZERO sonar pings (${scoreStr} pts)`;
  } else if (seekTimeSec <= 45) {
    achievementLine = `speedran ${dive.trenchName} in a filthy ${timeStr} (${scoreStr} pts, Rank ${breakdown.rank})`;
  } else if (breakdown.hideCraftScore >= 900) {
    achievementLine = `found ${countWord} in ${timeStr} (${scoreStr} pts) and re-hid a ${breakdown.hideCraftScore}-craft trap`;
  } else {
    achievementLine = `tracked down ${countWord} in ${timeStr} (${sonarPingsUsed} sonar ping${sonarPingsUsed === 1 ? '' : 's'}, ${scoreStr} pts)`;
  }

  const mateDrag =
    teammates.length > 0
      ? teammates.map((u) => `u/${u}`).join(', ')
      : 'whoever dives the reef next';
  const mateParens =
    teammates.length > 0 ? ` (cracked ${mateDrag})` : '';

  if (mood === 'spoiler_ladder') {
    return `${groupName}: ${achievementLine}${mateParens} 🐒 Spoilers for my ${myRelic.emoji} ${myRelic.shortName}: ${ladder}.${quip}`;
  }
  if (mood === 'brag') {
    return `Score to beat in ${groupName}${mateParens}: ${achievementLine}! Good luck finding my ${myRelic.emoji} ${myRelic.shortName} (${clue}) 👀${quip}`;
  }
  if (mood === 'bait') {
    return `Swam circles around ${dive.trenchName} and still ${achievementLine} in ${groupName}${mateParens} 😈 Bait alert on my ${myRelic.emoji} ${myRelic.shortName}: ${clue}.${quip}`;
  }

  const variantSeed = Math.abs(
    Math.round(seekTimeSec * 10) + breakdown.totalScore + groupName.length + mySeatIndex * 17
  );
  const templates = [
    `Not to be a total menace in ${groupName}, ${mateDrag}, but I ${achievementLine} 🐒 Also tucked my ${myRelic.emoji} ${myRelic.shortName} ${clue} — reply when it breaks your ankles 👀${quip}`,
    `Wait, you guys need extra pings in ${dive.trenchName}? I ${achievementLine} in ${groupName}${mateParens}! Want a sneaky peek at my ${myRelic.emoji} ${myRelic.shortName}? ${ladder} 🙈${quip}`,
    `Really just ${achievementLine} in ${groupName}${mateParens} and left my ${myRelic.emoji} ${myRelic.shortName} blending right in ${clue} 😈 Step up if you think you can beat that time!${quip}`,
    `Nearly swam straight past the third one in ${dive.trenchName}, still wrapped ${groupName} (${scoreStr} pts in ${timeStr})${mateParens}. Fair clue for ${mateDrag}: check ${clue} ${myRelic.emoji}${quip}`,
    `I definitely hid the ${myRelic.emoji} ${myRelic.shortName} way too cheeky this run (${clue}). For the record, ${achievementLine} in ${groupName} — tag me when ${mateDrag} finally finds it 🤿${quip}`,
    `Chased echoes across ${dive.trenchName} and ${achievementLine} in ${groupName}${mateParens}. Spoilers for my ${myRelic.emoji} ${myRelic.shortName} if your thumbs get tired: ${ladder} 🐒${quip}`,
  ];

  return templates[variantSeed % templates.length]!;
}
