import type { GroupScoreBreakdown } from './scoring';

export type RedditHonorId =
  | 'daily-crown'
  | 'relic-master'
  | 's-rank-diver'
  | 'streak-3'
  | 'streak-7'
  | 'passport-3'
  | 'bounty-hunter';

export type RedditHonorDef = {
  id: RedditHonorId;
  title: string;
  flairText: string;
  flairBgHex: string;
  flairTextColor: 'dark' | 'light';
  requirement: string;
};

export type DiverHonorsState = {
  earnedHonors: RedditHonorId[];
  equippedHonor: RedditHonorId | null;
  snoovatarUrl: string | null;
  notificationsOptedIn: boolean;
};

export const REDDIT_HONORS: ReadonlyArray<RedditHonorDef> = [
  {
    id: 'daily-crown',
    title: 'Trench Crown #1',
    flairText: '👑 Trench #1',
    flairBgHex: '#eab308',
    flairTextColor: 'dark',
    requirement: 'Hold or claim #1 on a 4-hour Trench Leaderboard',
  },
  {
    id: 'relic-master',
    title: 'Master Seeker',
    flairText: '🔍 3/3 Master Seeker',
    flairBgHex: '#0ea5e9',
    flairTextColor: 'light',
    requirement: 'Uncover all 3 hidden squad artifacts in a Trench match',
  },
  {
    id: 's-rank-diver',
    title: 'S-Rank Phantom',
    flairText: '💎 S-Rank Phantom',
    flairBgHex: '#7c3aed',
    flairTextColor: 'light',
    requirement: 'Score 5,400+ combined Hide & Seek points (S-Rank)',
  },
  {
    id: 'streak-3',
    title: '3-Day Streak Diver',
    flairText: '🔥 3-Day Diver',
    flairBgHex: '#ea580c',
    flairTextColor: 'light',
    requirement: 'Complete dives on 3 consecutive days',
  },
  {
    id: 'streak-7',
    title: '7-Day Abyssal Veteran',
    flairText: '🦑 7-Day Abyssal',
    flairBgHex: '#db2777',
    flairTextColor: 'light',
    requirement: 'Maintain a 7-day daily diving streak',
  },
  {
    id: 'passport-3',
    title: 'Biome Passport Explorer',
    flairText: '🧭 Biome Explorer',
    flairBgHex: '#0d9488',
    flairTextColor: 'light',
    requirement: 'Complete dives across 3+ distinct rotating ocean biomes',
  },
  {
    id: 'bounty-hunter',
    title: 'Bounty Breaker',
    flairText: '💀 Bounty Breaker',
    flairBgHex: '#991b1b',
    flairTextColor: 'light',
    requirement: 'Uncover a high-defense Bounty Hide placed by another Redditor',
  },
];

const HONOR_SET = new Set<string>(REDDIT_HONORS.map((h) => h.id));

export function isRedditHonorId(value: unknown): value is RedditHonorId {
  return typeof value === 'string' && HONOR_SET.has(value);
}

export function getHonorDef(id: RedditHonorId): RedditHonorDef {
  return REDDIT_HONORS.find((h) => h.id === id) ?? REDDIT_HONORS[0]!;
}

export function createDefaultHonorsState(
  snoovatarUrl: string | null = null,
  notificationsOptedIn = false
): DiverHonorsState {
  return {
    earnedHonors: [],
    equippedHonor: null,
    snoovatarUrl,
    notificationsOptedIn,
  };
}

export function evaluateExceptionalHonors(params: {
  prevEarned: ReadonlyArray<RedditHonorId>;
  breakdown: GroupScoreBreakdown;
  isNewTrenchCrown: boolean;
  currentStreakDays?: number;
  biomesVisitedCount?: number;
  crackedBounty?: boolean;
}): {
  earnedHonors: RedditHonorId[];
  newlyEarned: RedditHonorId[];
} {
  const {
    prevEarned,
    breakdown,
    isNewTrenchCrown,
    currentStreakDays = 0,
    biomesVisitedCount = 0,
    crackedBounty = false,
  } = params;
  const set = new Set<RedditHonorId>(prevEarned);
  const newlyEarned: RedditHonorId[] = [];

  const award = (id: RedditHonorId): void => {
    if (!set.has(id)) {
      set.add(id);
      newlyEarned.push(id);
    }
  };

  if (isNewTrenchCrown) {
    award('daily-crown');
  }
  if (breakdown.foundCount >= breakdown.targetCount) {
    award('relic-master');
  }
  if (breakdown.rank === 'S') {
    award('s-rank-diver');
  }
  if (currentStreakDays >= 3) {
    award('streak-3');
  }
  if (currentStreakDays >= 7) {
    award('streak-7');
  }
  if (biomesVisitedCount >= 3) {
    award('passport-3');
  }
  if (crackedBounty) {
    award('bounty-hunter');
  }

  return {
    earnedHonors: Array.from(set),
    newlyEarned,
  };
}
