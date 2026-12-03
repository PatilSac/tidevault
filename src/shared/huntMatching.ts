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
