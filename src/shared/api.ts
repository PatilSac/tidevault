import type {
  ArtifactKind,
  ArtifactPlacement,
  DailyDiveSpec,
  OceanBiomeId,
} from './dailyDive';
import type { DiverHonorsState, RedditHonorId } from './honors';
import type { GroupScoreBreakdown, MedalRank } from './scoring';

export type GhostTrailRecord = {
  seatIndex: number;
  username: string;
  points: Array<[number, number, number]>;
};

export type TrenchBountySpot = {
  groupId: string;
  groupName: string;
  seatIndex: number;
  hiderUsername: string;
  hiderSnoovatarUrl?: string | null;
  kind: ArtifactKind;
  depthMeters: number;
  zoneHint: string;
  craftScore: number;
  defenseScore: number;
  findsCount: number;
  isOpenGroup: boolean;
};

export type StartupActivityItem = {
  id: string;
  username: string;
  snoovatarUrl?: string | null;
  text: string;
  kind: 'hide' | 'crown' | 'complete' | 'bounty';
  createdAtMs: number;
};

export type OpenGroupSummary = {
  groupId: string;
  groupName: string;
  memberCount: number; // real human players joined (0..3 since 4/4 is never shown as open)
  maxMembers: number;
  memberUsernames: string[]; // real Reddit usernames currently in group
};

export type SeatPublicView = {
  seatIndex: number;
  kind: ArtifactKind;
  hasHiddenPlacement: boolean;
};

export type BottleMessage = {
  id: string;
  seatIndex: number;
  author: string;
  x: number;
  y: number;
  z: number;
  text: string;
  createdAtMs: number;
};

export type ActiveGroupSession = {
  trenchId: string;
  groupId: string;
  groupName: string;
  mySeatIndex: number;
  myArtifactKind: ArtifactKind;
  phase: 'hide' | 'seek' | 'completed';
  humanMembers: string[]; // real Reddit usernames currently grouped with you (including you)
  openSeatsCount: number; // how many of the 4 slots do not yet have a real Redditor
  myPlacement: ArtifactPlacement | null;
  targetPlacements: ArtifactPlacement[]; // 3 opposing placements (same format whether human or bot!)
  foundSeatIndices: number[]; // opposing seats already found by me
  tippedSeatIndices: number[]; // opposing seats thanked/rated as Sneakiest Spot
  bottles: BottleMessage[];
  ghostTrails?: GhostTrailRecord[];
  isBountyChallenge?: boolean;
  bountyTargetUsername?: string | null;
  seekStartedAtMs: number | null;
  sonarPingsUsed: number;
  hideDefenseScore: number;
  seekTotalScore: number;
  totalScore: number;
};

export type LeaderboardEntry = {
  rank: number;
  username: string;
  score: number;
  medal: MedalRank;
  groupsCompleted: number;
  bestHideScore: number;
  snoovatarUrl?: string | null;
};

export type DiverTrenchStats = {
  username: string;
  trenchBestScore: number | null;
  trenchRank: number | null;
  cumulativeTodayScore: number;
  allTimeScore: number;
  groupsCompletedInTrench: number;
  groupsCompletedToday: number;
  commentedToday: boolean;
  currentStreakDays?: number;
  bestStreakDays?: number;
  visitedBiomes?: OceanBiomeId[];
};

export type TrenchSummaryStats = {
  activeGroupsCount: number;
  openGroupsCount: number;
  totalDiversInTrench: number;
  completedRunsInTrench: number;
};

export type ThreadSquadComment = {
  id: string;
  author: string;
  body: string;
  createdAtIso: string;
  isSquadReply?: boolean;
};

export type RankedRivalPeer = {
  username: string;
  rank: number;
  score: number;
  medal: MedalRank;
  snoovatarUrl?: string | null;
  rankDelta: number;
};

export type HuntInviteSummary = {
  inviteId: string;
  trenchId: string;
  groupId: string;
  groupName: string;
  inviterUsername: string;
  inviterSnoovatarUrl?: string | null;
  inviterRankAtInvite: number | null;
  currentInviterRank: number | null;
  invitedUsernames: string[];
  joinedUsernames: string[];
  seatsOpen: number;
  note: string;
  createdAtMs: number;
  commentId?: string | null;
  status: 'open' | 'full' | 'expired' | 'completed' | 'joined';
  rankShifted: boolean;
  rankShiftLabel: string | null;
  isMine: boolean;
};

export type TrenchInitResponse = {
  type: 'trench-init';
  postId: string;
  serverNowMs: number;
  dive: DailyDiveSpec;
  player: DiverTrenchStats;
  honors: DiverHonorsState;
  activeGroup: ActiveGroupSession | null;
  openGroups: OpenGroupSummary[];
  bounties?: TrenchBountySpot[];
  closestRivals?: RankedRivalPeer[];
  huntInvites?: HuntInviteSummary[];
  trenchLeaderboard: LeaderboardEntry[];
  cumulativeLeaderboard: LeaderboardEntry[];
  weeklyLeaderboard?: LeaderboardEntry[];
  recentActivity?: StartupActivityItem[];
  totalPlayersInTrench: number;
  stats: TrenchSummaryStats;
};

export type JoinGroupRequest = {
  trenchId: string;
  groupId: string;
  huntBounty?: boolean;
  switchSquad?: boolean;
};

export type JoinGroupResponse = {
  type: 'join-group';
  ok: boolean;
  message?: string;
  trenchRolledOver?: boolean;
  activeGroup: ActiveGroupSession | null;
  openGroups: OpenGroupSummary[];
  bounties?: TrenchBountySpot[];
  huntInvites?: HuntInviteSummary[];
};

export type CreateHuntInviteRequest = {
  trenchId: string;
  groupId?: string | null;
  note?: string | null;
};

export type CreateHuntInviteResponse = {
  type: 'create-hunt-invite';
  ok: boolean;
  message: string;
  commentPosted?: boolean;
  invite: HuntInviteSummary | null;
  activeGroup: ActiveGroupSession | null;
  openGroups: OpenGroupSummary[];
  huntInvites: HuntInviteSummary[];
  closestRivals: RankedRivalPeer[];
};

export type AcceptHuntInviteRequest = {
  inviteId: string;
};

export type AcceptHuntInviteResponse = {
  type: 'accept-hunt-invite';
  ok: boolean;
  message: string;
  overflowedToNewHunt?: boolean;
  rankShifted?: boolean;
  activeGroup: ActiveGroupSession | null;
  openGroups: OpenGroupSummary[];
  bounties?: TrenchBountySpot[];
  huntInvites: HuntInviteSummary[];
};

export type SubmitHideRequest = {
  trenchId: string;
  groupId: string;
  placement: Omit<ArtifactPlacement, 'seatIndex' | 'kind' | 'craftScore' | 'zoneHint'>;
};

export type SubmitHideResponse = {
  type: 'submit-hide';
  ok: boolean;
  message?: string;
  activeGroup: ActiveGroupSession;
  player: DiverTrenchStats;
  trenchLeaderboard: LeaderboardEntry[];
  cumulativeLeaderboard: LeaderboardEntry[];
  weeklyLeaderboard?: LeaderboardEntry[];
};

export type SyncSeekRequest = {
  trenchId: string;
  groupId: string;
  sonarPingsUsed: number;
};

export type SyncSeekResponse = {
  type: 'sync-seek';
  activeGroup: ActiveGroupSession;
  player: DiverTrenchStats;
};

export type ReportFoundRequest = {
  trenchId: string;
  groupId: string;
  targetSeatIndex: number;
  seekElapsedSec: number;
  sonarPingsUsed: number;
  maxDepthMeters: number;
  ghostTrailPoints?: Array<[number, number, number]>;
};

export type ReportFoundResponse = {
  type: 'report-found';
  ok: boolean;
  activeGroup: ActiveGroupSession;
  completedMatch: boolean;
  isNewTrenchBest: boolean;
  isNewTrenchCrown: boolean;
  crackedBounty?: boolean;
  breakdown: GroupScoreBreakdown | null;
  shareText: string | null;
  player: DiverTrenchStats;
  honors: DiverHonorsState;
  newlyEarnedHonors: RedditHonorId[];
  trenchLeaderboard: LeaderboardEntry[];
  cumulativeLeaderboard: LeaderboardEntry[];
  weeklyLeaderboard?: LeaderboardEntry[];
  openGroups: OpenGroupSummary[];
  bounties?: TrenchBountySpot[];
  closestRivals?: RankedRivalPeer[];
  huntInvites?: HuntInviteSummary[];
};

export type ThreadCommentsResponse = {
  type: 'thread-comments';
  scope: 'squad' | 'post';
  groupName?: string | null;
  rootAuthor?: string | null;
  comments: ThreadSquadComment[];
};

export type EquipFlairRequest = {
  honorId: RedditHonorId;
};

export type EquipFlairResponse = {
  type: 'equip-flair';
  ok: boolean;
  redditSynced: boolean;
  message: string;
  honors: DiverHonorsState;
};

export type OptInNotificationsResponse = {
  type: 'optin-notifications';
  ok: boolean;
  optedIn: boolean;
  message: string;
};

export type ShareCommentRequest = {
  trenchId: string;
  groupId?: string | null;
  shareText: string;
  mediaDataUrl?: string | null;
  mediaKind?: 'image' | 'gif' | null;
  blurSpoiler?: boolean;
  caption?: string | null;
};

export type ShareCommentResponse = {
  type: 'share-comment';
  ok: boolean;
  isReply?: boolean;
  parentAuthor?: string | null;
  mediaAttached?: boolean;
  message: string;
};

export type DropBottleRequest = {
  trenchId: string;
  groupId: string;
  x: number;
  y: number;
  z: number;
  text: string;
};

export type DropBottleResponse = {
  type: 'drop-bottle';
  ok: boolean;
  bottle: BottleMessage | null;
  activeGroup: ActiveGroupSession | null;
  message: string;
};

export type RateHideRequest = {
  trenchId: string;
  groupId: string;
  targetSeatIndex: number;
};

export type RateHideResponse = {
  type: 'rate-hide';
  ok: boolean;
  bonusAwarded: number;
  activeGroup: ActiveGroupSession | null;
  message: string;
};
