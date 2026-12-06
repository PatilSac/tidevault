import type { MedalRank } from './scoring';

export type RankedPeerInput = {
  username: string;
  score: number;
  medal: MedalRank;
  snoovatarUrl?: string | null;
};

export type RankedPeerMatch = {
  username: string;
  rank: number;
  score: number;
  medal: MedalRank;
  snoovatarUrl?: string | null;
  rankDelta: number; // positive = ranked higher than me (better), negative = ranked lower
};

/**
 * Batches a player with their closest 3 ranked rivals (forming a 4-diver hunt bracket).
 * When the player is unranked yet, selects the 3 nearest entry-tier divers from the bottom of the ladder.
 */
export function selectClosestRankedRivals(
  sortedLadderDesc: ReadonlyArray<RankedPeerInput>,
  myUsername: string,
  maxPeers = 3
): {
  myRank: number | null;
  myScore: number;
  rivals: RankedPeerMatch[];
} {
  const seen = new Set<string>();
  const clean: RankedPeerInput[] = [];
  for (const row of sortedLadderDesc) {
    const u = row.username?.trim();
    if (!u || u === 'diver' || seen.has(u)) continue;
    seen.add(u);
    clean.push(row);
  }

  const myIdx = clean.findIndex((r) => r.username === myUsername);
  const myRank = myIdx >= 0 ? myIdx + 1 : null;
  const myScore = myIdx >= 0 ? Math.round(clean[myIdx]!.score) : 0;

  const candidates: Array<{ item: RankedPeerInput; rank: number; dist: number; preferHigher: number }> = [];
  for (let i = 0; i < clean.length; i++) {
    const item = clean[i]!;
    if (item.username === myUsername) continue;
    const rank = i + 1;
    // Unranked players match against the closest entry-tier divers at the bottom of the ladder
    const anchorIdx = myIdx >= 0 ? myIdx : clean.length - 1;
    const dist = Math.abs(i - anchorIdx);
    const preferHigher = i < anchorIdx ? 0 : 1; // tie-break slightly toward higher-ranked rivals
    candidates.push({ item, rank, dist, preferHigher });
  }

  candidates.sort((a, b) => {
    if (a.dist !== b.dist) return a.dist - b.dist;
    if (a.preferHigher !== b.preferHigher) return a.preferHigher - b.preferHigher;
    return a.rank - b.rank;
  });

  const picked = candidates.slice(0, Math.max(0, maxPeers));
  // Display rivals ordered top-to-bottom by ladder rank
  picked.sort((a, b) => a.rank - b.rank);

  const rivals: RankedPeerMatch[] = picked.map(({ item, rank }) => ({
    username: item.username,
    rank,
    score: Math.round(item.score),
    medal: item.medal,
    snoovatarUrl: item.snoovatarUrl ?? null,
    rankDelta: myRank !== null ? myRank - rank : 0,
  }));

  return { myRank, myScore, rivals };
}

export type HuntInviteEvaluation = {
  status: 'open' | 'full' | 'expired' | 'completed' | 'joined';
  canAccept: boolean;
  overflowToNewHunt: boolean;
  rankShifted: boolean;
  rankShiftLabel: string | null;
};

/**
 * Evaluates a snapshotted Hunt Invite against live trench state and updated rankings.
 * Policy:
 * - Expired across 4-hour trench rollovers (prevents dead past-window invites).
 * - Already-completed groups cannot be replayed by the same diver.
 * - If rankings change after the invite was sent (rank drift), the invite stays VALID
 *   for the active trench and is transparently badged as a Cross-Rank Challenge.
 * - If the original 4/4 squad fills before an invitee arrives, accepting cleanly spawns
 *   an overflow hunt/bounty challenge instead of dead-ending.
 */
export function evaluateHuntInviteState(params: {
  inviteTrenchId: string;
  currentTrenchId: string;
  seatsOpen: number;
  alreadySeated: boolean;
  alreadyCompleted: boolean;
  inviterRankAtInvite: number | null;
  currentInviterRank: number | null;
  inviteeRankAtInvite: number | null;
  currentInviteeRank: number | null;
  stillInClosestBracket: boolean;
}): HuntInviteEvaluation {
  if (params.inviteTrenchId !== params.currentTrenchId) {
    return {
      status: 'expired',
      canAccept: false,
      overflowToNewHunt: false,
      rankShifted: false,
      rankShiftLabel: null,
    };
  }

  const inviterMoved =
    params.inviterRankAtInvite !== null &&
    params.currentInviterRank !== null &&
    Math.abs(params.currentInviterRank - params.inviterRankAtInvite) >= 2;
  const inviteeMoved =
    params.inviteeRankAtInvite !== null &&
    params.currentInviteeRank !== null &&
    Math.abs(params.currentInviteeRank - params.inviteeRankAtInvite) >= 2;
  const rankShifted = !params.stillInClosestBracket || inviterMoved || inviteeMoved;

  let rankShiftLabel: string | null = null;
  if (rankShifted) {
    if (
      params.inviteeRankAtInvite !== null &&
      params.currentInviteeRank !== null &&
      params.inviteeRankAtInvite !== params.currentInviteeRank
    ) {
      rankShiftLabel = `Rank shifted (#${params.inviteeRankAtInvite} → #${params.currentInviteeRank}) · Invite still valid`;
    } else if (
      params.inviterRankAtInvite !== null &&
      params.currentInviterRank !== null &&
      params.inviterRankAtInvite !== params.currentInviterRank
    ) {
      rankShiftLabel = `Host moved (#${params.inviterRankAtInvite} → #${params.currentInviterRank}) · Cross-Rank Hunt`;
    } else {
      rankShiftLabel = 'Ranks shifted · Cross-Rank Hunt still honored';
    }
  }

  if (params.alreadyCompleted) {
    return {
      status: 'completed',
      canAccept: false,
      overflowToNewHunt: false,
      rankShifted,
      rankShiftLabel,
    };
  }

  if (params.alreadySeated) {
    return {
      status: 'joined',
      canAccept: true,
      overflowToNewHunt: false,
      rankShifted,
      rankShiftLabel,
    };
  }

  if (params.seatsOpen <= 0) {
    return {
      status: 'full',
      canAccept: true,
      overflowToNewHunt: true,
      rankShifted,
      rankShiftLabel,
    };
  }

  return {
    status: 'open',
    canAccept: true,
    overflowToNewHunt: false,
    rankShifted,
    rankShiftLabel,
  };
}

export type SeatHideVersionInput = {
  placementIsHuman: boolean;
  humanUserKey: string | null;
  hideSubmittedAtMs: number | null;
  poolSourceUsername?: string | null;
};

/**
 * Produces a deterministic version stamp for the current hiding spot in a seat.
 * Used to detect when a real squadmate later replaces a bot or pooled hide so earlier
 * squadmates unlock a Counter-Hunt for ONLY the brand-new human hide(s), with zero farming.
 */
export function getSeatHideVersion(seat: SeatHideVersionInput): string {
  if (seat.placementIsHuman && seat.humanUserKey && seat.hideSubmittedAtMs !== null) {
    return `human:${seat.humanUserKey}:${seat.hideSubmittedAtMs}`;
  }
  if (seat.poolSourceUsername) {
    return `pool:${seat.poolSourceUsername}`;
  }
  return 'bot';
}

/**
 * Returns opposing seat indices in a squad that now hold a real squadmate hide
 * which this player has NOT yet hunted (e.g., Player 2/3/4 joined and hid after Player 1 finished).
 */
export function findPendingCounterHuntSeats(params: {
  mySeatIndex: number;
  myCompletedAtMs: number | null;
  myHuntedHideVersionBySeat: Record<string, string> | undefined;
  seats: ReadonlyArray<
    SeatHideVersionInput & {
      seatIndex: number;
      humanUsername: string | null;
    }
  >;
}): number[] {
  if (params.myCompletedAtMs === null) return [];
  const hunted = params.myHuntedHideVersionBySeat ?? {};
  const pending: number[] = [];
  for (const seat of params.seats) {
    if (seat.seatIndex === params.mySeatIndex) continue;
    if (!seat.placementIsHuman || !seat.humanUserKey || !seat.humanUsername || seat.hideSubmittedAtMs === null) {
      continue;
    }
    const liveVersion = getSeatHideVersion(seat);
    if (hunted[String(seat.seatIndex)] !== liveVersion) {
      pending.push(seat.seatIndex);
    }
  }
  return pending;
}

/**
 * Returns true when a nudge/banter thread has NOT been replied to by `myUsername`
 * since its latest incoming activity AND more than `maxUnrepliedGames` (default 3)
 * dives have been started since that activity. Keeps actively-replied threads alive
 * while auto-cleaning stale ignored nudges from the Nudge panel.
 */
export function isUnrepliedNudgeExpired(params: {
  myUsername: string;
  nudgeUpdatedAtMs: number;
  replies: ReadonlyArray<{ author: string; createdAtMs: number }>;
  userDiveTimestampsMs: ReadonlyArray<number>;
  maxUnrepliedGames?: number;
}): boolean {
  const limit = Math.max(1, params.maxUnrepliedGames ?? 3);
  const meLower = params.myUsername.trim().toLowerCase();
  let myLatestReplyMs = 0;
  let latestReplyMs = 0;
  for (const r of params.replies) {
    const ts = Number(r.createdAtMs) || 0;
    if (ts > latestReplyMs) latestReplyMs = ts;
    if (r.author.trim().toLowerCase() === meLower && ts > myLatestReplyMs) {
      myLatestReplyMs = ts;
    }
  }
  const referenceActivityMs = Math.max(params.nudgeUpdatedAtMs, latestReplyMs);
  // If I already replied to the latest nudge/message in this thread, do NOT expire it
  if (myLatestReplyMs >= referenceActivityMs && myLatestReplyMs > 0) {
    return false;
  }
  let divesSince = 0;
  for (const diveTs of params.userDiveTimestampsMs) {
    if (diveTs > referenceActivityMs) {
      divesSince++;
      if (divesSince > limit) return true;
    }
  }
  return false;
}

/**
 * Formats how long a hidden relic survived unbeaten before its very first crack
 * (used for the once-a-day 1st-find notification to the original hider).
 */
export function formatUnbeatenDuration(
  placedAtMs: number | null | undefined,
  nowMs: number
): string {
  if (!placedAtMs || !Number.isFinite(placedAtMs) || nowMs <= placedAtMs) return '';
  const diffSec = Math.floor((nowMs - placedAtMs) / 1000);
  if (diffSec < 60) return '';
  const totalMin = Math.floor(diffSec / 60);
  if (totalMin < 60) return ` after ${totalMin}m unbeaten`;
  const hrs = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (hrs < 24) {
    return remMin > 0 ? ` after ${hrs}h ${remMin}m unbeaten` : ` after ${hrs}h unbeaten`;
  }
  const days = Math.floor(hrs / 24);
  const remHrs = hrs % 24;
  return remHrs > 0 ? ` after ${days}d ${remHrs}h unbeaten` : ` after ${days}d unbeaten`;
}
