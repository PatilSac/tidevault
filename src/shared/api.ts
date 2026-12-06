import type {
  ArtifactKind,
  ArtifactPlacement,
  CamoPropPlacement,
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

export type FeedRagebaitEntry = {
  id: string;
  username: string;
  snoovatarUrl?: string | null;
  seekTimeSec: number;
  score: number;
  text: string;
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
  kind?: 'bottle' | 'reveal_marker';
  relicKind?: ArtifactKind;
  originalHider?: string;
  originalTease?: string | null;
  banterId?: string;
  needsMessage?: boolean; // true -> shows floating '?' badge until finder clicks to drop a note!
  challengeRaised?: boolean; // true ONLY once the finder actually re-hides this relic!
  volleyCount?: number; // back-and-forth pass streak among divers!
};

export type RelicBanterReply = {
  id: string;
  author: string;
  text: string;
  createdAtMs: number;
  fromReddit?: boolean;
};

export type RelicBanterThread = {
  banterId: string;
  relicKind: ArtifactKind;
  seatIndex: number;
  originalHider: string;
  finderUsername: string;
  foundAt: {
    x: number;
    y: number;
    z: number;
    depthMeters: number;
    zoneHint: string;
  };
  newHideSpot: {
    depthMeters: number;
    zoneHint: string;
    craftScore: number;
    groupId: string;
  } | null;
  originalTease: string;
  finderTaunt: string;
  commentId: string | null;
  groupId: string;
  trenchId: string;
  createdAtMs: number;
  updatedAtMs: number;
  replies: RelicBanterReply[];
  canHuntNewSpot?: boolean;
  challengeRaised?: boolean;
  volleyCount?: number;
};

export type SafetySettings = {
  quietMode: boolean;
  blockedUsers: string[];
};

export type TargetHiderInfo = {
  seatIndex: number;
  kind: ArtifactKind;
  hiderUsername: string | null;
  source: 'squadmate' | 'trench_pool' | 'bot';
};

export type CounterHuntOpportunity = {
  groupId: string;
  groupName: string;
  trenchId: string;
  newHiders: Array<{
    seatIndex: number;
    username: string;
    kind: ArtifactKind;
    depthMeters: number;
    zoneHint: string;
  }>;
  createdAtMs: number;
};

export type RevealedRelicHider = {
  seatIndex: number;
  kind: ArtifactKind;
  username: string;
  teaseNote: string;
  depthMeters: number;
  zoneHint: string;
  isFromEarlierWindow?: boolean;
};

export type ActiveGroupSession = {
  trenchId: string;
  groupId: string;
  groupName: string;
  mySeatIndex: number;
  myArtifactKind: ArtifactKind;
  phase: 'hide' | 'seek' | 'completed';
  humanMembers: string[]; // background cohort divers
  openSeatsCount: number;
  myPlacement: ArtifactPlacement | null;
  myHiddenPlacements?: ArtifactPlacement[]; // 1..4 relics re-hidden by this diver in Step 2
  hiddenSeatIndices?: number[]; // seat indices (0..3) already re-hidden in Step 2
  totalTargets?: number; // 4 in standard Seek-4-then-Re-Hide flow (or 1..4 in Counter-Hunt)
  targetPlacements: ArtifactPlacement[]; // 4 hidden relics across the reef (no hider leak before found!)
  targetHiders?: TargetHiderInfo[]; // optional post-reveal hider metadata
  revealedHiders?: RevealedRelicHider[]; // real players whose relics you have ALREADY uncovered this dive!
  foundSeatIndices: number[]; // relics already found by me
  tippedSeatIndices: number[]; // relics thanked/rated as Sneakiest Spot
  bottles: BottleMessage[];
  ghostTrails?: GhostTrailRecord[];
  isBountyChallenge?: boolean;
  bountyTargetUsername?: string | null;
  challengeHostUsername?: string | null; // clearly displayed on HUD when hunting a rival's challenge!
  challengeNote?: string | null;
  nudgeBanterId?: string | null; // set when diving back in response to a Hider Reveal / Re-Hide nudge
  nudgeRelicKind?: ArtifactKind | null;
  isQuietDive?: boolean; // true when player chose Solo / Quiet Reef mode (zero player nudges or banter)
  isCounterHunt?: boolean; // diving back to hunt a rival's newly re-hidden relic(s)
  counterHuntSeats?: number[]; // specific rival seat indices to hunt in this Counter-Hunt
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
  hostHasHidden?: boolean;
  hostArtifactKind?: ArtifactKind | null;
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
  counterHunts?: CounterHuntOpportunity[];
  banterThreads?: RelicBanterThread[];
  safety?: SafetySettings;
  trenchLeaderboard: LeaderboardEntry[];
  cumulativeLeaderboard: LeaderboardEntry[];
  weeklyLeaderboard?: LeaderboardEntry[];
  recentActivity?: StartupActivityItem[];
  feedBaits?: FeedRagebaitEntry[];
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
  counterHunts?: CounterHuntOpportunity[];
};

export type CreateHuntInviteRequest = {
  trenchId: string;
  groupId?: string | null;
  note?: string | null;
};

export type CreateHuntInviteResponse = {
  type: 'create-hunt-invite';
  ok: boolean;
  requiresHideFirst?: boolean;
  message: string;
  commentPosted?: boolean;
  invite: HuntInviteSummary | null;
  activeGroup: ActiveGroupSession | null;
  openGroups: OpenGroupSummary[];
  huntInvites: HuntInviteSummary[];
  counterHunts?: CounterHuntOpportunity[];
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
  counterHunts?: CounterHuntOpportunity[];
};

export type StartCounterHuntRequest = {
  trenchId: string;
  groupId: string;
};

export type StartCounterHuntResponse = {
  type: 'start-counter-hunt';
  ok: boolean;
  message: string;
  activeGroup: ActiveGroupSession | null;
  openGroups: OpenGroupSummary[];
  counterHunts: CounterHuntOpportunity[];
};

export type SubmitHideRequest = {
  trenchId: string;
  groupId: string;
  seatIndex?: number; // 0..3: lets diver choose any of the 4 relics to re-hide in Step 2!
  teaseNote?: string | null;
  placement: Omit<ArtifactPlacement, 'seatIndex' | 'kind' | 'craftScore' | 'zoneHint'>;
};

export type SubmitHideResponse = {
  type: 'submit-hide';
  ok: boolean;
  message?: string;
  canFinishNow?: boolean;
  completedMatch?: boolean;
  placedRelicId?: string | null;
  redditCommentPosted?: boolean;
  activeGroup: ActiveGroupSession;
  breakdown?: GroupScoreBreakdown | null;
  shareText?: string | null;
  isNewTrenchBest?: boolean;
  isNewTrenchCrown?: boolean;
  honors?: DiverHonorsState;
  newlyEarnedHonors?: RedditHonorId[];
  crackedHiders?: RevealedRelicHider[];
  player: DiverTrenchStats;
  trenchLeaderboard: LeaderboardEntry[];
  cumulativeLeaderboard: LeaderboardEntry[];
  weeklyLeaderboard?: LeaderboardEntry[];
  openGroups?: OpenGroupSummary[];
  closestRivals?: RankedRivalPeer[];
  huntInvites?: HuntInviteSummary[];
  counterHunts?: CounterHuntOpportunity[];
  banterThreads?: RelicBanterThread[];
};

export type FinishDiveRequest = {
  trenchId: string;
  groupId: string;
  teaseNote?: string | null;
};

export type FinishDiveResponse = {
  type: 'finish-dive';
  ok: boolean;
  message?: string;
  breakdown: GroupScoreBreakdown;
  shareText: string;
  isNewTrenchBest: boolean;
  isNewTrenchCrown: boolean;
  crackedHiders: RevealedRelicHider[];
  placedRelicIds: string[];
  player: DiverTrenchStats;
  honors: DiverHonorsState;
  newlyEarnedHonors: RedditHonorId[];
  trenchLeaderboard: LeaderboardEntry[];
  cumulativeLeaderboard: LeaderboardEntry[];
  weeklyLeaderboard?: LeaderboardEntry[];
  closestRivals: RankedRivalPeer[];
  huntInvites: HuntInviteSummary[];
  counterHunts: CounterHuntOpportunity[];
  banterThreads?: RelicBanterThread[];
};

export type SendBanterReplyRequest = {
  banterId: string;
  text: string;
  postToReddit?: boolean;
};

export type SendBanterReplyResponse = {
  type: 'banter-reply';
  ok: boolean;
  message: string;
  commentPosted?: boolean;
  dailyBanterRemaining?: number;
  thread: RelicBanterThread | null;
  banterThreads: RelicBanterThread[];
};

export type PostRehideTauntRequest = {
  trenchId: string;
  groupId: string;
  text: string;
  seekTimeSec?: number;
  score?: number;
  postToReddit?: boolean;
};

export type PostRehideTauntResponse = {
  type: 'rehide-taunt';
  ok: boolean;
  message: string;
  commentPosted?: boolean;
  dailyBanterRemaining?: number;
  feedBait?: FeedRagebaitEntry | null;
  notifiedUsers: string[];
  banterThreads: RelicBanterThread[];
};

export type StartBanterHuntRequest = {
  banterId: string;
};

export type StartBanterHuntResponse = {
  type: 'start-banter-hunt';
  ok: boolean;
  message: string;
  activeGroup: ActiveGroupSession | null;
  banterThreads: RelicBanterThread[];
};

export type GetBanterInboxResponse = {
  type: 'banter-inbox';
  banterThreads: RelicBanterThread[];
  safety: SafetySettings;
};

export type UpdateSafetyRequest = {
  action: 'set_quiet' | 'block_user' | 'unblock_user';
  quietMode?: boolean;
  username?: string;
};

export type UpdateSafetyResponse = {
  type: 'safety-update';
  ok: boolean;
  message: string;
  safety: SafetySettings;
};

export type SaveFoundBottleNoteRequest = {
  trenchId: string;
  groupId: string;
  seatIndex: number;
  text: string;
  postToReddit?: boolean;
};

export type SaveFoundBottleNoteResponse = {
  type: 'found-bottle-note';
  ok: boolean;
  message: string;
  bottle: BottleMessage | null;
  activeGroup: ActiveGroupSession | null;
  banterThreads: RelicBanterThread[];
};

export type UpdateTeaseRequest = {
  trenchId: string;
  groupId: string;
  teaseNote: string;
};

export type UpdateTeaseResponse = {
  type: 'update-tease';
  ok: boolean;
  message: string;
};

export type DiveMode = 'past' | 'new';

export type StartNewDiveRequest = {
  forceQuiet?: boolean;
  diveMode?: DiveMode;
};

export type StartNewDiveResponse = {
  type: 'start-new-dive';
  ok: boolean;
  message?: string;
  diveMode?: DiveMode;
  activeGroup: ActiveGroupSession;
  closestRivals: RankedRivalPeer[];
  huntInvites: HuntInviteSummary[];
  counterHunts: CounterHuntOpportunity[];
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
  foundAtPos?: { x: number; y: number; z: number } | null;
  ghostTrailPoints?: Array<[number, number, number]>;
};

export type ReportFoundResponse = {
  type: 'report-found';
  ok: boolean;
  activeGroup: ActiveGroupSession;
  completedMatch: boolean;
  readyToRehide?: boolean; // true right after finding the 4th relic -> enters Step 2 (Re-Hide & Ragebait!)
  revealedHider?: RevealedRelicHider | null; // live hider reveal when uncovering another Redditor's relic!
  revealedBanterId?: string | null; // links the newly left Found-Spot Reveal Bottle to its banter thread
  foundBottle?: BottleMessage | null; // glowing '?' bottle dropped right at the spot where relic was collected!
  banterThreads?: RelicBanterThread[];
  isCounterHunt?: boolean;
  counterHuntBonusPts?: number;
  caughtRivalUsernames?: string[];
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
  counterHunts?: CounterHuntOpportunity[];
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

export type SaveCamoPropsRequest = {
  trenchId: string;
  groupId: string;
  seatIndex: number;
  camoProps: CamoPropPlacement[];
};

export type SaveCamoPropsResponse = {
  type: 'save-camo-props';
  ok: boolean;
  message: string;
  craftScore: number;
  activeGroup: ActiveGroupSession | null;
};
