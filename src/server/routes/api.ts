import { Hono } from 'hono';
import {
  RichTextBuilder,
  context,
  media,
  notifications,
  realtime,
  reddit,
  redis,
} from '@devvit/web/server';
import {
  ARTIFACT_CATALOG,
  GROUP_MAX_PLAYERS,
  SURFACE_Y,
  WORLD_HALF_X,
  WORLD_HALF_Z,
  buildDailyDive,
  classifyZoneHint,
  computeHideCraftScore,
  generateBotPlacementsForGroup,
  generateGroupName,
  getArtifactForSeat,
  getTrenchSlotInfo,
  validateArtifactPlacement,
  type ArtifactKind,
  type ArtifactPlacement,
  type CamoSurfaceType,
  type DailyDiveSpec,
  type OceanBiomeId,
} from '../../shared/dailyDive';
import {
  evaluateExceptionalHonors,
  getHonorDef,
  isRedditHonorId,
  type DiverHonorsState,
  type RedditHonorId,
} from '../../shared/honors';
import {
  buildGroupShareText,
  calculateGroupScore,
  computeSingleSeekDefenseAward,
  type MedalRank,
} from '../../shared/scoring';
import type {
  ActiveGroupSession,
  BottleMessage,
  DiverTrenchStats,
  DropBottleRequest,
  DropBottleResponse,
  EquipFlairRequest,
  EquipFlairResponse,
  GhostTrailRecord,
  JoinGroupRequest,
  JoinGroupResponse,
  LeaderboardEntry,
  OpenGroupSummary,
  OptInNotificationsResponse,
  RateHideRequest,
  RateHideResponse,
  ReportFoundRequest,
  ReportFoundResponse,
  ShareCommentRequest,
  ShareCommentResponse,
  StartupActivityItem,
  SubmitHideRequest,
  SubmitHideResponse,
  SyncSeekRequest,
  SyncSeekResponse,
  ThreadCommentsResponse,
  ThreadSquadComment,
  TrenchBountySpot,
  TrenchInitResponse,
  TrenchSummaryStats,
} from '../../shared/api';

type ErrorResponse = {
  status: 'error';
  message: string;
};

type GroupSeatRecord = {
  seatIndex: number;
  kind: ArtifactKind;
  humanUserKey: string | null;
  humanUsername: string | null;
  joinedAtMs: number | null;
  placement: ArtifactPlacement;
  placementIsHuman: boolean; // Kept internal on server; never projected into client target lists
  hideSubmittedAtMs: number | null;
  seekStartedAtMs: number | null;
  foundTargetSeats: number[];
  sonarPingsUsed: number;
  seekTimeSec: number;
  seekTotalScore: number;
  hideDefenseScore: number;
  completedAtMs: number | null;
  awardedDefenseToSeats: number[];
  tippedSeats?: number[];
  ghostTrail?: Array<[number, number, number]>;
  findsByOthersCount?: number;
};

type GroupMeta = {
  trenchId: string;
  groupId: string;
  groupSeq: number;
  groupName: string;
  createdAtMs: number;
  isBountyChallenge?: boolean;
  bountyTargetUsername?: string | null;
};

type GroupRecord = GroupMeta & {
  seats: GroupSeatRecord[];
  bottles: BottleMessage[];
};

type LeaderboardMeta = {
  medal: MedalRank;
  groupsCompleted: number;
  bestHideScore: number;
};

const OPEN_POOL_TARGET = 5;
const TRENCH_KEY_TTL_SEC = 60 * 60 * 72;
const WEEKLY_KEY_TTL_SEC = 60 * 60 * 24 * 21;

function getUtcWeekKey(dateKey: string): string {
  const ms = Date.parse(`${dateKey}T00:00:00Z`);
  const d = new Date(Number.isFinite(ms) ? ms : Date.now());
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const weekNo = Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function isRedditAccountId(id: string | undefined): id is `t2_${string}` {
  return typeof id === 'string' && id.startsWith('t2_');
}

function isRedditPostId(id: string | undefined): id is `t3_${string}` {
  return typeof id === 'string' && id.startsWith('t3_');
}

function isRedditCommentId(id: unknown): id is `t1_${string}` {
  return typeof id === 'string' && id.startsWith('t1_');
}

type GroupThreadAnchor = {
  commentId: `t1_${string}`;
  author: string;
};

function parseGroupThreadAnchor(raw: string | undefined): GroupThreadAnchor | null {
  if (!raw) return null;
  if (isRedditCommentId(raw)) {
    return { commentId: raw, author: 'diver' };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      isRecord(parsed) &&
      isRedditCommentId(parsed.commentId) &&
      typeof parsed.author === 'string'
    ) {
      return { commentId: parsed.commentId, author: parsed.author };
    }
  } catch {
    // Ignore malformed group comment anchor
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseMedalRank(value: string | undefined): MedalRank | null {
  if (value === 'S' || value === 'A' || value === 'B' || value === 'C') {
    return value;
  }
  return null;
}

function normalizeSurfaceType(value: unknown): CamoSurfaceType {
  if (value === 'sand' || value === 'rock' || value === 'coral' || value === 'wood') {
    return value;
  }
  return 'rock';
}

function countHumans(group: GroupRecord): number {
  let n = 0;
  for (const s of group.seats) {
    if (s.humanUserKey !== null) n++;
  }
  return n;
}

function openSortScore(humanCount: number, groupSeq: number): number {
  // Prioritize partially filled groups (3/4, 2/4, 1/4) ahead of fresh 0/4 bot groups
  return -humanCount * 1_000_000 + groupSeq;
}

async function getCachedSnoovatar(
  username: string,
  allowCurrentUserFallback = false
): Promise<string | null> {
  if (!username || username === 'diver') return null;
  const cacheKey = `tv:snoo:${username}`;
  try {
    const cached = await redis.get(cacheKey);
    if (cached !== undefined) {
      return cached === 'none' ? null : cached;
    }
    let fetched = await reddit.getSnoovatarUrl(username).catch(() => undefined);
    if ((!fetched || fetched.trim().length === 0) && allowCurrentUserFallback) {
      const currentUser = await reddit.getCurrentUser().catch(() => undefined);
      if (currentUser) {
        fetched = await currentUser.getSnoovatarUrl().catch(() => undefined);
      }
    }
    const val = fetched && fetched.trim().length > 0 ? fetched.trim() : null;
    await redis.set(cacheKey, val ?? 'none');
    await redis.expire(cacheKey, val ? 60 * 60 * 12 : 60 * 5);
    return val;
  } catch {
    return null;
  }
}

async function getDiverHonorsState(
  userKey: string,
  username: string,
  userId: string | undefined
): Promise<DiverHonorsState> {
  const [honorsHash, snoovatarUrl, optedIn] = await Promise.all([
    redis.hGetAll(`tv:honors:${userKey}`),
    getCachedSnoovatar(username, true),
    isRedditAccountId(userId)
      ? notifications.isOptedIn(userId).catch(() => false)
      : Promise.resolve(false),
  ]);

  let earnedHonors: RedditHonorId[] = [];
  if (honorsHash.earned) {
    try {
      const parsed: unknown = JSON.parse(honorsHash.earned);
      if (Array.isArray(parsed)) {
        earnedHonors = parsed.filter(isRedditHonorId);
      }
    } catch {
      // Ignore malformed honors JSON
    }
  }

  const equippedHonor = isRedditHonorId(honorsHash.equipped) ? honorsHash.equipped : null;

  return {
    earnedHonors,
    equippedHonor,
    snoovatarUrl,
    notificationsOptedIn: optedIn,
  };
}

async function createOpenGroup(trenchId: string, dive: DailyDiveSpec): Promise<GroupRecord> {
  const seq = await redis.incrBy(`tv:gseq:${trenchId}`, 1);
  const groupId = `${trenchId}-g${seq}`;
  const groupName = generateGroupName(seq, dive.seed);
  const groupSeed = (dive.seed ^ Math.imul(seq, 2654435761)) >>> 0;
  const botPlacements = generateBotPlacementsForGroup(dive, groupSeed);

  const seats: GroupSeatRecord[] = botPlacements.map((placement, idx) => ({
    seatIndex: idx,
    kind: getArtifactForSeat(idx).id,
    humanUserKey: null,
    humanUsername: null,
    joinedAtMs: null,
    placement,
    placementIsHuman: false,
    hideSubmittedAtMs: null,
    seekStartedAtMs: null,
    foundTargetSeats: [],
    sonarPingsUsed: 0,
    seekTimeSec: 0,
    seekTotalScore: 0,
    hideDefenseScore: 0,
    completedAtMs: null,
    awardedDefenseToSeats: [],
    tippedSeats: [],
  }));

  const meta: GroupMeta = {
    trenchId,
    groupId,
    groupSeq: seq,
    groupName,
    createdAtMs: Date.now(),
  };

  const metaKey = `tv:grpmeta:${groupId}`;
  const seatsKey = `tv:grpseats:${groupId}`;
  const openKey = `tv:open:${trenchId}`;

  const seatFields: Record<string, string> = {};
  for (const s of seats) {
    seatFields[String(s.seatIndex)] = JSON.stringify(s);
  }

  await Promise.all([
    redis.set(metaKey, JSON.stringify(meta)),
    redis.hSet(seatsKey, seatFields),
    redis.zAdd(openKey, { member: groupId, score: openSortScore(0, seq) }),
    redis.hIncrBy(`tv:tstats:${trenchId}`, 'totalGroups', 1),
  ]);

  await Promise.all([
    redis.expire(metaKey, TRENCH_KEY_TTL_SEC),
    redis.expire(seatsKey, TRENCH_KEY_TTL_SEC),
    redis.expire(openKey, TRENCH_KEY_TTL_SEC),
  ]);

  return { ...meta, seats, bottles: [] };
}

async function loadGroup(groupId: string): Promise<GroupRecord | null> {
  const [rawMeta, seatMap, defenseMap, bottleMap] = await Promise.all([
    redis.get(`tv:grpmeta:${groupId}`),
    redis.hGetAll(`tv:grpseats:${groupId}`),
    redis.hGetAll(`tv:grpdef:${groupId}`),
    redis.hGetAll(`tv:grpbottles:${groupId}`),
  ]);
  if (!rawMeta) return null;

  try {
    const parsedMeta: unknown = JSON.parse(rawMeta);
    if (
      !isRecord(parsedMeta) ||
      typeof parsedMeta.trenchId !== 'string' ||
      typeof parsedMeta.groupId !== 'string' ||
      typeof parsedMeta.groupSeq !== 'number' ||
      typeof parsedMeta.groupName !== 'string' ||
      typeof parsedMeta.createdAtMs !== 'number'
    ) {
      return null;
    }

    const seats: GroupSeatRecord[] = [];
    for (let i = 0; i < GROUP_MAX_PLAYERS; i++) {
      const rawSeat = seatMap[String(i)];
      if (!rawSeat) return null;
      const parsedSeat = JSON.parse(rawSeat) as GroupSeatRecord;
      const defRaw = defenseMap[String(i)];
      parsedSeat.hideDefenseScore = defRaw ? Number.parseInt(defRaw, 10) || 0 : 0;
      if (!Array.isArray(parsedSeat.tippedSeats)) {
        parsedSeat.tippedSeats = [];
      }
      seats.push(parsedSeat);
    }

    const bottles: BottleMessage[] = [];
    for (const rawB of Object.values(bottleMap)) {
      try {
        const b = JSON.parse(rawB) as BottleMessage;
        if (b && typeof b.id === 'string' && typeof b.text === 'string' && typeof b.x === 'number') {
          bottles.push(b);
        }
      } catch {
        // Ignore malformed bottle
      }
    }

    return {
      trenchId: parsedMeta.trenchId,
      groupId: parsedMeta.groupId,
      groupSeq: parsedMeta.groupSeq,
      groupName: parsedMeta.groupName,
      createdAtMs: parsedMeta.createdAtMs,
      ...(typeof parsedMeta.isBountyChallenge === 'boolean'
        ? { isBountyChallenge: parsedMeta.isBountyChallenge }
        : {}),
      ...(typeof parsedMeta.bountyTargetUsername === 'string'
        ? { bountyTargetUsername: parsedMeta.bountyTargetUsername }
        : {}),
      seats,
      bottles,
    };
  } catch {
    return null;
  }
}

async function saveSeatRecord(groupId: string, seat: GroupSeatRecord): Promise<void> {
  const seatsKey = `tv:grpseats:${groupId}`;
  await redis.hSet(seatsKey, { [String(seat.seatIndex)]: JSON.stringify(seat) });
  await redis.expire(seatsKey, TRENCH_KEY_TTL_SEC);
}

function toOpenGroupSummary(group: GroupRecord): OpenGroupSummary {
  const memberUsernames = group.seats
    .map((s) => s.humanUsername)
    .filter((u): u is string => typeof u === 'string' && u.length > 0);
  return {
    groupId: group.groupId,
    groupName: group.groupName,
    memberCount: memberUsernames.length,
    maxMembers: GROUP_MAX_PLAYERS,
    memberUsernames,
  };
}

function buildActiveGroupSession(group: GroupRecord, mySeatIndex: number): ActiveGroupSession {
  const mySeat = group.seats[mySeatIndex]!;
  const humanMembers = group.seats
    .map((s) => s.humanUsername)
    .filter((u): u is string => typeof u === 'string' && u.length > 0);

  const phase: 'hide' | 'seek' | 'completed' =
    mySeat.completedAtMs !== null
      ? 'completed'
      : mySeat.placementIsHuman
        ? 'seek'
        : 'hide';

  // Never include placementIsHuman or who placed which target artifact
  const targetPlacements: ArtifactPlacement[] = group.seats
    .filter((s) => s.seatIndex !== mySeatIndex)
    .map((s) => ({ ...s.placement }));

  const ghostTrails: GhostTrailRecord[] = group.seats
    .filter(
      (s) =>
        s.seatIndex !== mySeatIndex &&
        s.humanUsername &&
        Array.isArray(s.ghostTrail) &&
        s.ghostTrail.length >= 2
    )
    .map((s) => ({
      seatIndex: s.seatIndex,
      username: s.humanUsername as string,
      points: s.ghostTrail!.slice(0, 16),
    }));

  const hideCraft = mySeat.placementIsHuman ? mySeat.placement.craftScore : 0;
  const totalScore = mySeat.seekTotalScore + hideCraft + mySeat.hideDefenseScore;

  return {
    trenchId: group.trenchId,
    groupId: group.groupId,
    groupName: group.groupName,
    mySeatIndex,
    myArtifactKind: mySeat.kind,
    phase,
    humanMembers,
    openSeatsCount: Math.max(0, GROUP_MAX_PLAYERS - humanMembers.length),
    myPlacement: mySeat.placementIsHuman ? { ...mySeat.placement } : null,
    targetPlacements,
    foundSeatIndices: [...mySeat.foundTargetSeats],
    tippedSeatIndices: [...(mySeat.tippedSeats ?? [])],
    bottles: group.bottles,
    ghostTrails,
    ...(group.isBountyChallenge ? { isBountyChallenge: true } : {}),
    ...(group.bountyTargetUsername ? { bountyTargetUsername: group.bountyTargetUsername } : {}),
    seekStartedAtMs: mySeat.seekStartedAtMs,
    sonarPingsUsed: mySeat.sonarPingsUsed,
    hideDefenseScore: mySeat.hideDefenseScore,
    seekTotalScore: mySeat.seekTotalScore,
    totalScore,
  };
}

async function ensureAndListOpenGroups(
  trenchId: string,
  dive: DailyDiveSpec,
  excludeUserKey?: string
): Promise<OpenGroupSummary[]> {
  const openKey = `tv:open:${trenchId}`;
  const rawEntries = await redis.zRange(openKey, 0, 14, { by: 'rank' });
  const loaded = await Promise.all(rawEntries.map((e) => loadGroup(e.member)));

  const staleIds: string[] = [];
  const validGroups: GroupRecord[] = [];

  for (let i = 0; i < rawEntries.length; i++) {
    const id = rawEntries[i]!.member;
    const grp = loaded[i];
    if (!grp || countHumans(grp) >= GROUP_MAX_PLAYERS) {
      staleIds.push(id);
      continue;
    }
    validGroups.push(grp);
  }

  if (staleIds.length > 0) {
    await redis.zRem(openKey, staleIds);
  }

  const selectable = validGroups.filter(
    (g) => !excludeUserKey || !g.seats.some((s) => s.humanUserKey === excludeUserKey)
  );

  // Maintain 4–5 selectable open groups at all times regardless of player volume
  let guard = 0;
  while (selectable.length < OPEN_POOL_TARGET && guard < OPEN_POOL_TARGET) {
    const created = await createOpenGroup(trenchId, dive);
    selectable.push(created);
    guard++;
  }

  selectable.sort((a, b) => {
    const diff = countHumans(b) - countHumans(a);
    if (diff !== 0) return diff;
    return a.groupSeq - b.groupSeq;
  });

  return selectable.slice(0, OPEN_POOL_TARGET).map(toOpenGroupSummary);
}

async function readLeaderboard(lbKey: string, metaKey: string): Promise<LeaderboardEntry[]> {
  const [topEntries, metaMap] = await Promise.all([
    redis.zRange(lbKey, 0, 9, { by: 'rank', reverse: true }),
    redis.hGetAll(metaKey),
  ]);

  const snoovatars = await Promise.all(topEntries.map((e) => getCachedSnoovatar(e.member)));

  return topEntries.map((entry, idx) => {
    let meta: LeaderboardMeta = {
      medal: 'C',
      groupsCompleted: 1,
      bestHideScore: 0,
    };
    const rawMeta = metaMap[entry.member];
    if (rawMeta) {
      try {
        const json: unknown = JSON.parse(rawMeta);
        if (isRecord(json)) {
          meta = {
            medal: parseMedalRank(typeof json.medal === 'string' ? json.medal : undefined) ?? 'C',
            groupsCompleted: typeof json.groupsCompleted === 'number' ? json.groupsCompleted : 1,
            bestHideScore: typeof json.bestHideScore === 'number' ? json.bestHideScore : 0,
          };
        }
      } catch {
        // Ignore malformed leaderboard metadata
      }
    }

    return {
      rank: idx + 1,
      username: entry.member,
      score: Math.round(entry.score),
      medal: meta.medal,
      groupsCompleted: meta.groupsCompleted,
      bestHideScore: meta.bestHideScore,
      snoovatarUrl: snoovatars[idx] ?? null,
    };
  });
}

const VALID_BIOMES = new Set<string>([
  'sunlit_reef',
  'kelp_cathedral',
  'twilight_trench',
  'biolume_grotto',
  'sunken_shoal',
  'thermal_rift',
]);

function parseVisitedBiomes(raw: string | undefined): OceanBiomeId[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((b): b is OceanBiomeId => typeof b === 'string' && VALID_BIOMES.has(b));
    }
  } catch {
    // Ignore malformed biomes JSON
  }
  return [];
}

function getPrevUtcDateKey(dateKey: string): string {
  const ms = Date.parse(`${dateKey}T00:00:00Z`);
  if (!Number.isFinite(ms)) return '';
  const prev = new Date(ms - 24 * 60 * 60 * 1000);
  const y = prev.getUTCFullYear();
  const m = String(prev.getUTCMonth() + 1).padStart(2, '0');
  const d = String(prev.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function medalRankValue(medal: MedalRank): number {
  if (medal === 'S') return 4;
  if (medal === 'A') return 3;
  if (medal === 'B') return 2;
  return 1;
}

function pickHigherMedal(a: MedalRank, b: MedalRank): MedalRank {
  return medalRankValue(a) >= medalRankValue(b) ? a : b;
}

async function recordUsernameToUserId(
  username: string,
  userId: string | undefined
): Promise<void> {
  if (!username || username === 'diver' || !isRedditAccountId(userId)) return;
  try {
    await redis.set(`tv:uid:${username}`, userId);
  } catch {
    // Non-fatal lookup cache skip
  }
}

async function updateDiverStreakAndPassport(
  userKey: string,
  dateKey: string,
  biome: OceanBiomeId
): Promise<{
  currentStreakDays: number;
  bestStreakDays: number;
  visitedBiomes: OceanBiomeId[];
}> {
  const profKey = `tv:uprof:${userKey}`;
  const prof = await redis.hGetAll(profKey);
  const lastDate = prof.lastDiveDate ?? '';
  let streak = Number.parseInt(prof.streakDays ?? '0', 10) || 0;
  let best = Number.parseInt(prof.bestStreak ?? '0', 10) || 0;

  if (lastDate === dateKey) {
    streak = Math.max(1, streak);
  } else if (lastDate === getPrevUtcDateKey(dateKey)) {
    streak = Math.max(1, streak + 1);
  } else {
    streak = 1;
  }
  best = Math.max(best, streak);

  const visited = parseVisitedBiomes(prof.visitedBiomes);
  if (!visited.includes(biome)) {
    visited.push(biome);
  }

  await redis.hSet(profKey, {
    streakDays: String(streak),
    bestStreak: String(best),
    lastDiveDate: dateKey,
    visitedBiomes: JSON.stringify(visited),
  });

  return {
    currentStreakDays: streak,
    bestStreakDays: best,
    visitedBiomes: visited,
  };
}

async function upsertBountySpot(
  trenchId: string,
  group: GroupRecord,
  seat: GroupSeatRecord
): Promise<void> {
  if (!seat.placementIsHuman || !seat.humanUsername || seat.humanUsername === 'diver') return;
  if (seat.placement.craftScore < 650 && seat.hideDefenseScore <= 0) return;

  const bountyKey = `tv:bounties:${trenchId}`;
  const spot: TrenchBountySpot = {
    groupId: group.groupId,
    groupName: group.groupName,
    seatIndex: seat.seatIndex,
    hiderUsername: seat.humanUsername,
    kind: seat.kind,
    depthMeters: Math.round(Math.max(4, -seat.placement.y)),
    zoneHint: seat.placement.zoneHint || 'Canyon Cover',
    craftScore: seat.placement.craftScore,
    defenseScore: seat.hideDefenseScore,
    findsCount: seat.findsByOthersCount ?? 0,
    isOpenGroup: countHumans(group) < GROUP_MAX_PLAYERS,
  };

  await redis.hSet(bountyKey, { [`${group.groupId}:${seat.seatIndex}`]: JSON.stringify(spot) });
  await redis.expire(bountyKey, TRENCH_KEY_TTL_SEC);
}

async function listTopBounties(
  trenchId: string,
  excludeUsername?: string
): Promise<TrenchBountySpot[]> {
  const [bountyMap, openIds] = await Promise.all([
    redis.hGetAll(`tv:bounties:${trenchId}`),
    redis.zRange(`tv:open:${trenchId}`, 0, 20, { by: 'rank' }),
  ]);
  const openSet = new Set(openIds.map((e) => e.member));
  const spots: TrenchBountySpot[] = [];

  for (const raw of Object.values(bountyMap)) {
    try {
      const parsed = JSON.parse(raw) as TrenchBountySpot;
      if (!parsed || typeof parsed.groupId !== 'string' || typeof parsed.hiderUsername !== 'string') {
        continue;
      }
      if (excludeUsername && parsed.hiderUsername === excludeUsername) continue;
      spots.push({
        ...parsed,
        isOpenGroup: openSet.has(parsed.groupId),
      });
    } catch {
      // Ignore malformed bounty
    }
  }

  spots.sort((a, b) => {
    const scoreA = a.defenseScore * 2 + a.craftScore - a.findsCount * 35;
    const scoreB = b.defenseScore * 2 + b.craftScore - b.findsCount * 35;
    return scoreB - scoreA;
  });

  const top = spots.slice(0, 3);
  const avatars = await Promise.all(top.map((s) => getCachedSnoovatar(s.hiderUsername)));
  return top.map((s, i) => ({
    ...s,
    hiderSnoovatarUrl: avatars[i] ?? null,
  }));
}

async function recordStartupActivity(
  trenchId: string,
  item: Omit<StartupActivityItem, 'id' | 'createdAtMs' | 'snoovatarUrl'>
): Promise<void> {
  if (!item.username || item.username === 'diver') return;
  try {
    const now = Date.now();
    const actKey = `tv:activity:${trenchId}`;
    const entry: StartupActivityItem = {
      id: `${now}-${Math.floor(Math.random() * 1000)}`,
      username: item.username,
      text: item.text,
      kind: item.kind,
      createdAtMs: now,
    };
    await redis.zAdd(actKey, { member: JSON.stringify(entry), score: now });
    const count = await redis.zCard(actKey);
    if (count > 12) {
      await redis.zRemRangeByRank(actKey, 0, count - 13);
    }
    await redis.expire(actKey, TRENCH_KEY_TTL_SEC);
  } catch {
    // Non-fatal activity log skip
  }
}

async function listRecentActivity(trenchId: string): Promise<StartupActivityItem[]> {
  try {
    const rawEntries = await redis.zRange(`tv:activity:${trenchId}`, 0, 7, {
      by: 'rank',
      reverse: true,
    });
    const parsedList: StartupActivityItem[] = [];
    for (const r of rawEntries) {
      try {
        const parsed = JSON.parse(r.member) as StartupActivityItem;
        if (parsed && typeof parsed.username === 'string' && typeof parsed.text === 'string') {
          parsedList.push(parsed);
        }
      } catch {
        // Ignore malformed activity item
      }
    }
    const avatars = await Promise.all(parsedList.map((p) => getCachedSnoovatar(p.username)));
    return parsedList.map((p, idx) => ({
      ...p,
      snoovatarUrl: avatars[idx] ?? null,
    }));
  } catch {
    return [];
  }
}

async function createBountyChallengeGroup(params: {
  trenchId: string;
  sourceGroup: GroupRecord;
  challengerKey: string;
  challengerName: string;
  bountyTargetUsername: string;
}): Promise<GroupRecord> {
  const { trenchId, sourceGroup, challengerKey, challengerName, bountyTargetUsername } = params;
  const seq = await redis.incrBy(`tv:gseq:${trenchId}`, 1);
  const groupId = `${trenchId}-b${seq}`;
  const groupName = `💀 ${sourceGroup.groupName} Bounty`;
  const now = Date.now();

  const sourceSeats = sourceGroup.seats;
  // Challenger takes seat 0 (if bounty hider isn't on seat 0) else seat 3
  const bountyIdx = sourceSeats.findIndex((s) => s.humanUsername === bountyTargetUsername);
  const mySeatIdx = bountyIdx === 0 ? 3 : 0;

  const seats: GroupSeatRecord[] = sourceSeats.map((orig, idx) => {
    if (idx === mySeatIdx) {
      return {
        seatIndex: idx,
        kind: getArtifactForSeat(idx).id,
        humanUserKey: challengerKey,
        humanUsername: challengerName,
        joinedAtMs: now,
        placement: { ...orig.placement, seatIndex: idx, kind: getArtifactForSeat(idx).id },
        placementIsHuman: false,
        hideSubmittedAtMs: null,
        seekStartedAtMs: null,
        foundTargetSeats: [],
        sonarPingsUsed: 0,
        seekTimeSec: 0,
        seekTotalScore: 0,
        hideDefenseScore: 0,
        completedAtMs: null,
        awardedDefenseToSeats: [],
        tippedSeats: [],
      };
    }
    return {
      ...orig,
      placement: { ...orig.placement },
      foundTargetSeats: [],
      awardedDefenseToSeats: [],
      tippedSeats: [],
      ghostTrail: orig.ghostTrail ? [...orig.ghostTrail] : undefined,
    };
  });

  const meta: GroupMeta = {
    trenchId,
    groupId,
    groupSeq: seq,
    groupName,
    createdAtMs: now,
    isBountyChallenge: true,
    bountyTargetUsername,
  };

  const metaKey = `tv:grpmeta:${groupId}`;
  const seatsKey = `tv:grpseats:${groupId}`;
  const seatFields: Record<string, string> = {};
  for (const s of seats) {
    seatFields[String(s.seatIndex)] = JSON.stringify(s);
  }
  await Promise.all([
    redis.set(metaKey, JSON.stringify(meta)),
    redis.hSet(seatsKey, seatFields),
    redis.set(
      `tv:uactive:${trenchId}:${challengerKey}`,
      JSON.stringify({ groupId, seatIndex: mySeatIdx })
    ),
  ]);
  await Promise.all([
    redis.expire(metaKey, TRENCH_KEY_TTL_SEC),
    redis.expire(seatsKey, TRENCH_KEY_TTL_SEC),
    redis.expire(`tv:uactive:${trenchId}:${challengerKey}`, TRENCH_KEY_TTL_SEC),
  ]);

  return { ...meta, seats, bottles: [...sourceGroup.bottles] };
}

async function maybeNotifyCrownDethroned(params: {
  postId: `t3_${string}`;
  trenchId: string;
  trenchName: string;
  prevLeaderUsername: string;
  newLeaderUsername: string;
  newScore: number;
  prevScore: number;
}): Promise<void> {
  const { postId, trenchId, trenchName, prevLeaderUsername, newLeaderUsername, newScore, prevScore } =
    params;
  if (!prevLeaderUsername || prevLeaderUsername === newLeaderUsername || prevLeaderUsername === 'diver') {
    return;
  }
  try {
    const targetUserId = await redis.get(`tv:uid:${prevLeaderUsername}`);
    if (!isRedditAccountId(targetUserId)) return;
    const opted = await notifications.isOptedIn(targetUserId);
    if (!opted) return;

    const cdKey = `tv:notifcd:${trenchId}:crown:${targetUserId}`;
    const lock = await redis.set(cdKey, '1', {
      nx: true,
      expiration: new Date(Date.now() + 20 * 60 * 1000),
    });
    if (lock !== 'OK') return;

    const diff = Math.max(1, newScore - Math.max(0, prevScore));
    await notifications.enqueue({
      title: `👑 Your ${trenchName} Crown Was Stolen!`,
      body: `u/${newLeaderUsername} topped your #1 Trench score by +${diff.toLocaleString()} pts (${newScore.toLocaleString()} pts). Dive back in to reclaim the crown!`,
      recipients: [
        {
          userId: targetUserId,
          link: postId,
          data: {},
        },
      ],
    });
  } catch {
    // Non-fatal crown alert skip
  }
}

async function getDiverTrenchStats(
  trenchId: string,
  dateKey: string,
  userKey: string,
  username: string
): Promise<DiverTrenchStats> {
  const trenchLbKey = `tv:trench_lb:${trenchId}`;
  const [userProfile, dailyProfile, trenchScoreRaw, trenchAscRank, totalInTrench, commentFlag] =
    await Promise.all([
      redis.hGetAll(`tv:uprof:${userKey}`),
      redis.hGetAll(`tv:uday:${dateKey}:${userKey}`),
      redis.zScore(trenchLbKey, username),
      redis.zRank(trenchLbKey, username),
      redis.zCard(trenchLbKey),
      redis.get(`tv:ucomment:${trenchId}:${userKey}`),
    ]);

  const trenchBestScore =
    typeof trenchScoreRaw === 'number' ? Math.round(trenchScoreRaw) : null;
  const trenchRank =
    trenchAscRank !== undefined && totalInTrench > 0 ? totalInTrench - trenchAscRank : null;

  return {
    username,
    trenchBestScore,
    trenchRank,
    cumulativeTodayScore: Number.parseInt(dailyProfile.cumulScore ?? '0', 10) || 0,
    allTimeScore: Number.parseInt(userProfile.allTimeScore ?? '0', 10) || 0,
    groupsCompletedInTrench: Number.parseInt(dailyProfile[`t:${trenchId}:done`] ?? '0', 10) || 0,
    groupsCompletedToday: Number.parseInt(dailyProfile.groupsDone ?? '0', 10) || 0,
    commentedToday: commentFlag === '1',
    currentStreakDays: Number.parseInt(userProfile.streakDays ?? '0', 10) || 0,
    bestStreakDays: Number.parseInt(userProfile.bestStreak ?? '0', 10) || 0,
    visitedBiomes: parseVisitedBiomes(userProfile.visitedBiomes),
  };
}

async function getActiveGroupForUser(
  trenchId: string,
  userKey: string
): Promise<{ group: GroupRecord; seatIndex: number } | null> {
  const raw = await redis.get(`tv:uactive:${trenchId}:${userKey}`);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      !isRecord(parsed) ||
      typeof parsed.groupId !== 'string' ||
      typeof parsed.seatIndex !== 'number'
    ) {
      return null;
    }
    const group = await loadGroup(parsed.groupId);
    if (!group) return null;
    const seat = group.seats[parsed.seatIndex];
    if (!seat || seat.humanUserKey !== userKey || seat.completedAtMs !== null) {
      return null;
    }
    return { group, seatIndex: parsed.seatIndex };
  } catch {
    return null;
  }
}

async function getTrenchSummaryStats(trenchId: string): Promise<TrenchSummaryStats> {
  const [tStatsHash, openCount, totalDivers] = await Promise.all([
    redis.hGetAll(`tv:tstats:${trenchId}`),
    redis.zCard(`tv:open:${trenchId}`),
    redis.zCard(`tv:trench_lb:${trenchId}`),
  ]);
  return {
    activeGroupsCount: Number.parseInt(tStatsHash.totalGroups ?? '0', 10) || 0,
    openGroupsCount: openCount,
    totalDiversInTrench: totalDivers,
    completedRunsInTrench: Number.parseInt(tStatsHash.completedRuns ?? '0', 10) || 0,
  };
}

async function updatePlayerScoreBoards(params: {
  trenchId: string;
  dateKey: string;
  userKey: string;
  username: string;
  groupTotalScore: number;
  deltaIncrementalScore: number;
  hideScore: number;
  medal: MedalRank;
  groupsCompletedIncrement: number;
}): Promise<{
  isNewTrenchBest: boolean;
  isNewTrenchCrown: boolean;
  dethronedUsername: string | null;
  dethronedScore: number;
  trenchLeaderboard: LeaderboardEntry[];
  cumulativeLeaderboard: LeaderboardEntry[];
  weeklyLeaderboard: LeaderboardEntry[];
}> {
  const {
    trenchId,
    dateKey,
    userKey,
    username,
    groupTotalScore,
    deltaIncrementalScore,
    hideScore,
    medal,
    groupsCompletedIncrement,
  } = params;

  const weekKey = getUtcWeekKey(dateKey);
  const trenchLbKey = `tv:trench_lb:${trenchId}`;
  const trenchMetaKey = `tv:trench_meta:${trenchId}`;
  const cumulLbKey = `tv:cumul_lb:${dateKey}`;
  const cumulMetaKey = `tv:cumul_meta:${dateKey}`;
  const weekLbKey = `tv:week_lb:${weekKey}`;
  const weekMetaKey = `tv:week_meta:${weekKey}`;

  const [
    prevTrenchScoreRaw,
    prevTopList,
    dailyHash,
    prevTrenchMetaRaw,
    prevCumulMetaRaw,
    prevWeekMetaRaw,
  ] = await Promise.all([
    redis.zScore(trenchLbKey, username),
    redis.zRange(trenchLbKey, 0, 0, { by: 'rank', reverse: true }),
    redis.hGetAll(`tv:uday:${dateKey}:${userKey}`),
    redis.hGet(trenchMetaKey, username),
    redis.hGet(cumulMetaKey, username),
    redis.hGet(weekMetaKey, username),
  ]);

  const parsePrevMeta = (raw: string | undefined): LeaderboardMeta => {
    if (!raw) return { medal: 'C', groupsCompleted: 0, bestHideScore: 0 };
    try {
      const json: unknown = JSON.parse(raw);
      if (isRecord(json)) {
        return {
          medal:
            (typeof json.medal === 'string' ? parseMedalRank(json.medal) : null) ?? 'C',
          groupsCompleted: typeof json.groupsCompleted === 'number' ? json.groupsCompleted : 0,
          bestHideScore: typeof json.bestHideScore === 'number' ? json.bestHideScore : 0,
        };
      }
    } catch {
      // Ignore malformed meta
    }
    return { medal: 'C', groupsCompleted: 0, bestHideScore: 0 };
  };

  const prevTrenchScore =
    typeof prevTrenchScoreRaw === 'number' ? Math.round(prevTrenchScoreRaw) : -1;
  const isNewTrenchBest = groupTotalScore > prevTrenchScore;
  const prevTop = prevTopList[0];
  const prevTopScore = prevTop ? Math.round(prevTop.score) : -1;
  const isNewTrenchCrown =
    isNewTrenchBest && (!prevTop || (groupTotalScore > prevTopScore && prevTop.member !== username));
  const dethronedUsername =
    isNewTrenchCrown && prevTop && prevTop.member !== username ? prevTop.member : null;

  const ops: Promise<unknown>[] = [];

  if (deltaIncrementalScore !== 0) {
    ops.push(redis.zIncrBy(cumulLbKey, username, deltaIncrementalScore));
    ops.push(redis.zIncrBy(weekLbKey, username, deltaIncrementalScore));
    ops.push(redis.hIncrBy(`tv:uday:${dateKey}:${userKey}`, 'cumulScore', deltaIncrementalScore));
    ops.push(redis.hIncrBy(`tv:uprof:${userKey}`, 'allTimeScore', deltaIncrementalScore));
  }

  if (groupsCompletedIncrement > 0) {
    ops.push(redis.hIncrBy(`tv:uday:${dateKey}:${userKey}`, 'groupsDone', groupsCompletedIncrement));
    ops.push(
      redis.hIncrBy(`tv:uday:${dateKey}:${userKey}`, `t:${trenchId}:done`, groupsCompletedIncrement)
    );
    ops.push(redis.hIncrBy(`tv:tstats:${trenchId}`, 'completedRuns', groupsCompletedIncrement));
  }

  const nextDoneCount =
    (Number.parseInt(dailyHash.groupsDone ?? '0', 10) || 0) + groupsCompletedIncrement;
  const prevCumulMeta = parsePrevMeta(prevCumulMetaRaw);
  const bestCumulMedal = pickHigherMedal(medal, prevCumulMeta.medal);
  const cumulMeta: LeaderboardMeta = {
    medal: bestCumulMedal,
    groupsCompleted: Math.max(1, nextDoneCount),
    bestHideScore: Math.max(hideScore, prevCumulMeta.bestHideScore),
  };
  ops.push(redis.hSet(cumulMetaKey, { [username]: JSON.stringify(cumulMeta) }));

  const prevWeekMeta = parsePrevMeta(prevWeekMetaRaw);
  const weekMeta: LeaderboardMeta = {
    medal: pickHigherMedal(medal, prevWeekMeta.medal),
    groupsCompleted: Math.max(1, prevWeekMeta.groupsCompleted + groupsCompletedIncrement),
    bestHideScore: Math.max(hideScore, prevWeekMeta.bestHideScore),
  };
  ops.push(redis.hSet(weekMetaKey, { [username]: JSON.stringify(weekMeta) }));

  if (isNewTrenchBest) {
    const prevTrenchMeta = parsePrevMeta(prevTrenchMetaRaw);
    const bestTrenchMedal = pickHigherMedal(medal, prevTrenchMeta.medal);
    const trenchMeta: LeaderboardMeta = {
      medal: bestTrenchMedal,
      groupsCompleted: Math.max(1, nextDoneCount),
      bestHideScore: Math.max(hideScore, prevTrenchMeta.bestHideScore),
    };
    ops.push(redis.zAdd(trenchLbKey, { member: username, score: groupTotalScore }));
    ops.push(redis.hSet(trenchMetaKey, { [username]: JSON.stringify(trenchMeta) }));
  }

  await Promise.all(ops);

  const expireOps: Promise<unknown>[] = [
    redis.expire(weekLbKey, WEEKLY_KEY_TTL_SEC),
    redis.expire(weekMetaKey, WEEKLY_KEY_TTL_SEC),
  ];
  if (isNewTrenchBest) {
    expireOps.push(
      redis.expire(trenchLbKey, TRENCH_KEY_TTL_SEC),
      redis.expire(trenchMetaKey, TRENCH_KEY_TTL_SEC)
    );
  }
  await Promise.all(expireOps);

  const [trenchLeaderboard, cumulativeLeaderboard, weeklyLeaderboard] = await Promise.all([
    readLeaderboard(trenchLbKey, trenchMetaKey),
    readLeaderboard(cumulLbKey, cumulMetaKey),
    readLeaderboard(weekLbKey, weekMetaKey),
  ]);

  return {
    isNewTrenchBest,
    isNewTrenchCrown,
    dethronedUsername,
    dethronedScore: prevTopScore,
    trenchLeaderboard,
    cumulativeLeaderboard,
    weeklyLeaderboard,
  };
}

export const api = new Hono();

api.get('/trench/init', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }

  try {
    const serverNowMs = Date.now();
    const trench = getTrenchSlotInfo(serverNowMs);
    const dive = buildDailyDive(trench.trenchId);
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    void recordUsernameToUserId(username, userId);

    const weekKey = getUtcWeekKey(trench.dateKey);
    const [
      player,
      honors,
      activeRef,
      openGroups,
      bounties,
      trenchLeaderboard,
      cumulativeLeaderboard,
      weeklyLeaderboard,
      recentActivity,
      stats,
    ] = await Promise.all([
      getDiverTrenchStats(trench.trenchId, trench.dateKey, userKey, username),
      getDiverHonorsState(userKey, username, userId),
      getActiveGroupForUser(trench.trenchId, userKey),
      ensureAndListOpenGroups(trench.trenchId, dive, userKey),
      listTopBounties(trench.trenchId, username),
      readLeaderboard(`tv:trench_lb:${trench.trenchId}`, `tv:trench_meta:${trench.trenchId}`),
      readLeaderboard(`tv:cumul_lb:${trench.dateKey}`, `tv:cumul_meta:${trench.dateKey}`),
      readLeaderboard(`tv:week_lb:${weekKey}`, `tv:week_meta:${weekKey}`),
      listRecentActivity(trench.trenchId),
      getTrenchSummaryStats(trench.trenchId),
    ]);

    return c.json<TrenchInitResponse>({
      type: 'trench-init',
      postId,
      serverNowMs,
      dive,
      player,
      honors,
      activeGroup: activeRef ? buildActiveGroupSession(activeRef.group, activeRef.seatIndex) : null,
      openGroups,
      bounties,
      trenchLeaderboard,
      cumulativeLeaderboard,
      weeklyLeaderboard,
      recentActivity,
      totalPlayersInTrench: stats.totalDiversInTrench,
      stats,
    });
  } catch (error) {
    console.error('API /trench/init error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Failed to initialize trench',
      },
      500
    );
  }
});

api.post('/group/join', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }

  try {
    const body = await c.req.json<JoinGroupRequest>();
    const trench = getTrenchSlotInfo();
    const dive = buildDailyDive(trench.trenchId);
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    void recordUsernameToUserId(username, userId);

    // Enforce trench session lock: return active unfinished group if player already has one
    const existingActive = await getActiveGroupForUser(trench.trenchId, userKey);
    if (existingActive) {
      const openGroups = await ensureAndListOpenGroups(trench.trenchId, dive, userKey);
      return c.json<JoinGroupResponse>({
        type: 'join-group',
        ok: true,
        message: `Resuming active squad ${existingActive.group.groupName}`,
        activeGroup: buildActiveGroupSession(existingActive.group, existingActive.seatIndex),
        openGroups,
      });
    }

    if (body.trenchId !== trench.trenchId) {
      const openGroups = await ensureAndListOpenGroups(trench.trenchId, dive, userKey);
      return c.json<ErrorResponse>(
        {
          status: 'error',
          message: `Trench rolled over — please pick from the new open squads (${openGroups.length} ready).`,
        },
        409
      );
    }

    const group = await loadGroup(body.groupId);
    if (!group || group.trenchId !== trench.trenchId) {
      const openGroups = await ensureAndListOpenGroups(trench.trenchId, dive, userKey);
      return c.json<JoinGroupResponse>(
        {
          type: 'join-group',
          ok: false,
          message: 'Squad no longer available. Pick another open squad below.',
          activeGroup: null,
          openGroups,
        },
        404
      );
    }

    const alreadySeatedIdx = group.seats.findIndex((s) => s.humanUserKey === userKey);
    if (alreadySeatedIdx >= 0) {
      const seat = group.seats[alreadySeatedIdx]!;
      if (seat.completedAtMs !== null) {
        const openGroups = await ensureAndListOpenGroups(trench.trenchId, dive, userKey);
        return c.json<JoinGroupResponse>(
          {
            type: 'join-group',
            ok: false,
            message: 'You already finished this squad — choose a fresh open squad!',
            activeGroup: null,
            openGroups,
          },
          409
        );
      }
      await redis.set(
        `tv:uactive:${trench.trenchId}:${userKey}`,
        JSON.stringify({ groupId: group.groupId, seatIndex: alreadySeatedIdx })
      );
      const openGroups = await ensureAndListOpenGroups(trench.trenchId, dive, userKey);
      return c.json<JoinGroupResponse>({
        type: 'join-group',
        ok: true,
        activeGroup: buildActiveGroupSession(group, alreadySeatedIdx),
        openGroups,
      });
    }

    // Atomic per-seat claim via single-command Redis hSetNX on seatlock hash
    const seatsLockKey = `tv:seatlock:${group.groupId}`;
    let claimedSeat = -1;
    for (let i = 0; i < GROUP_MAX_PLAYERS; i++) {
      if (group.seats[i]!.humanUserKey !== null) continue;
      const won = await redis.hSetNX(seatsLockKey, String(i), userKey);
      if (won === 1) {
        claimedSeat = i;
        break;
      }
    }
    await redis.expire(seatsLockKey, TRENCH_KEY_TTL_SEC);

    if (claimedSeat < 0) {
      await redis.zRem(`tv:open:${trench.trenchId}`, [group.groupId]);
      if (body.huntBounty) {
        const topHider =
          group.seats
            .filter((s) => s.placementIsHuman && s.humanUsername && s.humanUserKey !== userKey)
            .sort((a, b) => b.hideDefenseScore + b.placement.craftScore - (a.hideDefenseScore + a.placement.craftScore))[0]
            ?.humanUsername ?? 'diver';
        const bountyGrp = await createBountyChallengeGroup({
          trenchId: trench.trenchId,
          sourceGroup: group,
          challengerKey: userKey,
          challengerName: username,
          bountyTargetUsername: topHider,
        });
        const myBountySeat = bountyGrp.seats.findIndex((s) => s.humanUserKey === userKey);
        const openGroups = await ensureAndListOpenGroups(trench.trenchId, dive, userKey);
        return c.json<JoinGroupResponse>({
          type: 'join-group',
          ok: true,
          message: `Hunting ${topHider}'s legendary hideout in Bounty Challenge!`,
          activeGroup: buildActiveGroupSession(bountyGrp, Math.max(0, myBountySeat)),
          openGroups,
        });
      }
      const openGroups = await ensureAndListOpenGroups(trench.trenchId, dive, userKey);
      return c.json<JoinGroupResponse>(
        {
          type: 'join-group',
          ok: false,
          message: 'That squad just filled 4/4! Pick another open squad below.',
          activeGroup: null,
          openGroups,
        },
        409
      );
    }

    const seat = group.seats[claimedSeat]!;
    seat.humanUserKey = userKey;
    seat.humanUsername = username;
    seat.joinedAtMs = Date.now();
    await saveSeatRecord(group.groupId, seat);

    const freshest = (await loadGroup(group.groupId)) ?? group;
    const activeRefKey = `tv:uactive:${trench.trenchId}:${userKey}`;
    const openKey = `tv:open:${trench.trenchId}`;
    const nextHumanCount = countHumans(freshest);

    const postJoinOps: Promise<unknown>[] = [
      redis.set(activeRefKey, JSON.stringify({ groupId: freshest.groupId, seatIndex: claimedSeat })),
    ];
    if (nextHumanCount >= GROUP_MAX_PLAYERS) {
      postJoinOps.push(redis.zRem(openKey, [freshest.groupId]));
    } else {
      postJoinOps.push(
        redis.zAdd(openKey, {
          member: freshest.groupId,
          score: openSortScore(nextHumanCount, freshest.groupSeq),
        })
      );
    }
    await Promise.all(postJoinOps);
    await redis.expire(activeRefKey, TRENCH_KEY_TTL_SEC);

    void realtime
      .send(`tv_grp_${freshest.groupId}`, {
        type: 'roster-update',
        groupId: freshest.groupId,
        humanMembers: freshest.seats
          .map((s) => s.humanUsername)
          .filter((u): u is string => Boolean(u)),
      })
      .catch(() => {});

    const openGroups = await ensureAndListOpenGroups(trench.trenchId, dive, userKey);
    return c.json<JoinGroupResponse>({
      type: 'join-group',
      ok: true,
      activeGroup: buildActiveGroupSession(freshest, claimedSeat),
      openGroups,
    });
  } catch (error) {
    console.error('API /group/join error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Failed to join squad',
      },
      500
    );
  }
});

api.post('/group/hide', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }

  try {
    const body = await c.req.json<SubmitHideRequest>();
    const trench = getTrenchSlotInfo();
    const dive = buildDailyDive(trench.trenchId);
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;

    const group = await loadGroup(body.groupId);
    if (!group) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Squad not found' }, 404);
    }

    const seatIdx = group.seats.findIndex((s) => s.humanUserKey === userKey);
    if (seatIdx < 0) {
      return c.json<ErrorResponse>({ status: 'error', message: 'You are not in this squad' }, 403);
    }

    const mySeat = group.seats[seatIdx]!;
    const p = body.placement;
    const otherPlacements = group.seats
      .filter((s) => s.seatIndex !== seatIdx)
      .map((s) => s.placement);
    const check = validateArtifactPlacement(
      { x: p.x, y: p.y, z: p.z },
      dive,
      otherPlacements,
      seatIdx
    );
    if (!check.valid) {
      return c.json<ErrorResponse>(
        { status: 'error', message: check.reason ?? 'Invalid hiding spot' },
        400
      );
    }

    const ny = Math.max(-1, Math.min(1, Number(p.ny) || 1));
    const nx = Math.max(-1, Math.min(1, Number(p.nx) || 0));
    const nz = Math.max(-1, Math.min(1, Number(p.nz) || 0));
    const nLen = Math.hypot(nx, ny, nz) || 1;
    const surfaceType = normalizeSurfaceType(p.surfaceType);

    const sanitizedPlacement: ArtifactPlacement = {
      seatIndex: seatIdx,
      kind: mySeat.kind,
      x: Number(p.x.toFixed(2)),
      y: Number(p.y.toFixed(2)),
      z: Number(p.z.toFixed(2)),
      nx: Number((nx / nLen).toFixed(3)),
      ny: Number((ny / nLen).toFixed(3)),
      nz: Number((nz / nLen).toFixed(3)),
      yaw: Number((Number.isFinite(p.yaw) ? p.yaw : 0).toFixed(2)),
      surfaceType,
      craftScore: 0,
      zoneHint: classifyZoneHint(p.x, p.z, dive),
    };
    sanitizedPlacement.craftScore = computeHideCraftScore(sanitizedPlacement, dive);

    const prevHideCraft = mySeat.placementIsHuman ? mySeat.placement.craftScore : 0;
    mySeat.placement = sanitizedPlacement;
    mySeat.placementIsHuman = true;
    mySeat.hideSubmittedAtMs = Date.now();
    if (!mySeat.seekStartedAtMs) {
      mySeat.seekStartedAtMs = mySeat.hideSubmittedAtMs;
    }

    await saveSeatRecord(group.groupId, mySeat);
    void upsertBountySpot(group.trenchId, group, mySeat).catch(() => {});
    const artMeta = ARTIFACT_CATALOG[mySeat.kind];
    void recordStartupActivity(group.trenchId, {
      username,
      kind: 'hide',
      text: `hid ${artMeta.emoji} ${artMeta.shortName} ${Math.round(Math.max(4, -sanitizedPlacement.y))}m deep (${sanitizedPlacement.craftScore} craft) — dares you to find it`,
    });

    const craftDelta = Math.max(0, sanitizedPlacement.craftScore - prevHideCraft);
    const hideScoreNow = sanitizedPlacement.craftScore + mySeat.hideDefenseScore;
    const currentGroupTotal = mySeat.seekTotalScore + hideScoreNow;
    const boards = await updatePlayerScoreBoards({
      trenchId: group.trenchId,
      dateKey: dive.dateKey,
      userKey,
      username,
      groupTotalScore: currentGroupTotal,
      deltaIncrementalScore: craftDelta,
      hideScore: hideScoreNow,
      medal: 'C',
      groupsCompletedIncrement: 0,
    });
    if (boards.isNewTrenchCrown && boards.dethronedUsername && isRedditPostId(postId)) {
      void maybeNotifyCrownDethroned({
        postId,
        trenchId: group.trenchId,
        trenchName: dive.trenchName,
        prevLeaderUsername: boards.dethronedUsername,
        newLeaderUsername: username,
        newScore: currentGroupTotal,
        prevScore: boards.dethronedScore,
      });
    }

    const player = await getDiverTrenchStats(group.trenchId, dive.dateKey, userKey, username);

    void realtime
      .send(`tv_grp_${group.groupId}`, {
        type: 'hide-updated',
        groupId: group.groupId,
        seatIndex: seatIdx,
      })
      .catch(() => {});

    return c.json<SubmitHideResponse>({
      type: 'submit-hide',
      ok: true,
      activeGroup: buildActiveGroupSession(group, seatIdx),
      player,
      trenchLeaderboard: boards.trenchLeaderboard,
      cumulativeLeaderboard: boards.cumulativeLeaderboard,
      weeklyLeaderboard: boards.weeklyLeaderboard,
    });
  } catch (error) {
    console.error('API /group/hide error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Failed to save hidden artifact',
      },
      500
    );
  }
});

api.post('/group/sync', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }

  try {
    const body = await c.req.json<SyncSeekRequest>();
    const trench = getTrenchSlotInfo();
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    const group = await loadGroup(body.groupId);
    if (!group) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Squad not found' }, 404);
    }
    const seatIdx = group.seats.findIndex((s) => s.humanUserKey === userKey);
    if (seatIdx < 0) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Not seated in squad' }, 403);
    }
    const mySeat = group.seats[seatIdx]!;
    if (typeof body.sonarPingsUsed === 'number' && body.sonarPingsUsed > mySeat.sonarPingsUsed) {
      mySeat.sonarPingsUsed = Math.min(99, Math.round(body.sonarPingsUsed));
      await saveSeatRecord(group.groupId, mySeat);
    }

    const player = await getDiverTrenchStats(trench.trenchId, trench.dateKey, userKey, username);
    return c.json<SyncSeekResponse>({
      type: 'sync-seek',
      activeGroup: buildActiveGroupSession(group, seatIdx),
      player,
    });
  } catch (error) {
    console.error('API /group/sync error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: error instanceof Error ? error.message : 'Sync failed' },
      500
    );
  }
});

async function maybeNotifyHider(params: {
  postId: `t3_${string}`;
  groupId: string;
  targetUserKey: string | null;
  kindTag: string;
  title: string;
  body: string;
}): Promise<void> {
  const { postId, groupId, targetUserKey, kindTag, title, body } = params;
  if (!targetUserKey || !isRedditAccountId(targetUserKey)) return;
  try {
    const opted = await notifications.isOptedIn(targetUserKey);
    if (!opted) return;
    const cdKey = `tv:notifcd:${groupId}:${kindTag}:${targetUserKey}`;
    const lock = await redis.set(cdKey, '1', {
      nx: true,
      expiration: new Date(Date.now() + 20 * 60 * 1000),
    });
    if (lock !== 'OK') return;

    const anchor = parseGroupThreadAnchor(
      await redis.get(`tv:grpcmt:${postId}:${groupId}`)
    );
    await notifications.enqueue({
      title,
      body,
      recipients: [
        {
          userId: targetUserKey,
          link: anchor?.commentId ?? postId,
          data: {},
        },
      ],
    });
  } catch {
    // Non-fatal notification skip
  }
}

api.post('/group/found', async (c) => {
  const { postId, subredditName, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }

  try {
    const body = await c.req.json<ReportFoundRequest>();
    const trench = getTrenchSlotInfo();
    const dive = buildDailyDive(trench.trenchId);
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    void recordUsernameToUserId(username, userId);

    const group = await loadGroup(body.groupId);
    if (!group) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Squad not found' }, 404);
    }

    const mySeatIdx = group.seats.findIndex((s) => s.humanUserKey === userKey);
    if (mySeatIdx < 0) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Not in this squad' }, 403);
    }

    const targetIdx = Math.round(body.targetSeatIndex);
    if (targetIdx < 0 || targetIdx >= GROUP_MAX_PLAYERS || targetIdx === mySeatIdx) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Invalid target artifact' }, 400);
    }

    const mySeat = group.seats[mySeatIdx]!;
    const targetSeat = group.seats[targetIdx]!;

    // Server-side anti-cheat timing & sonar ping floor
    const serverMinElapsed = mySeat.seekStartedAtMs
      ? Math.max(1, (Date.now() - mySeat.seekStartedAtMs) / 1000 - 4)
      : 1;
    const rawElapsed = Math.max(1, Math.min(3600, Number(body.seekElapsedSec) || 0));
    const elapsedSec = Number(Math.max(rawElapsed, serverMinElapsed).toFixed(1));
    const pings = Math.max(mySeat.sonarPingsUsed, Math.min(99, Math.round(body.sonarPingsUsed) || 0));
    mySeat.sonarPingsUsed = pings;
    mySeat.seekTimeSec = Math.max(mySeat.seekTimeSec, elapsedSec);

    if (!mySeat.foundTargetSeats.includes(targetIdx)) {
      mySeat.foundTargetSeats.push(targetIdx);
    }

    if (Array.isArray(body.ghostTrailPoints) && body.ghostTrailPoints.length >= 2) {
      const sanitizedTrail: Array<[number, number, number]> = [];
      for (const pt of body.ghostTrailPoints.slice(0, 16)) {
        if (
          Array.isArray(pt) &&
          pt.length === 3 &&
          Number.isFinite(pt[0]) &&
          Number.isFinite(pt[1]) &&
          Number.isFinite(pt[2])
        ) {
          sanitizedTrail.push([
            Number(Math.max(-WORLD_HALF_X, Math.min(WORLD_HALF_X, pt[0])).toFixed(1)),
            Number(Math.max(-54, Math.min(SURFACE_Y - 1, pt[1])).toFixed(1)),
            Number(Math.max(-WORLD_HALF_Z, Math.min(WORLD_HALF_Z, pt[2])).toFixed(1)),
          ]);
        }
      }
      if (sanitizedTrail.length >= 2) {
        mySeat.ghostTrail = sanitizedTrail;
      }
    }

    // Lock-free atomic increment of opposing hider's Defense Bonus via Redis hIncrBy
    let hiderBoardUpdateOps: Promise<unknown> | null = null;
    if (
      targetSeat.humanUserKey &&
      targetSeat.humanUsername &&
      targetSeat.placementIsHuman &&
      !mySeat.awardedDefenseToSeats.includes(targetIdx)
    ) {
      mySeat.awardedDefenseToSeats.push(targetIdx);
      const defenseAward = computeSingleSeekDefenseAward(elapsedSec, pings);
      const defenseKey = `tv:grpdef:${group.groupId}`;
      const newDefenseTotal = await redis.hIncrBy(defenseKey, String(targetIdx), defenseAward);
      await redis.expire(defenseKey, TRENCH_KEY_TTL_SEC);
      targetSeat.hideDefenseScore = newDefenseTotal;
      targetSeat.findsByOthersCount = (targetSeat.findsByOthersCount ?? 0) + 1;
      void saveSeatRecord(group.groupId, targetSeat).catch(() => {});
      void upsertBountySpot(group.trenchId, group, targetSeat).catch(() => {});

      // Recompute true medal rank so S-rank hiders are never downgraded
      const targetCompleted = targetSeat.completedAtMs !== null;
      const targetRecomputed = calculateGroupScore({
        mySeatIndex: targetIdx,
        foundCount: targetSeat.foundTargetSeats.length,
        seekTimeSec: targetSeat.seekTimeSec,
        sonarPingsUsed: targetSeat.sonarPingsUsed,
        hideCraftScore: targetSeat.placement.craftScore,
        hideDefenseScore: newDefenseTotal,
        completedAll: targetCompleted,
        modifierBonus: dive.modifier.completionBonusPts,
      });
      const targetTotalNow = Math.max(
        targetSeat.seekTotalScore + targetSeat.placement.craftScore + newDefenseTotal,
        targetRecomputed.totalScore
      );

      hiderBoardUpdateOps = updatePlayerScoreBoards({
        trenchId: group.trenchId,
        dateKey: dive.dateKey,
        userKey: targetSeat.humanUserKey,
        username: targetSeat.humanUsername,
        groupTotalScore: targetTotalNow,
        deltaIncrementalScore: defenseAward,
        hideScore: targetSeat.placement.craftScore + newDefenseTotal,
        medal: targetRecomputed.rank,
        groupsCompletedIncrement: 0,
      });

      if (isRedditPostId(postId) && targetSeat.humanUserKey !== userKey) {
        const pingsText = pings >= 2 ? ` after burning ${pings} sonar pings` : '';
        void maybeNotifyHider({
          postId,
          groupId: group.groupId,
          targetUserKey: targetSeat.humanUserKey,
          kindTag: `found_${targetIdx}`,
          title: `🤿 ${group.groupName} · +${defenseAward} Defense Pts`,
          body: `u/${username} finally found your ${getArtifactForSeat(targetIdx).shortName}${pingsText}! Reply in your squad thread to tease them.`,
        });
      }
    }

    const completedMatch = mySeat.foundTargetSeats.length >= 3;
    let breakdown = null;
    let shareText: string | null = null;
    let isNewTrenchBest = false;
    let isNewTrenchCrown = false;
    let newlyEarnedHonors: RedditHonorId[] = [];
    let honors = await getDiverHonorsState(userKey, username, userId);

    const crackedBounty = Boolean(
      group.isBountyChallenge ||
        mySeat.foundTargetSeats.some((idx) => {
          const s = group.seats[idx];
          return Boolean(
            s &&
              s.placementIsHuman &&
              s.humanUserKey !== userKey &&
              (s.hideDefenseScore >= 250 || s.placement.craftScore >= 900)
          );
        })
    );

    const prevSeekTotal = mySeat.seekTotalScore;
    if (completedMatch && mySeat.completedAtMs === null) {
      mySeat.completedAtMs = Date.now();
    }

    const craftScore = mySeat.placementIsHuman ? mySeat.placement.craftScore : 0;
    const computed = calculateGroupScore({
      mySeatIndex: mySeatIdx,
      foundCount: mySeat.foundTargetSeats.length,
      seekTimeSec: elapsedSec,
      sonarPingsUsed: mySeat.sonarPingsUsed,
      hideCraftScore: craftScore,
      hideDefenseScore: mySeat.hideDefenseScore,
      completedAll: completedMatch,
      modifierBonus: dive.modifier.completionBonusPts,
      bountyBonus: completedMatch && crackedBounty ? 400 : 0,
    });
    mySeat.seekTotalScore = computed.seekTotalScore;

    await saveSeatRecord(group.groupId, mySeat);
    if (hiderBoardUpdateOps) {
      await hiderBoardUpdateOps;
    }

    const seekDelta = Math.max(0, computed.seekTotalScore - prevSeekTotal);
    const boards = await updatePlayerScoreBoards({
      trenchId: group.trenchId,
      dateKey: dive.dateKey,
      userKey,
      username,
      groupTotalScore: computed.totalScore,
      deltaIncrementalScore: seekDelta,
      hideScore: computed.hideTotalScore,
      medal: computed.rank,
      groupsCompletedIncrement: completedMatch ? 1 : 0,
    });

    if (boards.isNewTrenchCrown && boards.dethronedUsername && isRedditPostId(postId)) {
      void maybeNotifyCrownDethroned({
        postId,
        trenchId: group.trenchId,
        trenchName: dive.trenchName,
        prevLeaderUsername: boards.dethronedUsername,
        newLeaderUsername: username,
        newScore: computed.totalScore,
        prevScore: boards.dethronedScore,
      });
    }

    if (completedMatch) {
      breakdown = computed;
      isNewTrenchBest = boards.isNewTrenchBest;
      isNewTrenchCrown = boards.isNewTrenchCrown;

      await redis.del(`tv:uactive:${group.trenchId}:${userKey}`);

      const streakInfo = await updateDiverStreakAndPassport(userKey, dive.dateKey, dive.biome);

      const teammates = group.seats
        .filter((s) => s.seatIndex !== mySeatIdx && s.humanUsername !== null)
        .map((s) => s.humanUsername as string);

      shareText = buildGroupShareText({
        dive,
        groupName: group.groupName,
        mySeatIndex: mySeatIdx,
        teammates,
        seekTimeSec: elapsedSec,
        sonarPingsUsed: mySeat.sonarPingsUsed,
        breakdown: computed,
        placementHint: mySeat.placement
          ? {
              surfaceType: mySeat.placement.surfaceType,
              depthMeters: Math.round(Math.max(4, -mySeat.placement.y)),
              zoneHint: mySeat.placement.zoneHint,
            }
          : null,
      });

      const honorEval = evaluateExceptionalHonors({
        prevEarned: honors.earnedHonors,
        breakdown: computed,
        isNewTrenchCrown,
        currentStreakDays: streakInfo.currentStreakDays,
        biomesVisitedCount: streakInfo.visitedBiomes.length,
        crackedBounty,
      });
      newlyEarnedHonors = honorEval.newlyEarned;
      if (newlyEarnedHonors.length > 0) {
        honors = { ...honors, earnedHonors: honorEval.earnedHonors };
        await redis.hSet(`tv:honors:${userKey}`, {
          earned: JSON.stringify(honorEval.earnedHonors),
        });
      }

      if (isNewTrenchCrown) {
        void recordStartupActivity(group.trenchId, {
          username,
          kind: 'crown',
          text: `stole the #1 Trench Crown with ${computed.totalScore.toLocaleString()} pts! 👑`,
        });
      } else if (crackedBounty) {
        void recordStartupActivity(group.trenchId, {
          username,
          kind: 'bounty',
          text: `cracked an Unsolved Bounty in ${Math.round(elapsedSec)}s (+400 bonus)! 💀`,
        });
      } else {
        void recordStartupActivity(group.trenchId, {
          username,
          kind: 'complete',
          text: `found all 3 relics in ${Math.round(elapsedSec)}s (${computed.rank}-Rank · ${computed.totalScore.toLocaleString()} pts)`,
        });
      }

      if (isNewTrenchCrown && subredditName && username !== 'diver') {
        void reddit
          .setPostFlair({
            subredditName,
            postId,
            text: `👑 Trench #1: u/${username} (${computed.totalScore.toLocaleString()} pts)`,
            backgroundColor: '#0ea5e9',
            textColor: 'light',
          })
          .catch(() => {});
      }
    }

    const [player, openGroups, bounties] = await Promise.all([
      getDiverTrenchStats(group.trenchId, dive.dateKey, userKey, username),
      ensureAndListOpenGroups(trench.trenchId, buildDailyDive(trench.trenchId), userKey),
      listTopBounties(trench.trenchId, username),
    ]);

    return c.json<ReportFoundResponse>({
      type: 'report-found',
      ok: true,
      activeGroup: buildActiveGroupSession(group, mySeatIdx),
      completedMatch,
      isNewTrenchBest,
      isNewTrenchCrown,
      crackedBounty,
      breakdown,
      shareText,
      player,
      honors,
      newlyEarnedHonors,
      trenchLeaderboard: boards.trenchLeaderboard,
      cumulativeLeaderboard: boards.cumulativeLeaderboard,
      weeklyLeaderboard: boards.weeklyLeaderboard,
      openGroups,
      bounties,
    });
  } catch (error) {
    console.error('API /group/found error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Failed to log found artifact',
      },
      500
    );
  }
});

api.post('/group/bottle', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }

  try {
    const body = await c.req.json<DropBottleRequest>();
    const rawText = typeof body.text === 'string' ? body.text.replace(/\s+/g, ' ').trim() : '';
    const text = rawText.slice(0, 120);
    if (text.length < 2) {
      return c.json<DropBottleResponse>(
        {
          type: 'drop-bottle',
          ok: false,
          bottle: null,
          activeGroup: null,
          message: 'Write a quick note (2–120 chars) for your bottle!',
        },
        400
      );
    }

    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    const group = await loadGroup(body.groupId);
    if (!group) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Squad not found' }, 404);
    }
    const seatIdx = group.seats.findIndex((s) => s.humanUserKey === userKey);
    if (seatIdx < 0) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Not seated in squad' }, 403);
    }

    let bx = Math.max(-WORLD_HALF_X + 18, Math.min(WORLD_HALF_X - 18, Number(body.x) || 0));
    const by = Math.max(-50, Math.min(SURFACE_Y - 2.2, Number(body.y) || -16));
    let bz = Math.max(-WORLD_HALF_Z + 18, Math.min(WORLD_HALF_Z - 18, Number(body.z) || 140));

    // Nudge bottle outside an 8.5m radius around any placed relic so it cannot act as a beacon
    for (const s of group.seats) {
      const dx = bx - s.placement.x;
      const dz = bz - s.placement.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < 8.5 * 8.5) {
        const len = Math.sqrt(distSq) || 1;
        bx = s.placement.x + (dx / len) * 9.5;
        bz = s.placement.z + (dz / len) * 9.5;
      }
    }

    const bottle: BottleMessage = {
      id: `${group.groupId}-b${seatIdx}`,
      seatIndex: seatIdx,
      author: username,
      x: Number(bx.toFixed(2)),
      y: Number(by.toFixed(2)),
      z: Number(bz.toFixed(2)),
      text,
      createdAtMs: Date.now(),
    };

    const bKey = `tv:grpbottles:${group.groupId}`;
    await Promise.all([
      redis.hSet(bKey, { [String(seatIdx)]: JSON.stringify(bottle) }),
      redis.expire(bKey, TRENCH_KEY_TTL_SEC),
    ]);

    const otherIdx = group.bottles.findIndex((b) => b.seatIndex === seatIdx);
    if (otherIdx >= 0) group.bottles[otherIdx] = bottle;
    else group.bottles.push(bottle);

    void realtime
      .send(`tv_grp_${group.groupId}`, {
        type: 'bottle-updated',
        groupId: group.groupId,
        bottle,
      })
      .catch(() => {});

    return c.json<DropBottleResponse>({
      type: 'drop-bottle',
      ok: true,
      bottle,
      activeGroup: buildActiveGroupSession(group, seatIdx),
      message: 'Message bottle set adrift in the canyon!',
    });
  } catch (error) {
    console.error('API /group/bottle error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Failed to drop message bottle',
      },
      500
    );
  }
});

api.post('/group/rate-hide', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }

  try {
    const body = await c.req.json<RateHideRequest>();
    const trench = getTrenchSlotInfo();
    const dive = buildDailyDive(trench.trenchId);
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    const group = await loadGroup(body.groupId);
    if (!group) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Squad not found' }, 404);
    }

    const mySeatIdx = group.seats.findIndex((s) => s.humanUserKey === userKey);
    if (mySeatIdx < 0) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Not in this squad' }, 403);
    }
    const targetIdx = Math.round(body.targetSeatIndex);
    if (targetIdx < 0 || targetIdx >= GROUP_MAX_PLAYERS || targetIdx === mySeatIdx) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Invalid seat target' }, 400);
    }

    const mySeat = group.seats[mySeatIdx]!;
    const targetSeat = group.seats[targetIdx]!;
    const tipped = mySeat.tippedSeats ?? [];
    if (tipped.includes(targetIdx)) {
      return c.json<RateHideResponse>({
        type: 'rate-hide',
        ok: true,
        bonusAwarded: 0,
        activeGroup: buildActiveGroupSession(group, mySeatIdx),
        message: 'Already tipped this hiding spot!',
      });
    }

    tipped.push(targetIdx);
    mySeat.tippedSeats = tipped;
    await saveSeatRecord(group.groupId, mySeat);

    const TIP_BONUS = 150;
    if (targetSeat.placementIsHuman && targetSeat.humanUserKey && targetSeat.humanUsername) {
      const defKey = `tv:grpdef:${group.groupId}`;
      const newDefTotal = await redis.hIncrBy(defKey, String(targetIdx), TIP_BONUS);
      await redis.expire(defKey, TRENCH_KEY_TTL_SEC);
      targetSeat.hideDefenseScore = newDefTotal;

      const targetTotal =
        targetSeat.seekTotalScore + targetSeat.placement.craftScore + newDefTotal;
      await updatePlayerScoreBoards({
        trenchId: group.trenchId,
        dateKey: dive.dateKey,
        userKey: targetSeat.humanUserKey,
        username: targetSeat.humanUsername,
        groupTotalScore: targetTotal,
        deltaIncrementalScore: TIP_BONUS,
        hideScore: targetSeat.placement.craftScore + newDefTotal,
        medal: targetSeat.completedAtMs ? 'A' : 'C',
        groupsCompletedIncrement: 0,
      });

      if (isRedditPostId(postId) && targetSeat.humanUserKey !== userKey) {
        void maybeNotifyHider({
          postId,
          groupId: group.groupId,
          targetUserKey: targetSeat.humanUserKey,
          kindTag: `tip_${targetIdx}`,
          title: `🎭 Sneakiest Spot Award (+${TIP_BONUS} pts!)`,
          body: `u/${username} rated your ${getArtifactForSeat(targetIdx).shortName} spot Sneakiest Spot in ${group.groupName}!`,
        });
      }

      void realtime
        .send(`tv_grp_${group.groupId}`, {
          type: 'hide-updated',
          groupId: group.groupId,
          seatIndex: targetIdx,
        })
        .catch(() => {});
    }

    return c.json<RateHideResponse>({
      type: 'rate-hide',
      ok: true,
      bonusAwarded: TIP_BONUS,
      activeGroup: buildActiveGroupSession(group, mySeatIdx),
      message: `🎭 Tipped +${TIP_BONUS} Sneakiest Spot honor to your squadmate!`,
    });
  } catch (error) {
    console.error('API /group/rate-hide error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Failed to tip hiding spot',
      },
      500
    );
  }
});

api.get('/thread-comments', async (c) => {
  const { postId } = context;
  const requestedGroupId = c.req.query('groupId')?.trim() || null;

  if (!isRedditPostId(postId)) {
    return c.json<ThreadCommentsResponse>({
      type: 'thread-comments',
      scope: requestedGroupId ? 'squad' : 'post',
      comments: [],
    });
  }

  try {
    if (requestedGroupId) {
      const grp = await loadGroup(requestedGroupId);
      const groupCacheKey = `tv:gcomments:${postId}:${requestedGroupId}`;
      const anchor = parseGroupThreadAnchor(
        await redis.get(`tv:grpcmt:${postId}:${requestedGroupId}`)
      );

      if (!anchor) {
        return c.json<ThreadCommentsResponse>({
          type: 'thread-comments',
          scope: 'squad',
          groupName: grp?.groupName ?? null,
          rootAuthor: null,
          comments: [],
        });
      }

      const cachedSquad = await redis.get(groupCacheKey);
      if (cachedSquad) {
        const parsed: unknown = JSON.parse(cachedSquad);
        if (Array.isArray(parsed)) {
          return c.json<ThreadCommentsResponse>({
            type: 'thread-comments',
            scope: 'squad',
            groupName: grp?.groupName ?? null,
            rootAuthor: anchor.author,
            comments: parsed as ThreadSquadComment[],
          });
        }
      }

      const [rootComment, subTree] = await Promise.all([
        reddit.getCommentById(anchor.commentId).catch(() => null),
        reddit
          .getComments({
            postId,
            commentId: anchor.commentId,
            depth: 2,
            sort: 'old',
            pageSize: 25,
            limit: 25,
          })
          .all()
          .catch(() => []),
      ]);

      const seenIds = new Set<string>();
      const squadComments: ThreadSquadComment[] = [];
      const pushComment = (
        cm: { id: string; authorName: string; body: string; removed: boolean; createdAt: Date } | null,
        isReply: boolean
      ): void => {
        if (!cm || cm.removed || seenIds.has(cm.id) || cm.body.trim().length === 0) return;
        seenIds.add(cm.id);
        squadComments.push({
          id: cm.id,
          author: cm.authorName,
          body: cm.body.slice(0, 300),
          createdAtIso: cm.createdAt.toISOString(),
          isSquadReply: isReply,
        });
      };

      pushComment(rootComment, false);
      for (const cm of subTree) {
        pushComment(cm, cm.id !== anchor.commentId);
      }

      await redis.set(groupCacheKey, JSON.stringify(squadComments), {
        expiration: new Date(Date.now() + 12_000),
      });

      return c.json<ThreadCommentsResponse>({
        type: 'thread-comments',
        scope: 'squad',
        groupName: grp?.groupName ?? null,
        rootAuthor: anchor.author,
        comments: squadComments,
      });
    }

    const cacheKey = `tv:comments:${postId}`;
    const cached = await redis.get(cacheKey);
    if (cached) {
      const parsed: unknown = JSON.parse(cached);
      if (Array.isArray(parsed)) {
        return c.json<ThreadCommentsResponse>({
          type: 'thread-comments',
          scope: 'post',
          comments: parsed as ThreadSquadComment[],
        });
      }
    }

    const list = await reddit
      .getComments({ postId, sort: 'new', pageSize: 20, limit: 20 })
      .all();

    const comments: ThreadSquadComment[] = list
      .filter((cm) => !cm.removed && cm.body.trim().length > 0)
      .slice(0, 15)
      .map((cm) => ({
        id: cm.id,
        author: cm.authorName,
        body: cm.body.slice(0, 280),
        createdAtIso: cm.createdAt.toISOString(),
      }));

    await redis.set(cacheKey, JSON.stringify(comments), {
      expiration: new Date(Date.now() + 25_000),
    });

    return c.json<ThreadCommentsResponse>({
      type: 'thread-comments',
      scope: 'post',
      comments,
    });
  } catch (error) {
    console.warn('Thread comments fetch unavailable:', error);
    return c.json<ThreadCommentsResponse>({
      type: 'thread-comments',
      scope: requestedGroupId ? 'squad' : 'post',
      comments: [],
    });
  }
});

async function submitGroupComment(params: {
  parentId: `t1_${string}` | `t3_${string}`;
  commentText: string;
  mediaDataUrl?: string | null;
  mediaKind?: 'image' | 'gif' | null;
  blurSpoiler?: boolean;
  caption?: string | null;
}): Promise<{ id: `t1_${string}`; mediaAttached: boolean }> {
  const { parentId, commentText, mediaDataUrl, mediaKind, blurSpoiler, caption } = params;
  const trimmedData = typeof mediaDataUrl === 'string' ? mediaDataUrl.trim() : '';
  const validMediaUri =
    trimmedData.length > 64 &&
    trimmedData.length <= 2_500_000 &&
    /^data:image\/(png|jpeg|gif);base64,/i.test(trimmedData);

  if (validMediaUri) {
    try {
      const uploadType: 'image' | 'gif' =
        mediaKind === 'gif' || /^data:image\/gif/i.test(trimmedData) ? 'gif' : 'image';
      const asset = await media.upload({
        url: trimmedData,
        type: uploadType,
      });

      const rb = new RichTextBuilder().paragraph((p) => {
        p.text({ text: commentText });
      });
      const safeCaption =
        typeof caption === 'string' && caption.trim().length > 0
          ? caption.trim().slice(0, 120)
          : undefined;
      if (uploadType === 'gif') {
        rb.animatedImage({
          mediaUrl: asset.mediaUrl,
          ...(safeCaption ? { caption: safeCaption } : {}),
        });
      } else {
        rb.image({
          mediaUrl: asset.mediaUrl,
          ...(safeCaption ? { caption: safeCaption } : {}),
          ...(blurSpoiler ? { blur: 'spoiler' } : {}),
        });
      }

      const created = await reddit.submitComment({
        id: parentId,
        richtext: rb,
        runAs: 'USER',
      });
      return { id: created.id, mediaAttached: true };
    } catch (mediaErr) {
      console.warn('Comment media attachment fallback to plain text:', mediaErr);
    }
  }

  const created = await reddit.submitComment({
    id: parentId,
    text: commentText,
    runAs: 'USER',
  });
  return { id: created.id, mediaAttached: false };
}

api.post('/share-comment', async (c) => {
  const { postId, userId } = context;
  if (!isRedditPostId(postId)) {
    return c.json<ShareCommentResponse>(
      { type: 'share-comment', ok: false, message: 'Missing postId' },
      400
    );
  }

  try {
    const body = await c.req.json<ShareCommentRequest>();
    const commentText = typeof body.shareText === 'string' ? body.shareText.trim().slice(0, 500) : '';
    if (!commentText) {
      return c.json<ShareCommentResponse>(
        { type: 'share-comment', ok: false, message: 'Comment text is empty' },
        400
      );
    }

    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    const requestedTrenchId =
      typeof body.trenchId === 'string' && body.trenchId.trim().length > 0
        ? body.trenchId.trim()
        : getTrenchSlotInfo().trenchId;

    let candidateGroupId =
      typeof body.groupId === 'string' && body.groupId.trim().length > 0
        ? body.groupId.trim()
        : null;
    if (!candidateGroupId) {
      const rawActive = await redis.get(`tv:uactive:${requestedTrenchId}:${userKey}`);
      if (rawActive) {
        try {
          const parsed: unknown = JSON.parse(rawActive);
          if (isRecord(parsed) && typeof parsed.groupId === 'string') {
            candidateGroupId = parsed.groupId;
          }
        } catch {
          candidateGroupId = rawActive;
        }
      }
    }

    let validThreadGroupId: string | null = null;
    if (candidateGroupId) {
      const grp = await loadGroup(candidateGroupId);
      if (
        grp &&
        grp.seats.some(
          (s) =>
            s.humanUserKey === userKey ||
            (username !== 'diver' && s.humanUsername === username)
        )
      ) {
        validThreadGroupId = grp.groupId;
      }
    }

    const threadKey = validThreadGroupId ? `tv:grpcmt:${postId}:${validThreadGroupId}` : null;
    const existingAnchor = threadKey
      ? parseGroupThreadAnchor(await redis.get(threadKey))
      : null;

    let isReply = false;
    let parentAuthor: string | null = null;
    let mediaAttached = false;
    const ttlExpiry = new Date(Date.now() + TRENCH_KEY_TTL_SEC * 1000);

    if (existingAnchor) {
      try {
        const submitted = await submitGroupComment({
          parentId: existingAnchor.commentId,
          commentText,
          mediaDataUrl: body.mediaDataUrl,
          mediaKind: body.mediaKind,
          blurSpoiler: body.blurSpoiler,
          caption: body.caption,
        });
        isReply = true;
        parentAuthor = existingAnchor.author;
        mediaAttached = submitted.mediaAttached;
      } catch (replyError) {
        // Fallback cleanly if original commenter deleted or removed their root comment
        console.warn('Group root comment unavailable; creating new thread root:', replyError);
        const submitted = await submitGroupComment({
          parentId: postId,
          commentText,
          mediaDataUrl: body.mediaDataUrl,
          mediaKind: body.mediaKind,
          blurSpoiler: body.blurSpoiler,
          caption: body.caption,
        });
        mediaAttached = submitted.mediaAttached;
        if (threadKey) {
          await redis.set(
            threadKey,
            JSON.stringify({ commentId: submitted.id, author: username }),
            { expiration: ttlExpiry }
          );
        }
      }
    } else {
      const submitted = await submitGroupComment({
        parentId: postId,
        commentText,
        mediaDataUrl: body.mediaDataUrl,
        mediaKind: body.mediaKind,
        blurSpoiler: body.blurSpoiler,
        caption: body.caption,
      });
      mediaAttached = submitted.mediaAttached;
      if (threadKey) {
        await redis.set(
          threadKey,
          JSON.stringify({ commentId: submitted.id, author: username }),
          { nx: true, expiration: ttlExpiry }
        );
      }
    }

    const cacheDeletes: Promise<unknown>[] = [
      redis.set(`tv:ucomment:${requestedTrenchId}:${userKey}`, '1'),
      redis.del(`tv:comments:${postId}`),
    ];
    if (validThreadGroupId) {
      cacheDeletes.push(redis.del(`tv:gcomments:${postId}:${validThreadGroupId}`));
    }
    await Promise.all(cacheDeletes);

    const mediaSuffix =
      body.mediaDataUrl && !mediaAttached ? ' (text only — media skipped by sub)' : mediaAttached ? ' with visual clue!' : '';
    const message = isReply
      ? parentAuthor && parentAuthor !== 'diver' && parentAuthor !== username
        ? `Replied under u/${parentAuthor}'s squad thread${mediaSuffix}`
        : `Added reply to your squad comment thread${mediaSuffix}`
      : validThreadGroupId
        ? `Started your squad thread on Reddit${mediaSuffix}`
        : `Comment posted to the Reddit thread${mediaSuffix}`;

    return c.json<ShareCommentResponse>({
      type: 'share-comment',
      ok: true,
      isReply,
      parentAuthor,
      mediaAttached,
      message,
    });
  } catch (error) {
    console.error('API /share-comment error:', error);
    return c.json<ShareCommentResponse>(
      {
        type: 'share-comment',
        ok: false,
        message: error instanceof Error ? error.message : 'Could not post comment automatically',
      },
      500
    );
  }
});

api.post('/equip-flair', async (c) => {
  const { userId, subredditName } = context;
  try {
    const body = await c.req.json<EquipFlairRequest>();
    if (!isRedditHonorId(body.honorId)) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Unknown Reddit honor' }, 400);
    }

    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    const honors = await getDiverHonorsState(userKey, username, userId);

    if (!honors.earnedHonors.includes(body.honorId)) {
      return c.json<EquipFlairResponse>(
        {
          type: 'equip-flair',
          ok: false,
          redditSynced: false,
          message: 'Earn this honor first to equip its Reddit flair.',
          honors,
        },
        403
      );
    }

    await redis.hSet(`tv:honors:${userKey}`, { equipped: body.honorId });
    honors.equippedHonor = body.honorId;

    const honorDef = getHonorDef(body.honorId);
    let redditSynced = false;

    if (subredditName && username !== 'diver') {
      try {
        await reddit.setUserFlair({
          subredditName,
          username,
          text: honorDef.flairText,
          backgroundColor: honorDef.flairBgHex,
          textColor: honorDef.flairTextColor,
        });
        redditSynced = true;
      } catch (flairError) {
        console.warn('Subreddit user flair update skipped:', flairError);
      }
    }

    return c.json<EquipFlairResponse>({
      type: 'equip-flair',
      ok: true,
      redditSynced,
      message: redditSynced
        ? `Equipped "${honorDef.flairText}" on your r/${subredditName} flair!`
        : `Honor saved ("${honorDef.flairText}" — flair skipped in local test mode).`,
      honors,
    });
  } catch (error) {
    console.error('API /equip-flair error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Failed to equip honor flair',
      },
      500
    );
  }
});

api.post('/optin-notifications', async (c) => {
  try {
    const res = await notifications.optInCurrentUser();
    return c.json<OptInNotificationsResponse>({
      type: 'optin-notifications',
      ok: res.success,
      optedIn: res.success,
      message: res.success
        ? 'Crown alerts enabled! You will be notified if another diver tops your Trench score.'
        : res.message ?? 'Push alerts unavailable in this Reddit client.',
    });
  } catch (error) {
    console.error('API /optin-notifications error:', error);
    return c.json<OptInNotificationsResponse>({
      type: 'optin-notifications',
      ok: false,
      optedIn: false,
      message: error instanceof Error ? error.message : 'Notification opt-in unavailable here',
    });
  }
});
