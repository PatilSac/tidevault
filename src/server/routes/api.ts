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
import { ACTIVE_POST_ID_KEY } from '../core/post';
import {
  ARTIFACT_CATALOG,
  ARTIFACT_SLOTS,
  CREATURE_CARRIER_COUNT,
  GROUP_MAX_PLAYERS,
  MAX_CAMO_PROPS_PER_RELIC,
  RELICS_PER_DIVE,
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
  type CamoPropKind,
  type CamoPropPlacement,
  type CamoSurfaceType,
  type CarrierCreatureKind,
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
import {
  decideSmartMatchmakingNudge,
  evaluateHuntInviteState,
  findPendingCounterHuntSeats,
  formatUnbeatenDuration,
  getSeatHideVersion,
  isUnrepliedNudgeExpired,
  selectClosestRankedRivals,
  type RankedPeerInput,
  type RecentDiveMatchRecord,
  type SmartNudgeCandidate,
} from '../../shared/huntMatching';
import { MAX_DAILY_BANTER_PINGS, sanitizeAndScreenUserText } from '../../shared/textSafety';
import type {
  AcceptHuntInviteRequest,
  AcceptHuntInviteResponse,
  ActiveGroupSession,
  BottleMessage,
  CounterHuntOpportunity,
  CreateHuntInviteRequest,
  CreateHuntInviteResponse,
  DiveMode,
  DiverTrenchStats,
  DropBottleRequest,
  DropBottleResponse,
  EquipFlairRequest,
  EquipFlairResponse,
  FeedRagebaitEntry,
  FinishDiveRequest,
  FinishDiveResponse,
  GetBanterInboxResponse,
  GhostTrailRecord,
  HuntInviteSummary,
  JoinGroupRequest,
  JoinGroupResponse,
  LeaderboardEntry,
  OpenGroupSummary,
  OptInNotificationsResponse,
  PostRehideTauntRequest,
  PostRehideTauntResponse,
  RankedRivalPeer,
  RateHideRequest,
  RateHideResponse,
  RelicBanterReply,
  RelicBanterThread,
  ReportFoundRequest,
  ReportFoundResponse,
  RevealedRelicHider,
  SafetySettings,
  SaveCamoPropsRequest,
  SaveCamoPropsResponse,
  SaveFoundBottleNoteRequest,
  SaveFoundBottleNoteResponse,
  SendBanterReplyRequest,
  SendBanterReplyResponse,
  ShareCommentRequest,
  ShareCommentResponse,
  StartBanterHuntRequest,
  StartBanterHuntResponse,
  StartCounterHuntRequest,
  StartCounterHuntResponse,
  StartNewDiveRequest,
  StartNewDiveResponse,
  StartupActivityItem,
  SubmitHideRequest,
  SubmitHideResponse,
  SyncSeekRequest,
  SyncSeekResponse,
  TargetHiderInfo,
  ThreadCommentsResponse,
  ThreadSquadComment,
  TrenchBountySpot,
  TrenchInitResponse,
  TrenchSummaryStats,
  UpdateSafetyRequest,
  UpdateSafetyResponse,
  UpdateTeaseRequest,
  UpdateTeaseResponse,
} from '../../shared/api';

type ErrorResponse = {
  status: 'error';
  message: string;
};

type SeekTargetMeta = {
  relicId: string | null;
  hiderUserKey: string | null;
  hiderUsername: string | null;
  teaseNote: string;
  trenchId: string | null;
  sourceGroupId: string | null;
  placedAtMs: number | null;
  volleyCount?: number;
  rootCommentId?: string | null;
};

type PersistentRelicRecord = {
  relicId: string;
  kind: ArtifactKind;
  seatIndex: number;
  hiderUserKey: string;
  hiderUsername: string;
  teaseNote: string;
  placement: ArtifactPlacement;
  trenchId: string;
  sourceGroupId: string;
  placedAtMs: number;
  findsCount: number;
  volleyCount?: number;
  rootCommentId?: string | null;
};

type GroupSeatRecord = {
  seatIndex: number;
  kind: ArtifactKind;
  humanUserKey: string | null;
  humanUsername: string | null;
  joinedAtMs: number | null;
  placement: ArtifactPlacement;
  placementIsHuman: boolean; // True when this seat's human diver hid their own real relic
  poolSourceUsername?: string | null;
  hideSubmittedAtMs: number | null;
  seekStartedAtMs: number | null;
  foundTargetSeats: number[];
  huntedHideVersionBySeat?: Record<string, string>;
  counterHuntBonusTotal?: number;
  sonarPingsUsed: number;
  seekTimeSec: number;
  seekTotalScore: number;
  hideDefenseScore: number;
  completedAtMs: number | null;
  awardedDefenseToSeats: number[];
  tippedSeats?: number[];
  ghostTrail?: Array<[number, number, number]>;
  findsByOthersCount?: number;
  // Seek-4-Relics-First -> Re-Hide & Ragebait session fields
  phaseMode?: 'seek_first';
  seekTargets?: ArtifactPlacement[];
  seekTargetMeta?: Record<string, SeekTargetMeta>;
  rehiddenPlacements?: Record<string, ArtifactPlacement>;
  rehiddenRelicIds?: Array<{ kind: ArtifactKind; relicId: string }>;
  foundBanterIdsBySeat?: Record<string, string>;
  foundBottleNotesBySeat?: Record<string, string>;
  challengeHostUsername?: string | null;
  challengeNote?: string | null;
  nudgeBanterId?: string | null;
  nudgeRelicKind?: ArtifactKind | null;
  isQuietDive?: boolean;
};

type StoredBanterRecord = RelicBanterThread & {
  originalHiderUserKey: string | null;
  finderUserKey: string;
  newHidePlacement: ArtifactPlacement | null;
  newHideRelicId: string | null;
  commentPostId?: string | null;
};

type TrenchPoolHideRecord = {
  kind: ArtifactKind;
  userKey: string;
  username: string;
  placement: ArtifactPlacement;
  createdAtMs: number;
};

type GroupMeta = {
  trenchId: string;
  groupId: string;
  groupSeq: number;
  groupName: string;
  createdAtMs: number;
  isBountyChallenge?: boolean;
  bountyTargetUsername?: string | null;
  sourceGroupId?: string | null;
};

type HuntInviteRecord = {
  inviteId: string;
  trenchId: string;
  groupId: string;
  groupName: string;
  inviterUserKey: string;
  inviterUsername: string;
  inviterRankAtInvite: number | null;
  invitedUsernames: string[];
  invitedRanksAtInvite: Record<string, number | null>;
  note: string;
  createdAtMs: number;
  commentId: string | null;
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

  const seats: GroupSeatRecord[] = Array.from({ length: GROUP_MAX_PLAYERS }, (_, idx) => {
    const basePlacement = botPlacements[idx % botPlacements.length]!;
    return {
      seatIndex: idx,
      kind: getArtifactForSeat(idx % RELICS_PER_DIVE).id,
      humanUserKey: null,
      humanUsername: null,
      joinedAtMs: null,
      placement: { ...basePlacement, seatIndex: idx % RELICS_PER_DIVE },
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
  });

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

  const group: GroupRecord = { ...meta, seats, bottles: [] };
  await hydrateBotSeatsFromTrenchPool(group);
  return group;
}

/**
 * Persistent Living Relic Vault (NO TTL):
 * Stores human-hidden relics across 4-hour trench windows and across days indefinitely
 * so even when player traffic is quiet, unfound relics remain discoverable by the next diver!
 */
const MAX_VAULT_RELICS_PER_KIND = 48;

async function saveRelicToPersistentVault(record: PersistentRelicRecord): Promise<void> {
  if (!record.hiderUsername || record.hiderUsername === 'diver') return;
  const vaultKey = `tv:vault:relics:${record.kind}`;
  try {
    await redis.hSet(vaultKey, { [record.relicId]: JSON.stringify(record) });
    // Prune ONLY if vault exceeds cap, evicting oldest ALREADY-FOUND records first so unfound relics persist indefinitely!
    const all = await redis.hGetAll(vaultKey);
    const entries = Object.entries(all);
    if (entries.length > MAX_VAULT_RELICS_PER_KIND) {
      const parsed: Array<{ id: string; findsCount: number; placedAtMs: number }> = [];
      for (const [id, raw] of entries) {
        try {
          const obj = JSON.parse(raw) as PersistentRelicRecord;
          parsed.push({
            id,
            findsCount: Number(obj.findsCount) || 0,
            placedAtMs: Number(obj.placedAtMs) || 0,
          });
        } catch {
          parsed.push({ id, findsCount: 999, placedAtMs: 0 });
        }
      }
      parsed.sort((a, b) => {
        // Already-found entries evicted before unfound entries
        const aFound = a.findsCount > 0 ? 0 : 1;
        const bFound = b.findsCount > 0 ? 0 : 1;
        if (aFound !== bFound) return aFound - bFound;
        return a.placedAtMs - b.placedAtMs;
      });
      const toEvict = parsed.slice(0, entries.length - MAX_VAULT_RELICS_PER_KIND).map((x) => x.id);
      if (toEvict.length > 0) {
        await redis.hDel(vaultKey, toEvict);
      }
    }
  } catch {
    // Non-fatal vault write
  }
}

async function markVaultRelicFound(
  kind: ArtifactKind,
  relicId: string
): Promise<{ wasFirstFind: boolean; placedAtMs: number | null; findsCount: number }> {
  const vaultKey = `tv:vault:relics:${kind}`;
  try {
    const raw = await redis.hGet(vaultKey, relicId);
    if (!raw) return { wasFirstFind: false, placedAtMs: null, findsCount: 0 };
    const parsed = JSON.parse(raw) as PersistentRelicRecord;
    const prevFinds = Number(parsed.findsCount) || 0;
    const nextFinds = prevFinds + 1;
    parsed.findsCount = nextFinds;
    await redis.hSet(vaultKey, { [relicId]: JSON.stringify(parsed) });
    let wasFirstFind = false;
    if (prevFinds === 0) {
      const firstLock = await redis.set(`tv:relic_first_find:${relicId}`, '1', {
        nx: true,
        expiration: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      });
      wasFirstFind = firstLock === 'OK';
    }
    return {
      wasFirstFind,
      placedAtMs: typeof parsed.placedAtMs === 'number' ? parsed.placedAtMs : null,
      findsCount: nextFinds,
    };
  } catch {
    return { wasFirstFind: false, placedAtMs: null, findsCount: 0 };
  }
}

async function updateVaultRelicTease(
  kind: ArtifactKind,
  relicId: string,
  teaseNote: string
): Promise<void> {
  const vaultKey = `tv:vault:relics:${kind}`;
  try {
    const raw = await redis.hGet(vaultKey, relicId);
    if (!raw) return;
    const parsed = JSON.parse(raw) as PersistentRelicRecord;
    parsed.teaseNote = teaseNote;
    await redis.hSet(vaultKey, { [relicId]: JSON.stringify(parsed) });
  } catch {
    // Non-fatal tease update
  }
}

async function updateVaultRelicMeta(
  kind: ArtifactKind,
  relicId: string,
  patch: {
    rootCommentId?: string | null;
    camoProps?: CamoPropPlacement[];
    craftScore?: number;
  }
): Promise<void> {
  const vaultKey = `tv:vault:relics:${kind}`;
  try {
    const raw = await redis.hGet(vaultKey, relicId);
    if (!raw) return;
    const parsed = JSON.parse(raw) as PersistentRelicRecord;
    if (patch.rootCommentId) parsed.rootCommentId = patch.rootCommentId;
    if (patch.camoProps !== undefined) {
      parsed.placement = {
        ...parsed.placement,
        camoProps: patch.camoProps,
        ...(typeof patch.craftScore === 'number' ? { craftScore: patch.craftScore } : {}),
      };
    }
    await redis.hSet(vaultKey, { [relicId]: JSON.stringify(parsed) });
  } catch {
    // Non-fatal vault meta update
  }
}

function sanitizeCamoProps(
  rawList: unknown,
  anchor: { x: number; y: number; z: number }
): CamoPropPlacement[] {
  if (!Array.isArray(rawList)) return [];
  const validKinds = new Set<CamoPropKind>(['stone', 'coral', 'kelp']);
  const out: CamoPropPlacement[] = [];
  for (const item of rawList) {
    if (out.length >= MAX_CAMO_PROPS_PER_RELIC) break;
    if (!isRecord(item)) continue;
    const kindRaw = typeof item.kind === 'string' ? item.kind : 'stone';
    const kind: CamoPropKind = validKinds.has(kindRaw as CamoPropKind)
      ? (kindRaw as CamoPropKind)
      : 'stone';
    const x = Number(item.x);
    const y = Number(item.y);
    const z = Number(item.z);
    if (![x, y, z].every(Number.isFinite)) continue;
    if (Math.hypot(x - anchor.x, y - anchor.y, z - anchor.z) > 8.0) continue;
    const nx = Math.max(-1, Math.min(1, Number(item.nx) || 0));
    const ny = Math.max(-1, Math.min(1, Number(item.ny) || 1));
    const nz = Math.max(-1, Math.min(1, Number(item.nz) || 0));
    const nLen = Math.hypot(nx, ny, nz) || 1;
    const yaw = Number.isFinite(Number(item.yaw)) ? Number(item.yaw) : 0;
    const scale = Math.max(0.65, Math.min(2.15, Number(item.scale) || 1));
    out.push({
      kind,
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      z: Number(z.toFixed(2)),
      nx: Number((nx / nLen).toFixed(3)),
      ny: Number((ny / nLen).toFixed(3)),
      nz: Number((nz / nLen).toFixed(3)),
      yaw: Number(yaw.toFixed(2)),
      scale: Number(scale.toFixed(2)),
    });
  }
  return out;
}

async function loadPersistentVaultForKind(kind: ArtifactKind): Promise<PersistentRelicRecord[]> {
  try {
    const rawMap = await redis.hGetAll(`tv:vault:relics:${kind}`);
    const out: PersistentRelicRecord[] = [];
    for (const raw of Object.values(rawMap)) {
      try {
        const parsed = JSON.parse(raw) as PersistentRelicRecord;
        if (
          parsed &&
          typeof parsed.relicId === 'string' &&
          typeof parsed.hiderUsername === 'string' &&
          parsed.placement &&
          typeof parsed.placement.x === 'number'
        ) {
          out.push(parsed);
        }
      } catch {
        // Ignore malformed vault entry
      }
    }
    return out;
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Player Safety Settings (Quiet Reef Mode + Per-Diver Block List — NO TTL!)
// ---------------------------------------------------------------------------

async function getUserSafetySettings(userKey: string): Promise<SafetySettings> {
  try {
    const [quietRaw, blockedMap] = await Promise.all([
      redis.get(`tv:uquiet:${userKey}`),
      redis.hGetAll(`tv:ublocked:${userKey}`),
    ]);
    const blockedUsers = Object.values(blockedMap)
      .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
      .sort((a, b) => a.localeCompare(b));
    return {
      quietMode: quietRaw === '1',
      blockedUsers,
    };
  } catch {
    return { quietMode: false, blockedUsers: [] };
  }
}

async function isUserQuietOrBlocked(
  targetUserKey: string | null,
  senderUsername?: string | null
): Promise<boolean> {
  if (!targetUserKey) return false;
  try {
    const quietRaw = await redis.get(`tv:uquiet:${targetUserKey}`);
    if (quietRaw === '1') return true;
    if (senderUsername && senderUsername.trim().length > 0) {
      const blocked = await redis.hGet(
        `tv:ublocked:${targetUserKey}`,
        senderUsername.trim().toLowerCase()
      );
      if (blocked) return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function setUserQuietMode(userKey: string, enabled: boolean): Promise<SafetySettings> {
  if (enabled) {
    await redis.set(`tv:uquiet:${userKey}`, '1');
  } else {
    await redis.del(`tv:uquiet:${userKey}`);
  }
  return getUserSafetySettings(userKey);
}

async function blockUserForDiver(
  userKey: string,
  myUsername: string,
  targetUsername: string
): Promise<SafetySettings> {
  const clean = targetUsername.replace(/^u\//i, '').trim().slice(0, 40);
  const lower = clean.toLowerCase();
  if (clean && lower !== myUsername.toLowerCase() && lower !== 'diver') {
    await redis.hSet(`tv:ublocked:${userKey}`, { [lower]: clean });
  }
  return getUserSafetySettings(userKey);
}

async function unblockUserForDiver(
  userKey: string,
  targetUsername: string
): Promise<SafetySettings> {
  const lower = targetUsername.replace(/^u\//i, '').trim().toLowerCase();
  if (lower) {
    await redis.hDel(`tv:ublocked:${userKey}`, [lower]);
  }
  return getUserSafetySettings(userKey);
}

// ---------------------------------------------------------------------------
// Found-Spot Reveal Bottles & Two-Way Hider Reveal Banter Threads (NO TTL!)
// ---------------------------------------------------------------------------

async function loadBanterRecord(banterId: string): Promise<StoredBanterRecord | null> {
  if (!banterId) return null;
  try {
    const raw = await redis.get(`tv:banter:${banterId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredBanterRecord;
    if (!parsed || typeof parsed.banterId !== 'string' || typeof parsed.originalHider !== 'string') {
      return null;
    }
    if (!Array.isArray(parsed.replies)) parsed.replies = [];
    return parsed;
  } catch {
    return null;
  }
}

async function saveBanterRecord(rec: StoredBanterRecord): Promise<void> {
  try {
    await redis.set(`tv:banter:${rec.banterId}`, JSON.stringify(rec));
    const linkUser = async (uKey: string | null): Promise<void> => {
      if (!uKey) return;
      const listKey = `tv:ubanter:${uKey}`;
      await redis.zAdd(listKey, { member: rec.banterId, score: rec.updatedAtMs });
      const card = await redis.zCard(listKey);
      if (card > 30) {
        await redis.zRemRangeByRank(listKey, 0, card - 31);
      }
    };
    // Only link original hider's inbox once the finder ACTUALLY re-hides this relic (raises the challenge/nudge!)
    await Promise.all([
      linkUser(rec.finderUserKey),
      rec.challengeRaised ? linkUser(rec.originalHiderUserKey) : Promise.resolve(),
    ]);
  } catch {
    // Non-fatal banter persistence skip
  }
}

async function saveRevealBottleAtFoundSpot(
  trenchId: string,
  groupId: string,
  bottle: BottleMessage
): Promise<void> {
  try {
    const trenchKey = `tv:reveal_bottles:${trenchId}`;
    const grpKey = `tv:grpbottles:${groupId}`;
    await Promise.all([
      redis.hSet(trenchKey, { [bottle.id]: JSON.stringify(bottle) }),
      redis.expire(trenchKey, TRENCH_KEY_TTL_SEC),
      redis.hSet(grpKey, { [bottle.id]: JSON.stringify(bottle) }),
      redis.expire(grpKey, TRENCH_KEY_TTL_SEC),
    ]);
  } catch {
    // Non-fatal reveal bottle save skip
  }
}

async function loadRevealBottlesForTrench(
  trenchId: string,
  safety?: SafetySettings
): Promise<BottleMessage[]> {
  if (safety?.quietMode) return [];
  try {
    const rawMap = await redis.hGetAll(`tv:reveal_bottles:${trenchId}`);
    const blocked = new Set((safety?.blockedUsers ?? []).map((u) => u.toLowerCase()));
    const out: BottleMessage[] = [];
    for (const raw of Object.values(rawMap)) {
      try {
        const b = JSON.parse(raw) as BottleMessage;
        if (!b || typeof b.id !== 'string' || typeof b.x !== 'number') continue;
        if (blocked.has(b.author.toLowerCase())) continue;
        if (b.originalHider && blocked.has(b.originalHider.toLowerCase())) continue;
        out.push(b);
      } catch {
        // Skip malformed reveal bottle
      }
    }
    out.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return out.slice(0, 14);
  } catch {
    return [];
  }
}

function toPublicBanterThread(rec: StoredBanterRecord, myUsername: string): RelicBanterThread {
  const meLower = myUsername.toLowerCase();
  return {
    banterId: rec.banterId,
    relicKind: rec.relicKind,
    seatIndex: rec.seatIndex,
    originalHider: rec.originalHider,
    finderUsername: rec.finderUsername,
    foundAt: rec.foundAt,
    newHideSpot: rec.newHideSpot,
    originalTease: rec.originalTease,
    finderTaunt: rec.finderTaunt,
    commentId: rec.commentId,
    groupId: rec.groupId,
    trenchId: rec.trenchId,
    createdAtMs: rec.createdAtMs,
    updatedAtMs: rec.updatedAtMs,
    replies: rec.replies.slice(-16),
    challengeRaised: Boolean(rec.challengeRaised),
    volleyCount: rec.volleyCount ?? 1,
    canHuntNewSpot: Boolean(
      rec.challengeRaised &&
        rec.newHideSpot &&
        rec.newHidePlacement &&
        rec.finderUsername.toLowerCase() !== meLower
    ),
  };
}

const FEED_BAITS_KEY = 'tv:feed_baits';

async function saveFeedRagebait(entry: Omit<FeedRagebaitEntry, 'snoovatarUrl'>): Promise<void> {
  if (!entry.username || entry.username === 'diver' || !entry.text) return;
  try {
    await redis.zAdd(FEED_BAITS_KEY, {
      member: JSON.stringify(entry),
      score: entry.createdAtMs,
    });
    const card = await redis.zCard(FEED_BAITS_KEY);
    if (card > 20) {
      await redis.zRemRangeByRank(FEED_BAITS_KEY, 0, card - 21);
    }
  } catch {
    // Non-fatal feed bait save skip
  }
}

async function listRecentFeedBaits(safety?: SafetySettings): Promise<FeedRagebaitEntry[]> {
  if (safety?.quietMode) return [];
  try {
    const raw = await redis.zRange(FEED_BAITS_KEY, 0, 11, { by: 'rank', reverse: true });
    const blocked = new Set((safety?.blockedUsers ?? []).map((u) => u.toLowerCase()));
    const seenUsers = new Set<string>();
    const parsed: FeedRagebaitEntry[] = [];
    for (const item of raw) {
      try {
        const obj = JSON.parse(item.member) as FeedRagebaitEntry;
        if (
          !obj ||
          typeof obj.username !== 'string' ||
          typeof obj.text !== 'string' ||
          obj.text.trim().length === 0
        ) {
          continue;
        }
        const lower = obj.username.toLowerCase();
        if (blocked.has(lower) || seenUsers.has(lower)) continue;
        seenUsers.add(lower);
        parsed.push(obj);
        if (parsed.length >= 6) break;
      } catch {
        // Ignore malformed feed bait
      }
    }
    const avatars = await Promise.all(parsed.map((p) => getCachedSnoovatar(p.username)));
    return parsed.map((p, idx) => ({
      ...p,
      snoovatarUrl: avatars[idx] ?? null,
    }));
  } catch {
    return [];
  }
}

/**
 * Enforces the daily cap (MAX_DAILY_BANTER_PINGS = 5 / user / UTC day) on Reddit comment
 * tags & push notifications generated by explicit banter or ragebait.
 */
async function consumeDailyBanterPingQuota(
  dateKey: string,
  userKey: string
): Promise<{ allowed: boolean; used: number; remaining: number }> {
  const quotaKey = `tv:ubanter_day:${dateKey}:${userKey}`;
  try {
    const currentRaw = await redis.get(quotaKey);
    const current = Number.parseInt(currentRaw ?? '0', 10) || 0;
    if (current >= MAX_DAILY_BANTER_PINGS) {
      return { allowed: false, used: current, remaining: 0 };
    }
    const next = await redis.incrBy(quotaKey, 1);
    if (next === 1) {
      await redis.expire(quotaKey, 36 * 60 * 60);
    }
    if (next > MAX_DAILY_BANTER_PINGS) {
      return { allowed: false, used: next, remaining: 0 };
    }
    return {
      allowed: true,
      used: next,
      remaining: Math.max(0, MAX_DAILY_BANTER_PINGS - next),
    };
  } catch {
    return { allowed: true, used: 0, remaining: MAX_DAILY_BANTER_PINGS };
  }
}

const USER_DIVE_HISTORY_TTL_SEC = 60 * 60 * 24 * 60;

async function recordUserDiveTimestamp(userKey: string, nowMs = Date.now()): Promise<void> {
  if (!userKey) return;
  const key = `tv:udive_times:${userKey}`;
  try {
    const raw = await redis.get(key);
    let list: number[] = [];
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        list = parsed.filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
      }
    }
    list.push(nowMs);
    const trimmed = list.slice(-24);
    await redis.set(key, JSON.stringify(trimmed), {
      expiration: new Date(nowMs + USER_DIVE_HISTORY_TTL_SEC * 1000),
    });
  } catch {
    // Non-fatal dive counter skip
  }
}

async function getUserDiveTimestamps(userKey: string): Promise<number[]> {
  if (!userKey) return [];
  try {
    const raw = await redis.get(`tv:udive_times:${userKey}`);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  } catch {
    return [];
  }
}

async function listBanterThreadsForUser(params: {
  postId: string | undefined;
  userKey: string;
  username: string;
  safety: SafetySettings;
  syncRedditReplies?: boolean;
}): Promise<RelicBanterThread[]> {
  const { postId, userKey, username, safety, syncRedditReplies } = params;
  if (safety.quietMode) return [];
  try {
    const [rawIds, userDiveTimestampsMs] = await Promise.all([
      redis.zRange(`tv:ubanter:${userKey}`, 0, 19, {
        by: 'rank',
        reverse: true,
      }),
      getUserDiveTimestamps(userKey),
    ]);
    if (rawIds.length === 0) return [];
    const records = await Promise.all(rawIds.map((r) => loadBanterRecord(r.member)));
    const blocked = new Set(safety.blockedUsers.map((u) => u.toLowerCase()));
    const valid = records.filter((r): r is StoredBanterRecord => {
      if (!r) return false;
      if (blocked.has(r.originalHider.toLowerCase())) return false;
      if (blocked.has(r.finderUsername.toLowerCase())) return false;
      // Original hider only sees a nudge/challenge once the finder ACTUALLY re-hid the relic!
      const iAmHiderOnly =
        r.originalHider.toLowerCase() === username.toLowerCase() &&
        r.finderUsername.toLowerCase() !== username.toLowerCase();
      if (iAmHiderOnly && !r.challengeRaised) return false;
      return true;
    });

    // Pull live replies directly from the pure Reddit comment section under anchored banter comments!
    if (syncRedditReplies && isRedditPostId(postId)) {
      const anchored = valid.filter((r) => isRedditCommentId(r.commentId)).slice(0, 5);
      await Promise.all(
        anchored.map(async (rec) => {
          const cid = rec.commentId as `t1_${string}`;
          const cacheKey = `tv:banter_rcmt:${cid}`;
          try {
            let redditReplies: RelicBanterReply[] | null = null;
            const cached = await redis.get(cacheKey);
            if (cached) {
              const parsed: unknown = JSON.parse(cached);
              if (Array.isArray(parsed)) redditReplies = parsed as RelicBanterReply[];
            }
            if (!redditReplies) {
              const tree = await reddit
                .getComments({
                  postId,
                  commentId: cid,
                  depth: 6,
                  sort: 'old',
                  pageSize: 30,
                  limit: 30,
                })
                .all()
                .catch(() => []);
              redditReplies = [];
              for (const cm of tree) {
                if (!cm || cm.removed || cm.id === cid) continue;
                const screened = sanitizeAndScreenUserText(cm.body, 220);
                if (!screened.ok || screened.text.length === 0) continue;
                redditReplies.push({
                  id: cm.id,
                  author: cm.authorName,
                  text: screened.text,
                  createdAtMs: cm.createdAt.getTime(),
                  fromReddit: true,
                });
              }
              await redis.set(cacheKey, JSON.stringify(redditReplies), {
                expiration: new Date(Date.now() + 15_000),
              });
            }

            // Merge pure Reddit replies cleanly without duplicating in-game replies
            const normSig = (author: string, body: string): string => {
              const stripped = body.replace(/^u\/[A-Za-z0-9_-]+\s*[—:-]?\s*/i, '').trim().toLowerCase();
              return `${author.toLowerCase()}:${stripped.slice(0, 44)}`;
            };
            const existingIds = new Set(rec.replies.map((r) => r.id));
            const existingSigs = new Set(rec.replies.map((r) => normSig(r.author, r.text)));
            for (const rr of redditReplies) {
              if (blocked.has(rr.author.toLowerCase())) continue;
              const sig = normSig(rr.author, rr.text);
              if (existingIds.has(rr.id) || existingSigs.has(sig)) continue;
              rec.replies.push(rr);
              existingIds.add(rr.id);
              existingSigs.add(sig);
            }
            rec.replies.sort((a, b) => a.createdAtMs - b.createdAtMs);
          } catch {
            // Non-fatal Reddit comment sync skip
          }
        })
      );
    }

    // Auto-prune unreplied nudges older than 3 games (after syncing any direct Reddit comment replies!)
    const expiredIds: string[] = [];
    const activeValid = valid.filter((rec) => {
      if (
        isUnrepliedNudgeExpired({
          myUsername: username,
          nudgeUpdatedAtMs: rec.updatedAtMs,
          replies: rec.replies,
          userDiveTimestampsMs,
          maxUnrepliedGames: 3,
        })
      ) {
        expiredIds.push(rec.banterId);
        return false;
      }
      return true;
    });
    if (expiredIds.length > 0) {
      void redis.zRem(`tv:ubanter:${userKey}`, expiredIds).catch(() => {});
    }

    // Filter blocked authors out of replies too
    return activeValid.map((rec) => {
      const safeReplies = rec.replies.filter((rp) => !blocked.has(rp.author.toLowerCase()));
      return toPublicBanterThread({ ...rec, replies: safeReplies }, username);
    });
  } catch {
    return [];
  }
}

/**
 * Selects the 4 hidden relics for a diver's Seek-First dive:
 * 1) Priority challenge relics (if accepting a rival's challenge!)
 * 2) Live background cohort teammates' real hides in this trench
 * 3) Persistent Living Relic Vault hides (unfound hides from ANY window or earlier day prioritized!)
 * 4) Sneaky tucked-away default spots (inside wrecks, under hulls/wings, wall pockets) ONLY if no human hide exists yet.
 */
async function loadRecentMatchHistory(userKey: string): Promise<RecentDiveMatchRecord[]> {
  try {
    const raw = await redis.get(`tv:urecent_rivals:${userKey}`);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentDiveMatchRecord =>
          isRecord(item) &&
          Array.isArray(item.rivals) &&
          typeof item.hadNudge === 'boolean' &&
          typeof item.atMs === 'number'
      )
      .slice(0, 4);
  } catch {
    return [];
  }
}

async function recordRecentMatchHistory(
  userKey: string,
  entry: RecentDiveMatchRecord
): Promise<void> {
  try {
    const prev = await loadRecentMatchHistory(userKey);
    const next = [entry, ...prev].slice(0, 4);
    await redis.set(`tv:urecent_rivals:${userKey}`, JSON.stringify(next), {
      expiration: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
  } catch {
    // Non-fatal match history skip
  }
}

async function buildSeekFourTargetsForPlayer(params: {
  dive: DailyDiveSpec;
  cohortGroup: GroupRecord;
  mySeatIndex: number;
  userKey: string;
  username: string;
  priorityByKind?: Partial<Record<ArtifactKind, PersistentRelicRecord>>;
  blockedUsernames?: Set<string>;
  recentRivalUsernames?: Set<string>;
  quietMode?: boolean;
  diveMode?: DiveMode;
}): Promise<{
  seekTargets: ArtifactPlacement[];
  seekTargetMeta: Record<string, SeekTargetMeta>;
}> {
  const {
    dive,
    cohortGroup,
    mySeatIndex,
    userKey,
    username,
    priorityByKind,
    blockedUsernames,
    recentRivalUsernames,
    quietMode,
  } = params;
  const meLower = username.toLowerCase();
  const isBlocked = (name: string | null | undefined): boolean =>
    Boolean(name && blockedUsernames && blockedUsernames.has(name.toLowerCase()));

  const [foundDoneMap, ...vaultLists] = await Promise.all([
    redis.hGetAll(`tv:urelicsdone:${userKey}`),
    ...ARTIFACT_SLOTS.map((kind) => loadPersistentVaultForKind(kind)),
  ]);

  // Sneaky deterministic defaults as fallback when no human hide exists for an artifact kind
  const sneakyDefaults = generateBotPlacementsForGroup(
    dive,
    (cohortGroup.groupSeq * 2654435761 + mySeatIndex * 97531 + Date.now()) >>> 0
  );

  const chosenPlacements: ArtifactPlacement[] = [];
  const seekTargetMeta: Record<string, SeekTargetMeta> = {};
  const usedHiders = new Set<string>();

  for (let seatIdx = 0; seatIdx < RELICS_PER_DIVE; seatIdx++) {
    const kind = ARTIFACT_SLOTS[seatIdx]!;
    let pickedPlacement: ArtifactPlacement | null = null;
    let pickedMeta: SeekTargetMeta = {
      relicId: null,
      hiderUserKey: null,
      hiderUsername: null,
      teaseNote: '',
      trenchId: dive.trenchId,
      sourceGroupId: cohortGroup.groupId,
      placedAtMs: null,
    };

    const fitsSpacing = (p: ArtifactPlacement): boolean => {
      for (const prev of chosenPlacements) {
        const d = Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
        if (d < 10) return false;
      }
      return true;
    };

    // 1. Challenge priority relic (e.g., u/Alice challenged you!)
    const prio = priorityByKind?.[kind];
    if (
      prio &&
      prio.hiderUserKey !== userKey &&
      prio.hiderUsername.toLowerCase() !== meLower &&
      !isBlocked(prio.hiderUsername)
    ) {
      pickedPlacement = { ...prio.placement, seatIndex: seatIdx, kind };
      pickedMeta = {
        relicId: prio.relicId,
        hiderUserKey: prio.hiderUserKey,
        hiderUsername: prio.hiderUsername,
        teaseNote: quietMode ? '' : prio.teaseNote,
        trenchId: prio.trenchId,
        sourceGroupId: prio.sourceGroupId,
        placedAtMs: prio.placedAtMs,
        volleyCount: prio.volleyCount ?? 1,
        rootCommentId: prio.rootCommentId ?? null,
      };
      usedHiders.add(prio.hiderUsername.toLowerCase());
    }

    // 2. Active background cohort teammate's real hide in this trench
    if (!pickedPlacement && !quietMode) {
      const cohortMate = cohortGroup.seats.find(
        (s) =>
          s.humanUserKey !== null &&
          s.humanUserKey !== userKey &&
          s.humanUsername !== null &&
          s.humanUsername.toLowerCase() !== meLower &&
          !isBlocked(s.humanUsername) &&
          (s.rehiddenPlacements?.[String(seatIdx)] || (s.seatIndex === seatIdx && s.placementIsHuman))
      );
      if (cohortMate && cohortMate.humanUsername) {
        const matePlace =
          cohortMate.rehiddenPlacements?.[String(seatIdx)] ?? cohortMate.placement;
        const cand: ArtifactPlacement = { ...matePlace, seatIndex: seatIdx, kind };
        if (fitsSpacing(cand)) {
          const mateRelicRef = cohortMate.rehiddenRelicIds?.find((r) => r.kind === kind);
          const vaultEntry = mateRelicRef
            ? (vaultLists[seatIdx] ?? []).find((v) => v.relicId === mateRelicRef.relicId)
            : null;
          if (!vaultEntry || foundDoneMap[vaultEntry.relicId] !== '1') {
            pickedPlacement = cand;
            pickedMeta = {
              relicId: vaultEntry?.relicId ?? mateRelicRef?.relicId ?? null,
              hiderUserKey: cohortMate.humanUserKey,
              hiderUsername: cohortMate.humanUsername,
              teaseNote: vaultEntry?.teaseNote ?? '',
              trenchId: cohortGroup.trenchId,
              sourceGroupId: cohortGroup.groupId,
              placedAtMs: cohortMate.hideSubmittedAtMs,
              volleyCount: vaultEntry?.volleyCount ?? 1,
              rootCommentId: vaultEntry?.rootCommentId ?? null,
            };
            usedHiders.add(cohortMate.humanUsername.toLowerCase());
          }
        }
      }
    }

    // 3. Persistent Living Relic Vault — Smart auto-matching with anti-repetition!
    // De-prioritizes recently matched hiders and adds light randomization so players naturally
    // meet fresh divers instead of repeating matches with the same known players.
    if (!pickedPlacement && !quietMode) {
      const pool = (vaultLists[seatIdx] ?? []).filter(
        (r) =>
          r.hiderUserKey !== userKey &&
          r.hiderUsername.toLowerCase() !== meLower &&
          !isBlocked(r.hiderUsername) &&
          foundDoneMap[r.relicId] !== '1'
      );
      const jitterSalt = Math.floor(Math.random() * 1_000_000);
      const jitterOf = (id: string): number => {
        let h = jitterSalt ^ 2166136261;
        for (let i = 0; i < id.length; i++) {
          h ^= id.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        return (h >>> 0) % 1000;
      };
      pool.sort((a, b) => {
        // Distinct hiders across the 2 relics in this dive
        const aUsedNow = usedHiders.has(a.hiderUsername.toLowerCase()) ? 1 : 0;
        const bUsedNow = usedHiders.has(b.hiderUsername.toLowerCase()) ? 1 : 0;
        if (aUsedNow !== bUsedNow) return aUsedNow - bUsedNow;
        // Prefer fresh players the diver hasn't matched with in their recent dives
        const aRecent = recentRivalUsernames?.has(a.hiderUsername.toLowerCase()) ? 1 : 0;
        const bRecent = recentRivalUsernames?.has(b.hiderUsername.toLowerCase()) ? 1 : 0;
        if (aRecent !== bRecent) return aRecent - bRecent;
        // Unfound relics (findsCount === 0) come before already-found ones
        const aUnfound = a.findsCount === 0 ? 0 : 1;
        const bUnfound = b.findsCount === 0 ? 0 : 1;
        if (aUnfound !== bUnfound) return aUnfound - bUnfound;
        // Prefer today's reef terrain first, then randomized freshness
        const aSameTrench = a.trenchId === dive.trenchId ? 0 : 1;
        const bSameTrench = b.trenchId === dive.trenchId ? 0 : 1;
        if (aSameTrench !== bSameTrench) return aSameTrench - bSameTrench;
        return jitterOf(a.relicId) - jitterOf(b.relicId);
      });
      for (const rec of pool) {
        const cand: ArtifactPlacement = { ...rec.placement, seatIndex: seatIdx, kind };
        if (fitsSpacing(cand)) {
          pickedPlacement = cand;
          pickedMeta = {
            relicId: rec.relicId,
            hiderUserKey: rec.hiderUserKey,
            hiderUsername: rec.hiderUsername,
            teaseNote: rec.teaseNote,
            trenchId: rec.trenchId,
            sourceGroupId: rec.sourceGroupId,
            placedAtMs: rec.placedAtMs,
            volleyCount: rec.volleyCount ?? 1,
            rootCommentId: rec.rootCommentId ?? null,
          };
          usedHiders.add(rec.hiderUsername.toLowerCase());
          break;
        }
      }
    }

    // 4. Sneaky tucked-away default spot (wrecks, under hulls/wings, wall crevices) when no human hide exists yet
    if (!pickedPlacement) {
      const def = sneakyDefaults[seatIdx]!;
      pickedPlacement = { ...def, seatIndex: seatIdx, kind };
    }

    chosenPlacements.push(pickedPlacement);
    seekTargetMeta[String(seatIdx)] = pickedMeta;
  }

  return { seekTargets: chosenPlacements, seekTargetMeta };
}

/**
 * Automatically assigns a diver into a live background 4-diver cohort (zero squad picker UI!)
 * and builds their fresh 4-relic Seek-First dive session.
 */
async function startFreshSeekFirstDive(params: {
  trenchId: string;
  dive: DailyDiveSpec;
  userKey: string;
  username: string;
  priorityByKind?: Partial<Record<ArtifactKind, PersistentRelicRecord>>;
  challengeHostUsername?: string | null;
  challengeNote?: string | null;
  nudgeBanterId?: string | null;
  nudgeRelicKind?: ArtifactKind | null;
  preferredGroupId?: string | null;
  safety?: SafetySettings;
  forceQuiet?: boolean;
  diveMode?: DiveMode;
}): Promise<{ group: GroupRecord; seatIndex: number }> {
  const {
    trenchId,
    dive,
    userKey,
    username,
    priorityByKind,
    challengeHostUsername,
    challengeNote,
    nudgeBanterId,
    nudgeRelicKind,
    preferredGroupId,
    forceQuiet,
    diveMode = 'past',
  } = params;

  const safety = params.safety ?? (await getUserSafetySettings(userKey));
  const effectiveQuiet = Boolean(forceQuiet || safety.quietMode);
  const blockedSet = new Set(safety.blockedUsers.map((u) => u.toLowerCase()));
  const recentHistory = effectiveQuiet ? [] : await loadRecentMatchHistory(userKey);
  const recentRivalSet = new Set<string>();
  for (const h of recentHistory) {
    for (const r of h.rivals) {
      if (r) recentRivalSet.add(r.trim().toLowerCase());
    }
  }

  let group: GroupRecord | null = null;
  let claimedSeat = -1;

  // Try preferred group first (e.g., joining a challenger's background cohort if seats open)
  if (preferredGroupId) {
    const loaded = await loadGroup(preferredGroupId);
    if (
      loaded &&
      loaded.trenchId === trenchId &&
      !loaded.seats.some((s) => s.humanUserKey === userKey)
    ) {
      const lockKey = `tv:seatlock:${loaded.groupId}`;
      for (let i = 0; i < GROUP_MAX_PLAYERS; i++) {
        if (loaded.seats[i]!.humanUserKey !== null) continue;
        const won = await redis.hSetNX(lockKey, String(i), userKey);
        if (won === 1) {
          claimedSeat = i;
          group = loaded;
          await redis.expire(lockKey, TRENCH_KEY_TTL_SEC);
          break;
        }
      }
    }
  }

  // Otherwise join an open background cohort in this 4-hour trench (auto-forming groups of 4 in the background!)
  if (!group || claimedSeat < 0) {
    const openCandidates = await ensureAndListOpenGroups(trenchId, dive, userKey);
    for (const cand of openCandidates) {
      const loaded = await loadGroup(cand.groupId);
      if (!loaded || loaded.seats.some((s) => s.humanUserKey === userKey)) continue;
      const lockKey = `tv:seatlock:${loaded.groupId}`;
      for (let i = 0; i < GROUP_MAX_PLAYERS; i++) {
        if (loaded.seats[i]!.humanUserKey !== null) continue;
        const won = await redis.hSetNX(lockKey, String(i), userKey);
        if (won === 1) {
          claimedSeat = i;
          group = loaded;
          await redis.expire(lockKey, TRENCH_KEY_TTL_SEC);
          break;
        }
      }
      if (group && claimedSeat >= 0) break;
    }
  }

  // Fallback: create a brand-new background cohort
  if (!group || claimedSeat < 0) {
    const created = await createOpenGroup(trenchId, dive);
    await redis.hSetNX(`tv:seatlock:${created.groupId}`, '0', userKey);
    await redis.expire(`tv:seatlock:${created.groupId}`, TRENCH_KEY_TTL_SEC);
    group = created;
    claimedSeat = 0;
  }

  const { seekTargets, seekTargetMeta } = await buildSeekFourTargetsForPlayer({
    dive,
    cohortGroup: group,
    mySeatIndex: claimedSeat,
    userKey,
    username,
    ...(priorityByKind && !effectiveQuiet ? { priorityByKind } : {}),
    blockedUsernames: blockedSet,
    recentRivalUsernames: recentRivalSet,
    quietMode: effectiveQuiet,
    diveMode,
  });

  const now = Date.now();
  void recordUserDiveTimestamp(userKey, now);
  if (!effectiveQuiet) {
    const matchedRivals = Array.from(
      new Set(
        Object.values(seekTargetMeta)
          .map((m) => m.hiderUsername)
          .filter((u): u is string => Boolean(u && u.toLowerCase() !== username.toLowerCase()))
      )
    );
    void recordRecentMatchHistory(userKey, {
      rivals: matchedRivals,
      hadNudge: Boolean(nudgeBanterId || challengeHostUsername),
      atMs: now,
    });
  }
  const seat = group.seats[claimedSeat]!;
  seat.humanUserKey = userKey;
  seat.humanUsername = username;
  seat.joinedAtMs = now;
  seat.seekStartedAtMs = now;
  seat.phaseMode = 'seek_first';
  seat.seekTargets = seekTargets;
  seat.seekTargetMeta = seekTargetMeta;
  seat.foundTargetSeats = [];
  seat.rehiddenPlacements = {};
  seat.rehiddenRelicIds = [];
  seat.foundBanterIdsBySeat = {};
  seat.placementIsHuman = false;
  seat.completedAtMs = null;
  seat.challengeHostUsername = effectiveQuiet ? null : (challengeHostUsername ?? null);
  seat.challengeNote = effectiveQuiet ? null : (challengeNote ?? null);
  seat.nudgeBanterId = effectiveQuiet ? null : (nudgeBanterId ?? null);
  seat.nudgeRelicKind = effectiveQuiet ? null : (nudgeRelicKind ?? null);
  seat.isQuietDive = effectiveQuiet;

  await saveSeatRecord(group.groupId, seat);

  const freshest = (await loadGroup(group.groupId)) ?? group;
  const activeRefKey = `tv:uactive:${trenchId}:${userKey}`;
  const openKey = `tv:open:${trenchId}`;
  const nextHumanCount = countHumans(freshest);

  const ops: Promise<unknown>[] = [
    redis.set(activeRefKey, JSON.stringify({ groupId: freshest.groupId, seatIndex: claimedSeat }), {
      expiration: new Date(now + TRENCH_KEY_TTL_SEC * 1000),
    }),
  ];
  if (nextHumanCount >= GROUP_MAX_PLAYERS) {
    ops.push(redis.zRem(openKey, [freshest.groupId]));
  } else {
    ops.push(
      redis.zAdd(openKey, {
        member: freshest.groupId,
        score: openSortScore(nextHumanCount, freshest.groupSeq),
      })
    );
  }
  await Promise.all(ops);

  return { group: freshest, seatIndex: claimedSeat };
}

async function recordHideToTrenchPool(
  trenchId: string,
  userKey: string,
  username: string,
  placement: ArtifactPlacement
): Promise<void> {
  if (!username || username === 'diver') return;
  try {
    const poolKey = `tv:hidepool:${trenchId}`;
    const rec: TrenchPoolHideRecord = {
      kind: placement.kind,
      userKey,
      username,
      placement: { ...placement },
      createdAtMs: Date.now(),
    };
    await Promise.all([
      redis.hSet(poolKey, { [`${placement.kind}:${userKey}`]: JSON.stringify(rec) }),
      redis.expire(poolKey, TRENCH_KEY_TTL_SEC),
    ]);
  } catch {
    // Non-fatal hide pool update
  }
}

/**
 * Replaces pure bot fallback placements on open seats with real human hides submitted
 * by other Redditors in the same 4-hour trench. Keeps humanUserKey = null so friends
 * can still claim those seats and drop their own hides anytime!
 */
async function hydrateBotSeatsFromTrenchPool(
  group: GroupRecord,
  excludeUserKey?: string
): Promise<void> {
  const needsHydration = group.seats.some(
    (s) => s.humanUserKey === null && !s.placementIsHuman && !s.poolSourceUsername
  );
  if (!needsHydration) return;

  try {
    const rawPool = await redis.hGetAll(`tv:hidepool:${group.trenchId}`);
    const entries: TrenchPoolHideRecord[] = [];
    for (const raw of Object.values(rawPool)) {
      try {
        const parsed = JSON.parse(raw) as TrenchPoolHideRecord;
        if (
          parsed &&
          typeof parsed.username === 'string' &&
          typeof parsed.userKey === 'string' &&
          parsed.placement &&
          typeof parsed.placement.x === 'number'
        ) {
          entries.push(parsed);
        }
      } catch {
        // Ignore malformed pool record
      }
    }
    if (entries.length === 0) return;

    // Sort newest real hides first so active trench divers' spots get discovered!
    entries.sort((a, b) => b.createdAtMs - a.createdAtMs);

    const usedUsernames = new Set<string>();
    for (const s of group.seats) {
      if (s.humanUsername) usedUsernames.add(s.humanUsername.toLowerCase());
      if (s.poolSourceUsername) usedUsernames.add(s.poolSourceUsername.toLowerCase());
    }

    const updatedSeats: GroupSeatRecord[] = [];
    for (const seat of group.seats) {
      if (seat.humanUserKey !== null || seat.placementIsHuman || seat.poolSourceUsername) {
        continue;
      }
      const match = entries.find((e) => {
        if (e.kind !== seat.kind) return false;
        if (excludeUserKey && e.userKey === excludeUserKey) return false;
        if (usedUsernames.has(e.username.toLowerCase())) return false;
        // Keep >= 16m spacing from the other 3 placements in this squad
        for (const other of group.seats) {
          if (other.seatIndex === seat.seatIndex) continue;
          const dist = Math.hypot(
            e.placement.x - other.placement.x,
            e.placement.y - other.placement.y,
            e.placement.z - other.placement.z
          );
          if (dist < 16) return false;
        }
        return true;
      });
      if (match) {
        seat.placement = { ...match.placement, seatIndex: seat.seatIndex, kind: seat.kind };
        seat.poolSourceUsername = match.username;
        usedUsernames.add(match.username.toLowerCase());
        updatedSeats.push(seat);
      }
    }

    if (updatedSeats.length > 0) {
      await Promise.all(updatedSeats.map((s) => saveSeatRecord(group.groupId, s)));
    }
  } catch {
    // Non-fatal fallback to deterministic bot placement
  }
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
      ...(typeof parsedMeta.sourceGroupId === 'string'
        ? { sourceGroupId: parsedMeta.sourceGroupId }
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

function buildActiveGroupSession(
  group: GroupRecord,
  mySeatIndex: number,
  options?: {
    isCounterHunt?: boolean;
    counterHuntSeats?: number[];
    safety?: SafetySettings;
    extraBottles?: ReadonlyArray<BottleMessage>;
  }
): ActiveGroupSession {
  const mySeat = group.seats[mySeatIndex]!;
  const humanMembers = group.seats
    .map((s) => s.humanUsername)
    .filter((u): u is string => typeof u === 'string' && u.length > 0);

  const isQuiet = Boolean(options?.safety?.quietMode || mySeat.isQuietDive);
  const blockedLower = new Set((options?.safety?.blockedUsers ?? []).map((u) => u.toLowerCase()));
  const mergeVisibleBottles = (): BottleMessage[] => {
    if (isQuiet) return [];
    const byId = new Map<string, BottleMessage>();
    for (const b of group.bottles) {
      if (blockedLower.has(b.author.toLowerCase())) continue;
      if (b.originalHider && blockedLower.has(b.originalHider.toLowerCase())) continue;
      byId.set(b.id, b);
    }
    for (const b of options?.extraBottles ?? []) {
      if (blockedLower.has(b.author.toLowerCase())) continue;
      if (b.originalHider && blockedLower.has(b.originalHider.toLowerCase())) continue;
      if (!byId.has(b.id)) byId.set(b.id, b);
    }
    return Array.from(byId.values()).slice(0, 16);
  };

  const isCounterHunt = Boolean(
    options?.isCounterHunt && options.counterHuntSeats && options.counterHuntSeats.length > 0
  );
  const counterHuntSeats = isCounterHunt ? [...(options?.counterHuntSeats ?? [])] : [];
  const isSeekFirst =
    mySeat.phaseMode === 'seek_first' &&
    Array.isArray(mySeat.seekTargets) &&
    mySeat.seekTargets.length > 0;

  if (isSeekFirst && !isCounterHunt) {
    const seekTargets = mySeat.seekTargets!;
    const targetTotal = seekTargets.length;
    const foundSet = new Set(mySeat.foundTargetSeats);
    const rehiddenMap = mySeat.rehiddenPlacements ?? {};
    const hiddenSeatIndices = Object.keys(rehiddenMap)
      .map((k) => Number.parseInt(k, 10))
      .filter((n) => Number.isFinite(n) && n >= 0 && n < targetTotal);
    const myHiddenPlacements = hiddenSeatIndices.map((idx) => ({ ...rehiddenMap[String(idx)]! }));

    // Step 1: Seek the 2 deeply hidden relics -> Step 2: Re-Hide 1..2 relics -> Completed
    const phase: 'hide' | 'seek' | 'completed' =
      mySeat.completedAtMs !== null
        ? 'completed'
        : mySeat.foundTargetSeats.length < targetTotal
          ? 'seek'
          : 'hide';

    // ONLY reveal hider usernames for relics ALREADY uncovered by this diver (zero pre-find bot/human leak!)
    const revealedHiders: RevealedRelicHider[] = [];
    const metaMap = mySeat.seekTargetMeta ?? {};
    for (const foundIdx of mySeat.foundTargetSeats) {
      const m = metaMap[String(foundIdx)];
      const p = seekTargets.find((t) => t.seatIndex === foundIdx);
      if (m && m.hiderUsername && p) {
        revealedHiders.push({
          seatIndex: foundIdx,
          kind: p.kind,
          username: m.hiderUsername,
          teaseNote: m.teaseNote,
          depthMeters: Math.round(Math.max(4, -p.y)),
          zoneHint: p.zoneHint,
          ...(m.trenchId && m.trenchId !== group.trenchId ? { isFromEarlierWindow: true } : {}),
        });
      }
    }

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

    // Pick next unhidden relic to hold in Step 2 (preferring one whose rival you just cracked!)
    let activeHideSeat = Math.min(mySeatIndex, Math.max(0, targetTotal - 1));
    if (phase === 'hide') {
      const crackedFirst = revealedHiders.find((r) => !hiddenSeatIndices.includes(r.seatIndex));
      const anyUnhidden = seekTargets.find((t) => !hiddenSeatIndices.includes(t.seatIndex))?.seatIndex;
      activeHideSeat = crackedFirst?.seatIndex ?? anyUnhidden ?? 0;
    }

    const craftSum = myHiddenPlacements.reduce((acc, p, idx) => {
      return acc + (idx === 0 ? p.craftScore : Math.round(p.craftScore * 0.35));
    }, 0);
    const totalScore =
      mySeat.seekTotalScore + craftSum + mySeat.hideDefenseScore + (mySeat.counterHuntBonusTotal ?? 0);

    return {
      trenchId: group.trenchId,
      groupId: group.groupId,
      groupName: group.groupName,
      mySeatIndex: activeHideSeat,
      myArtifactKind: getArtifactForSeat(activeHideSeat).id,
      phase,
      humanMembers,
      openSeatsCount: Math.max(0, GROUP_MAX_PLAYERS - humanMembers.length),
      myPlacement: myHiddenPlacements[myHiddenPlacements.length - 1] ?? null,
      myHiddenPlacements,
      hiddenSeatIndices,
      totalTargets: targetTotal,
      targetPlacements: seekTargets.map((p) => ({ ...p })),
      revealedHiders: isQuiet
        ? []
        : revealedHiders.filter((r) => !blockedLower.has(r.username.toLowerCase())),
      foundSeatIndices: [...foundSet],
      tippedSeatIndices: [...(mySeat.tippedSeats ?? [])],
      bottles: mergeVisibleBottles(),
      ghostTrails: isQuiet ? [] : ghostTrails,
      ...(!isQuiet && mySeat.challengeHostUsername
        ? { challengeHostUsername: mySeat.challengeHostUsername }
        : {}),
      ...(!isQuiet && mySeat.challengeNote ? { challengeNote: mySeat.challengeNote } : {}),
      ...(!isQuiet && mySeat.nudgeBanterId ? { nudgeBanterId: mySeat.nudgeBanterId } : {}),
      ...(!isQuiet && mySeat.nudgeRelicKind ? { nudgeRelicKind: mySeat.nudgeRelicKind } : {}),
      ...(isQuiet ? { isQuietDive: true } : {}),
      seekStartedAtMs: mySeat.seekStartedAtMs,
      sonarPingsUsed: mySeat.sonarPingsUsed,
      hideDefenseScore: mySeat.hideDefenseScore,
      seekTotalScore: mySeat.seekTotalScore,
      totalScore,
    };
  }

  const phase: 'hide' | 'seek' | 'completed' = isCounterHunt
    ? 'seek'
    : mySeat.completedAtMs !== null
      ? 'completed'
      : mySeat.placementIsHuman
        ? 'seek'
        : 'hide';

  const targetSeats = group.seats.filter((s) => s.seatIndex !== mySeatIndex);
  const targetPlacements: ArtifactPlacement[] = targetSeats.map((s) => ({ ...s.placement }));
  const targetHiders: TargetHiderInfo[] = targetSeats.map((s) => ({
    seatIndex: s.seatIndex,
    kind: s.kind,
    hiderUsername:
      s.placementIsHuman && s.humanUsername
        ? s.humanUsername
        : s.poolSourceUsername ?? null,
    source:
      s.placementIsHuman && s.humanUsername
        ? 'squadmate'
        : s.poolSourceUsername
          ? 'trench_pool'
          : 'bot',
  }));

  // During a Counter-Hunt, seats you already cleared are marked found so ONLY new rival hides remain!
  const foundSeatIndices = isCounterHunt
    ? targetSeats
        .map((s) => s.seatIndex)
        .filter((idx) => !counterHuntSeats.includes(idx))
    : [...mySeat.foundTargetSeats];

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
  const totalScore =
    mySeat.seekTotalScore + hideCraft + mySeat.hideDefenseScore + (mySeat.counterHuntBonusTotal ?? 0);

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
    totalTargets: targetSeats.length,
    targetPlacements,
    targetHiders,
    foundSeatIndices,
    tippedSeatIndices: [...(mySeat.tippedSeats ?? [])],
    bottles: group.bottles,
    ghostTrails,
    ...(group.isBountyChallenge ? { isBountyChallenge: true } : {}),
    ...(group.bountyTargetUsername ? { bountyTargetUsername: group.bountyTargetUsername } : {}),
    ...(isCounterHunt ? { isCounterHunt: true, counterHuntSeats } : {}),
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
  excludeUsername?: string,
  excludeUserKey?: string
): Promise<TrenchBountySpot[]> {
  const [bountyMap, openIds, doneMap] = await Promise.all([
    redis.hGetAll(`tv:bounties:${trenchId}`),
    redis.zRange(`tv:open:${trenchId}`, 0, 24, { by: 'rank' }),
    excludeUserKey
      ? redis.hGetAll(`tv:ubdone:${trenchId}:${excludeUserKey}`)
      : Promise.resolve({} as Record<string, string>),
  ]);
  const openSet = new Set(openIds.map((e) => e.member));
  const candidates: TrenchBountySpot[] = [];

  for (const raw of Object.values(bountyMap)) {
    try {
      const parsed = JSON.parse(raw) as TrenchBountySpot;
      if (!parsed || typeof parsed.groupId !== 'string' || typeof parsed.hiderUsername !== 'string') {
        continue;
      }
      if (excludeUsername && parsed.hiderUsername === excludeUsername) continue;
      if (doneMap[parsed.groupId] === '1') continue;
      candidates.push({
        ...parsed,
        isOpenGroup: openSet.has(parsed.groupId),
      });
    } catch {
      // Ignore malformed bounty
    }
  }

  candidates.sort((a, b) => {
    const scoreA = a.defenseScore * 2 + a.craftScore - a.findsCount * 35;
    const scoreB = b.defenseScore * 2 + b.craftScore - b.findsCount * 35;
    return scoreB - scoreA;
  });

  // Verify live group state so completed squads, past-trench squads, and already-seated squads NEVER appear as broken hunts!
  const probeList = candidates.slice(0, 12);
  const loadedGroups = await Promise.all(probeList.map((s) => loadGroup(s.groupId)));
  const verified: TrenchBountySpot[] = [];
  for (let i = 0; i < probeList.length && verified.length < 3; i++) {
    const spot = probeList[i]!;
    const grp = loadedGroups[i];
    if (!grp || grp.trenchId !== trenchId) continue;
    if (
      excludeUserKey &&
      grp.seats.some((s) => s.humanUserKey === excludeUserKey)
    ) {
      continue;
    }
    if (
      excludeUsername &&
      grp.seats.some((s) => s.humanUsername === excludeUsername)
    ) {
      continue;
    }
    verified.push({
      ...spot,
      isOpenGroup: countHumans(grp) < GROUP_MAX_PLAYERS,
    });
  }

  const avatars = await Promise.all(verified.map((s) => getCachedSnoovatar(s.hiderUsername)));
  return verified.map((s, i) => ({
    ...s,
    hiderSnoovatarUrl: avatars[i] ?? null,
  }));
}

async function readCombinedRankLadder(
  trenchId: string,
  dateKey: string,
  weekKey: string
): Promise<RankedPeerInput[]> {
  const [trenchTop, trenchMeta, dayTop, dayMeta, weekTop, weekMeta] = await Promise.all([
    redis.zRange(`tv:trench_lb:${trenchId}`, 0, 79, { by: 'rank', reverse: true }),
    redis.hGetAll(`tv:trench_meta:${trenchId}`),
    redis.zRange(`tv:cumul_lb:${dateKey}`, 0, 59, { by: 'rank', reverse: true }),
    redis.hGetAll(`tv:cumul_meta:${dateKey}`),
    redis.zRange(`tv:week_lb:${weekKey}`, 0, 59, { by: 'rank', reverse: true }),
    redis.hGetAll(`tv:week_meta:${weekKey}`),
  ]);

  const parseMedal = (raw: string | undefined): MedalRank => {
    if (!raw) return 'C';
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isRecord(parsed) && typeof parsed.medal === 'string') {
        return parseMedalRank(parsed.medal) ?? 'C';
      }
    } catch {
      // Ignore malformed meta
    }
    return 'C';
  };

  // Prefer current 4h trench rankings; supplement with today & weekly ladders so small trenches still batch cleanly
  const seen = new Set<string>();
  const rows: RankedPeerInput[] = [];
  const pushFrom = (
    list: Array<{ member: string; score: number }>,
    meta: Record<string, string>
  ): void => {
    for (const e of list) {
      if (!e.member || e.member === 'diver' || seen.has(e.member)) continue;
      seen.add(e.member);
      rows.push({
        username: e.member,
        score: Math.round(e.score),
        medal: parseMedal(meta[e.member]),
      });
    }
  };
  pushFrom(trenchTop, trenchMeta);
  if (rows.length < 8) pushFrom(dayTop, dayMeta);
  if (rows.length < 8) pushFrom(weekTop, weekMeta);
  return rows;
}

async function getClosestRankedPeersForUser(
  trenchId: string,
  dateKey: string,
  weekKey: string,
  username: string
): Promise<{
  myRank: number | null;
  myScore: number;
  rivals: RankedRivalPeer[];
  ladder: RankedPeerInput[];
}> {
  const ladder = await readCombinedRankLadder(trenchId, dateKey, weekKey);
  const matched = selectClosestRankedRivals(ladder, username, 3);
  const avatars = await Promise.all(matched.rivals.map((r) => getCachedSnoovatar(r.username)));
  return {
    myRank: matched.myRank,
    myScore: matched.myScore,
    ladder,
    rivals: matched.rivals.map((r, idx) => ({
      ...r,
      snoovatarUrl: avatars[idx] ?? null,
    })),
  };
}

async function loadHuntInvite(inviteId: string): Promise<HuntInviteRecord | null> {
  const raw = await redis.get(`tv:hinv:${inviteId}`);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      isRecord(parsed) &&
      typeof parsed.inviteId === 'string' &&
      typeof parsed.trenchId === 'string' &&
      typeof parsed.groupId === 'string' &&
      typeof parsed.inviterUsername === 'string' &&
      Array.isArray(parsed.invitedUsernames)
    ) {
      return parsed as HuntInviteRecord;
    }
  } catch {
    // Ignore malformed invite
  }
  return null;
}

async function listRelevantHuntInvites(params: {
  trenchId: string;
  dateKey: string;
  weekKey: string;
  username: string;
  userKey: string;
  preloadedLadder?: RankedPeerInput[];
}): Promise<HuntInviteSummary[]> {
  const { trenchId, dateKey, weekKey, username, userKey, preloadedLadder } = params;
  const [rawIds, doneMap, ladder] = await Promise.all([
    redis.zRange(`tv:trench_invs:${trenchId}`, 0, 15, { by: 'rank', reverse: true }),
    redis.hGetAll(`tv:ubdone:${trenchId}:${userKey}`),
    preloadedLadder ? Promise.resolve(preloadedLadder) : readCombinedRankLadder(trenchId, dateKey, weekKey),
  ]);

  if (rawIds.length === 0) return [];
  const records = await Promise.all(rawIds.map((e) => loadHuntInvite(e.member)));
  const validRecords = records.filter((r): r is HuntInviteRecord => r !== null && r.trenchId === trenchId);
  if (validRecords.length === 0) return [];

  const groups = await Promise.all(validRecords.map((r) => loadGroup(r.groupId)));
  const rankLookup = new Map<string, number>();
  ladder.forEach((entry, i) => rankLookup.set(entry.username, i + 1));

  const summaries: HuntInviteSummary[] = [];
  for (let i = 0; i < validRecords.length; i++) {
    const inv = validRecords[i]!;
    const grp = groups[i];
    if (!grp || grp.trenchId !== trenchId) continue;

    const joinedUsernames = grp.seats
      .map((s) => s.humanUsername)
      .filter((u): u is string => typeof u === 'string' && u.length > 0);
    const seatsOpen = Math.max(0, GROUP_MAX_PLAYERS - joinedUsernames.length);
    const mySeat = grp.seats.find((s) => s.humanUserKey === userKey);
    const alreadySeated = Boolean(mySeat && mySeat.completedAtMs === null);
    const alreadyCompleted = Boolean(
      (mySeat && mySeat.completedAtMs !== null) || doneMap[grp.groupId] === '1'
    );
    const isMine = inv.inviterUserKey === userKey || inv.inviterUsername.toLowerCase() === username.toLowerCase();
    const meLower = username.toLowerCase();
    const isDirectlyInvited = inv.invitedUsernames.some((u) => u.toLowerCase() === meLower);

    // Show invites addressed to me, sent by me, or live open squad hunts with seats available
    if (!isDirectlyInvited && !isMine && (seatsOpen <= 0 || alreadyCompleted)) {
      continue;
    }

    const currentInviterRank = rankLookup.get(inv.inviterUsername) ?? null;
    const currentMyRank = rankLookup.get(username) ?? null;
    const inviterNowClosest = selectClosestRankedRivals(ladder, inv.inviterUsername, 3);
    const stillInClosestBracket = isMine
      ? true
      : inviterNowClosest.rivals.some((r) => r.username.toLowerCase() === meLower);

    const inviteeRankAtInvite =
      inv.invitedRanksAtInvite[username] ??
      Object.entries(inv.invitedRanksAtInvite).find(([k]) => k.toLowerCase() === meLower)?.[1] ??
      null;

    const evalState = evaluateHuntInviteState({
      inviteTrenchId: inv.trenchId,
      currentTrenchId: trenchId,
      seatsOpen,
      alreadySeated,
      alreadyCompleted,
      inviterRankAtInvite: inv.inviterRankAtInvite,
      currentInviterRank,
      inviteeRankAtInvite,
      currentInviteeRank: currentMyRank,
      stillInClosestBracket,
    });

    if (evalState.status === 'expired' || (evalState.status === 'completed' && !isMine)) {
      continue;
    }

    const hostSeat = grp.seats.find(
      (s) =>
        s.humanUserKey === inv.inviterUserKey ||
        (s.humanUsername && s.humanUsername.toLowerCase() === inv.inviterUsername.toLowerCase())
    );
    const hostHasHidden = Boolean(hostSeat?.placementIsHuman);
    const hostArtifactKind = hostSeat?.kind ?? null;

    summaries.push({
      inviteId: inv.inviteId,
      trenchId: inv.trenchId,
      groupId: inv.groupId,
      groupName: grp.groupName,
      inviterUsername: inv.inviterUsername,
      inviterRankAtInvite: inv.inviterRankAtInvite,
      currentInviterRank,
      invitedUsernames: inv.invitedUsernames,
      joinedUsernames,
      seatsOpen,
      note: inv.note,
      createdAtMs: inv.createdAtMs,
      commentId: inv.commentId,
      status: evalState.status,
      rankShifted: evalState.rankShifted,
      rankShiftLabel: evalState.rankShiftLabel,
      isMine,
      hostHasHidden,
      hostArtifactKind,
    });
  }

  // Prioritize invites directly addressed to me first, then newest
  const meLowerSort = username.toLowerCase();
  summaries.sort((a, b) => {
    const aDirect = a.invitedUsernames.some((u) => u.toLowerCase() === meLowerSort) ? 1 : 0;
    const bDirect = b.invitedUsernames.some((u) => u.toLowerCase() === meLowerSort) ? 1 : 0;
    if (aDirect !== bDirect) return bDirect - aDirect;
    return b.createdAtMs - a.createdAtMs;
  });

  const top = summaries.slice(0, 6);
  const avatars = await Promise.all(top.map((s) => getCachedSnoovatar(s.inviterUsername)));
  return top.map((s, idx) => ({
    ...s,
    inviterSnoovatarUrl: avatars[idx] ?? null,
  }));
}

/**
 * Whenever a real squadmate hides a relic in a squad, notifies & unlocks Counter-Hunts for
 * earlier squadmates who already cleared that seat when it was a bot or trench-pool hide!
 */
async function registerCounterHuntsForEarlierMates(params: {
  postId: string;
  group: GroupRecord;
  newHiderSeatIdx: number;
  newHiderKey: string;
  newHiderUsername: string;
}): Promise<void> {
  const { group, newHiderSeatIdx, newHiderKey } = params;
  const newSeat = group.seats[newHiderSeatIdx];
  if (!newSeat || !newSeat.placementIsHuman) return;
  const liveVersion = getSeatHideVersion(newSeat);
  const now = Date.now();

  for (const other of group.seats) {
    if (other.seatIndex === newHiderSeatIdx || !other.humanUserKey || other.humanUserKey === newHiderKey) {
      continue;
    }
    const alreadyHuntedThisSpot =
      other.huntedHideVersionBySeat?.[String(newHiderSeatIdx)] === liveVersion;
    if (alreadyHuntedThisSpot) continue;

    // Unlock Counter-Hunt silently in-game (no push notification spam!)
    const hadFoundOldVersion =
      other.completedAtMs !== null || other.foundTargetSeats.includes(newHiderSeatIdx);
    if (!hadFoundOldVersion) continue;

    const chKey = `tv:uchunts:${group.trenchId}:${other.humanUserKey}`;
    try {
      await Promise.all([
        redis.hSet(chKey, { [group.groupId]: String(now) }),
        redis.expire(chKey, TRENCH_KEY_TTL_SEC),
      ]);
    } catch {
      // Non-fatal counter-hunt registration
    }
  }
}

async function listCounterHuntOpportunities(
  trenchId: string,
  userKey: string
): Promise<CounterHuntOpportunity[]> {
  const chKey = `tv:uchunts:${trenchId}:${userKey}`;
  const rawMap = await redis.hGetAll(chKey);
  const groupIds = Object.keys(rawMap);
  if (groupIds.length === 0) return [];

  const groups = await Promise.all(groupIds.map((gid) => loadGroup(gid)));
  const staleIds: string[] = [];
  const results: CounterHuntOpportunity[] = [];

  for (let i = 0; i < groupIds.length; i++) {
    const gid = groupIds[i]!;
    const grp = groups[i];
    if (!grp || grp.trenchId !== trenchId) {
      staleIds.push(gid);
      continue;
    }
    const mySeatIdx = grp.seats.findIndex((s) => s.humanUserKey === userKey);
    const ts = Number.parseInt(rawMap[gid] ?? '0', 10) || grp.createdAtMs;

    if (mySeatIdx < 0) {
      // Cross-cohort Counter-Hunt: another diver found one of our relics and re-hid it in their own dive!
      const rehideHiders: CounterHuntOpportunity['newHiders'] = [];
      for (const s of grp.seats) {
        if (!s.humanUserKey || s.humanUserKey === userKey || !s.humanUsername) continue;
        const placements = Object.values(s.rehiddenPlacements ?? {});
        const list = placements.length > 0 ? placements : s.placementIsHuman ? [s.placement] : [];
        for (const p of list) {
          rehideHiders.push({
            seatIndex: p.seatIndex,
            username: s.humanUsername,
            kind: p.kind,
            depthMeters: Math.round(Math.max(4, -p.y)),
            zoneHint: p.zoneHint,
          });
        }
      }
      if (rehideHiders.length === 0) {
        staleIds.push(gid);
        continue;
      }
      results.push({
        groupId: grp.groupId,
        groupName: grp.groupName,
        trenchId: grp.trenchId,
        newHiders: rehideHiders.slice(0, 4),
        createdAtMs: ts,
      });
      continue;
    }
    const mySeat = grp.seats[mySeatIdx]!;
    if (mySeat.completedAtMs === null) {
      // Wait until their initial run finishes before surfacing as Counter-Hunt
      continue;
    }
    const pendingSeats = findPendingCounterHuntSeats({
      mySeatIndex: mySeatIdx,
      myCompletedAtMs: mySeat.completedAtMs,
      myHuntedHideVersionBySeat: mySeat.huntedHideVersionBySeat,
      seats: grp.seats,
    });
    if (pendingSeats.length === 0) {
      staleIds.push(gid);
      continue;
    }
    const newHiders = pendingSeats
      .map((idx) => grp.seats[idx]!)
      .filter((s) => s.humanUsername !== null)
      .map((s) => ({
        seatIndex: s.seatIndex,
        username: s.humanUsername as string,
        kind: s.kind,
        depthMeters: Math.round(Math.max(4, -s.placement.y)),
        zoneHint: s.placement.zoneHint,
      }));
    if (newHiders.length === 0) {
      staleIds.push(gid);
      continue;
    }
    results.push({
      groupId: grp.groupId,
      groupName: grp.groupName,
      trenchId: grp.trenchId,
      newHiders,
      createdAtMs: ts,
    });
  }

  if (staleIds.length > 0) {
    void redis.hDel(chKey, staleIds).catch(() => {});
  }

  results.sort((a, b) => b.createdAtMs - a.createdAtMs);
  return results.slice(0, 6);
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
    sourceGroupId: sourceGroup.groupId,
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

async function maybeNotifyCrownDethroned(_params: {
  postId: `t3_${string}`;
  trenchId: string;
  trenchName: string;
  prevLeaderUsername: string;
  newLeaderUsername: string;
  newScore: number;
  prevScore: number;
}): Promise<void> {
  // Leaderboard notifications are now consolidated into the single once-a-day Daily Leaderboard recap in scheduler.ts.
  await Promise.resolve();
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
): Promise<{
  group: GroupRecord;
  seatIndex: number;
  isCounterHunt?: boolean;
  counterHuntSeats?: number[];
} | null> {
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
    if (!seat || seat.humanUserKey !== userKey) {
      return null;
    }
    if (parsed.isCounterHunt === true && seat.completedAtMs !== null) {
      const pendingSeats = findPendingCounterHuntSeats({
        mySeatIndex: parsed.seatIndex,
        myCompletedAtMs: seat.completedAtMs,
        myHuntedHideVersionBySeat: seat.huntedHideVersionBySeat,
        seats: group.seats,
      });
      if (pendingSeats.length === 0) return null;
      return {
        group,
        seatIndex: parsed.seatIndex,
        isCounterHunt: true,
        counterHuntSeats: pendingSeats,
      };
    }
    if (seat.completedAtMs !== null) {
      return null;
    }
    return { group, seatIndex: parsed.seatIndex };
  } catch {
    return null;
  }
}

/**
 * Releases an unstarted active seat when a diver switches squads or accepts a hunt invite.
 * If the diver already hid a relic or found targets in the old squad, their progress stays safely intact
 * while their active-squad pointer moves to the newly joined squad.
 */
async function vacateOrSuspendActiveSeat(
  trenchId: string,
  userKey: string,
  existingActive: { group: GroupRecord; seatIndex: number }
): Promise<void> {
  const { group, seatIndex } = existingActive;
  const seat = group.seats[seatIndex];
  if (!seat || seat.humanUserKey !== userKey || seat.completedAtMs !== null) {
    return;
  }
  if (!seat.placementIsHuman && seat.foundTargetSeats.length === 0) {
    seat.humanUserKey = null;
    seat.humanUsername = null;
    seat.joinedAtMs = null;
    await saveSeatRecord(group.groupId, seat);
    await redis.hDel(`tv:seatlock:${group.groupId}`, [String(seatIndex)]);
    const freshest = (await loadGroup(group.groupId)) ?? group;
    const remainingHumans = countHumans(freshest);
    if (!freshest.isBountyChallenge && remainingHumans < GROUP_MAX_PLAYERS) {
      await redis.zAdd(`tv:open:${trenchId}`, {
        member: freshest.groupId,
        score: openSortScore(remainingHumans, freshest.groupSeq),
      });
    }
    void realtime
      .send(`tv_grp_${freshest.groupId}`, {
        type: 'roster-update',
        groupId: freshest.groupId,
        humanMembers: freshest.seats
          .map((s) => s.humanUsername)
          .filter((u): u is string => Boolean(u)),
      })
      .catch(() => {});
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
    if (isRedditPostId(postId)) {
      void redis.set('tv:active_post_id', postId).catch(() => {});
    }

    const weekKey = getUtcWeekKey(trench.dateKey);
    const [
      player,
      honors,
      activeRef,
      openGroups,
      bounties,
      closestPeerInfo,
      trenchLeaderboard,
      cumulativeLeaderboard,
      weeklyLeaderboard,
      recentActivity,
      stats,
      safety,
    ] = await Promise.all([
      getDiverTrenchStats(trench.trenchId, trench.dateKey, userKey, username),
      getDiverHonorsState(userKey, username, userId),
      getActiveGroupForUser(trench.trenchId, userKey),
      ensureAndListOpenGroups(trench.trenchId, dive, userKey),
      listTopBounties(trench.trenchId, username, userKey),
      getClosestRankedPeersForUser(trench.trenchId, trench.dateKey, weekKey, username),
      readLeaderboard(`tv:trench_lb:${trench.trenchId}`, `tv:trench_meta:${trench.trenchId}`),
      readLeaderboard(`tv:cumul_lb:${trench.dateKey}`, `tv:cumul_meta:${trench.dateKey}`),
      readLeaderboard(`tv:week_lb:${weekKey}`, `tv:week_meta:${weekKey}`),
      listRecentActivity(trench.trenchId),
      getTrenchSummaryStats(trench.trenchId),
      getUserSafetySettings(userKey),
    ]);

    const blockedLower = new Set(safety.blockedUsers.map((u) => u.toLowerCase()));
    const [rawHuntInvites, rawCounterHunts, banterThreads, revealBottles, feedBaits] =
      await Promise.all([
        listRelevantHuntInvites({
          trenchId: trench.trenchId,
          dateKey: trench.dateKey,
          weekKey,
          username,
          userKey,
          preloadedLadder: closestPeerInfo.ladder,
        }),
        listCounterHuntOpportunities(trench.trenchId, userKey),
        listBanterThreadsForUser({
          postId,
          userKey,
          username,
          safety,
          syncRedditReplies: true,
        }),
        loadRevealBottlesForTrench(trench.trenchId, safety),
        listRecentFeedBaits(safety),
      ]);
    const huntInvites = safety.quietMode
      ? []
      : rawHuntInvites.filter((inv) => !blockedLower.has(inv.inviterUsername.toLowerCase()));
    const counterHunts = safety.quietMode
      ? []
      : rawCounterHunts
          .map((ch) => ({
            ...ch,
            newHiders: ch.newHiders.filter((nh) => !blockedLower.has(nh.username.toLowerCase())),
          }))
          .filter((ch) => ch.newHiders.length > 0);

    return c.json<TrenchInitResponse>({
      type: 'trench-init',
      postId,
      serverNowMs,
      dive,
      player,
      honors,
      activeGroup: activeRef
        ? buildActiveGroupSession(activeRef.group, activeRef.seatIndex, {
            ...(activeRef.isCounterHunt ? { isCounterHunt: true } : {}),
            ...(activeRef.counterHuntSeats ? { counterHuntSeats: activeRef.counterHuntSeats } : {}),
            safety,
            extraBottles: revealBottles,
          })
        : null,
      openGroups,
      bounties,
      closestRivals: closestPeerInfo.rivals,
      huntInvites,
      counterHunts,
      banterThreads,
      safety,
      trenchLeaderboard,
      cumulativeLeaderboard,
      weeklyLeaderboard,
      recentActivity,
      feedBaits,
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

    // Allow seamless switching when player explicitly picks another squad or bounty; otherwise resume active squad
    const existingActive = await getActiveGroupForUser(trench.trenchId, userKey);
    if (existingActive) {
      if (
        existingActive.group.groupId === body.groupId ||
        (!body.switchSquad && !body.huntBounty)
      ) {
        const openGroups = await ensureAndListOpenGroups(trench.trenchId, dive, userKey);
        return c.json<JoinGroupResponse>({
          type: 'join-group',
          ok: true,
          message: `Resuming active squad ${existingActive.group.groupName}`,
          activeGroup: buildActiveGroupSession(existingActive.group, existingActive.seatIndex),
          openGroups,
        });
      }
      await vacateOrSuspendActiveSeat(trench.trenchId, userKey, existingActive);
    }

    if (body.trenchId !== trench.trenchId) {
      const weekKey = getUtcWeekKey(trench.dateKey);
      const [openGroups, bounties, huntInvites] = await Promise.all([
        ensureAndListOpenGroups(trench.trenchId, dive, userKey),
        listTopBounties(trench.trenchId, username, userKey),
        listRelevantHuntInvites({
          trenchId: trench.trenchId,
          dateKey: trench.dateKey,
          weekKey,
          username,
          userKey,
        }),
      ]);
      return c.json<JoinGroupResponse>(
        {
          type: 'join-group',
          ok: false,
          trenchRolledOver: true,
          message: `New daily reef started (${dive.trenchName})! Pick a fresh dive or hunt below.`,
          activeGroup: null,
          openGroups,
          bounties,
          huntInvites,
        },
        409
      );
    }

    const group = await loadGroup(body.groupId);
    if (!group || group.trenchId !== trench.trenchId) {
      const [openGroups, bounties] = await Promise.all([
        ensureAndListOpenGroups(trench.trenchId, dive, userKey),
        listTopBounties(trench.trenchId, username, userKey),
      ]);
      return c.json<JoinGroupResponse>(
        {
          type: 'join-group',
          ok: false,
          message: 'That squad was from a past window or expired — pick a fresh squad below!',
          activeGroup: null,
          openGroups,
          bounties,
        },
        404
      );
    }

    const alreadySeatedIdx = group.seats.findIndex((s) => s.humanUserKey === userKey);
    if (alreadySeatedIdx >= 0) {
      const seat = group.seats[alreadySeatedIdx]!;
      if (seat.completedAtMs !== null) {
        const [openGroups, bounties] = await Promise.all([
          ensureAndListOpenGroups(trench.trenchId, dive, userKey),
          listTopBounties(trench.trenchId, username, userKey),
        ]);
        return c.json<JoinGroupResponse>(
          {
            type: 'join-group',
            ok: false,
            message: 'You already finished this squad — refreshed with fresh hunts & open squads!',
            activeGroup: null,
            openGroups,
            bounties,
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
    await hydrateBotSeatsFromTrenchPool(freshest, userKey);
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

/**
 * Finalizes a Seek-4-then-Re-Hide dive once the diver has uncovered all 4 relics
 * and re-hidden at least 1 relic into the Persistent Living Relic Vault.
 */
async function finalizeSeekFirstDive(params: {
  postId: string;
  subredditName: string | undefined;
  userId: string | undefined;
  userKey: string;
  username: string;
  trench: ReturnType<typeof getTrenchSlotInfo>;
  dive: DailyDiveSpec;
  group: GroupRecord;
  seatIdx: number;
  teaseNote?: string | null;
}): Promise<{
  breakdown: ReturnType<typeof calculateGroupScore>;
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
  weeklyLeaderboard: LeaderboardEntry[];
  openGroups: OpenGroupSummary[];
  closestRivals: RankedRivalPeer[];
  huntInvites: HuntInviteSummary[];
  counterHunts: CounterHuntOpportunity[];
}> {
  const {
    postId,
    subredditName,
    userId,
    userKey,
    username,
    trench,
    dive,
    group,
    seatIdx,
    teaseNote,
  } = params;
  const mySeat = group.seats[seatIdx]!;
  const cleanTease =
    typeof teaseNote === 'string' ? teaseNote.replace(/\s+/g, ' ').trim().slice(0, 120) : '';

  const placedRelicRefs = mySeat.rehiddenRelicIds ?? [];
  if (cleanTease.length > 0 && placedRelicRefs.length > 0) {
    await Promise.all(
      placedRelicRefs.map((ref) => updateVaultRelicTease(ref.kind, ref.relicId, cleanTease))
    );
  }

  const rehiddenList = Object.values(mySeat.rehiddenPlacements ?? {});
  const totalCraft = rehiddenList.reduce(
    (sum, p, i) => sum + (i === 0 ? p.craftScore : Math.round(p.craftScore * 0.35)),
    0
  );
  const firstRehidden = rehiddenList[0] ?? mySeat.placement;
  const firstSeatIdx = firstRehidden?.seatIndex ?? seatIdx;

  const isFirstFinish = mySeat.completedAtMs === null;
  if (isFirstFinish) {
    mySeat.completedAtMs = Date.now();
  }

  const targetTotal = mySeat.seekTargets?.length || RELICS_PER_DIVE;
  const prevSeekTotal = mySeat.seekTotalScore;
  const computed = calculateGroupScore({
    mySeatIndex: firstSeatIdx,
    foundCount: Math.max(mySeat.foundTargetSeats.length, targetTotal),
    targetCount: targetTotal,
    seekTimeSec: mySeat.seekTimeSec || 45,
    sonarPingsUsed: mySeat.sonarPingsUsed,
    hideCraftScore: Math.max(totalCraft, mySeat.placementIsHuman ? mySeat.placement.craftScore : 0),
    hideDefenseScore: mySeat.hideDefenseScore,
    completedAll: true,
    modifierBonus: dive.modifier.completionBonusPts + (mySeat.counterHuntBonusTotal ?? 0),
    bountyBonus: mySeat.challengeHostUsername ? 250 : 0,
  });
  mySeat.seekTotalScore = computed.seekTotalScore;
  await saveSeatRecord(group.groupId, mySeat);

  const deltaPts = isFirstFinish
    ? Math.max(0, computed.seekTotalScore - prevSeekTotal) + Math.max(0, totalCraft)
    : 0;
  const boards = await updatePlayerScoreBoards({
    trenchId: group.trenchId,
    dateKey: dive.dateKey,
    userKey,
    username,
    groupTotalScore: computed.totalScore,
    deltaIncrementalScore: deltaPts,
    hideScore: computed.hideTotalScore,
    medal: computed.rank,
    groupsCompletedIncrement: isFirstFinish ? 1 : 0,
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

  await redis.del(`tv:uactive:${group.trenchId}:${userKey}`);
  const doneKey = `tv:ubdone:${group.trenchId}:${userKey}`;
  await Promise.all([
    redis.hSet(doneKey, { [group.groupId]: '1' }),
    redis.expire(doneKey, TRENCH_KEY_TTL_SEC),
  ]);

  const streakInfo = await updateDiverStreakAndPassport(userKey, dive.dateKey, dive.biome);

  // Collect all real Redditors whose relics this player cracked during Step 1!
  const crackedHiders: RevealedRelicHider[] = [];
  const metaMap = mySeat.seekTargetMeta ?? {};
  const targets = mySeat.seekTargets ?? [];
  for (const foundIdx of mySeat.foundTargetSeats) {
    const m = metaMap[String(foundIdx)];
    const p = targets.find((t) => t.seatIndex === foundIdx);
    if (m && m.hiderUsername && p) {
      crackedHiders.push({
        seatIndex: foundIdx,
        kind: p.kind,
        username: m.hiderUsername,
        teaseNote: m.teaseNote,
        depthMeters: Math.round(Math.max(4, -p.y)),
        zoneHint: p.zoneHint,
        ...(m.trenchId && m.trenchId !== group.trenchId ? { isFromEarlierWindow: true } : {}),
      });
    }
  }
  const crackedNames = Array.from(new Set(crackedHiders.map((h) => h.username)));

  const shareText = buildGroupShareText({
    dive,
    groupName: dive.trenchName,
    mySeatIndex: firstSeatIdx,
    teammates: crackedNames,
    seekTimeSec: mySeat.seekTimeSec || 45,
    sonarPingsUsed: mySeat.sonarPingsUsed,
    breakdown: computed,
    placementHint: firstRehidden
      ? {
          surfaceType: firstRehidden.surfaceType,
          depthMeters: Math.round(Math.max(4, -firstRehidden.y)),
          zoneHint: firstRehidden.zoneHint,
        }
      : null,
    customQuip: cleanTease || null,
  });

  let honors = await getDiverHonorsState(userKey, username, userId);
  const honorEval = evaluateExceptionalHonors({
    prevEarned: honors.earnedHonors,
    breakdown: computed,
    isNewTrenchCrown: boards.isNewTrenchCrown,
    currentStreakDays: streakInfo.currentStreakDays,
    biomesVisitedCount: streakInfo.visitedBiomes.length,
    crackedBounty: Boolean(mySeat.challengeHostUsername),
  });
  if (honorEval.newlyEarned.length > 0) {
    honors = { ...honors, earnedHonors: honorEval.earnedHonors };
    await redis.hSet(`tv:honors:${userKey}`, {
      earned: JSON.stringify(honorEval.earnedHonors),
    });
  }

  if (boards.isNewTrenchCrown) {
    void recordStartupActivity(group.trenchId, {
      username,
      kind: 'crown',
      text: `stole the #1 Reef Crown with ${computed.totalScore.toLocaleString()} pts! 👑`,
    });
  } else {
    void recordStartupActivity(group.trenchId, {
      username,
      kind: 'complete',
      text: `found both relics in ${Math.round(mySeat.seekTimeSec || 45)}s & re-hid ${rehiddenList.length} (${computed.rank}-Rank · ${computed.totalScore.toLocaleString()} pts)`,
    });
  }

  if (boards.isNewTrenchCrown && subredditName && username !== 'diver' && isRedditPostId(postId)) {
    void reddit
      .setPostFlair({
        subredditName,
        postId,
        text: `👑 Reef #1: u/${username} (${computed.totalScore.toLocaleString()} pts)`,
        backgroundColor: '#0ea5e9',
        textColor: 'light',
      })
      .catch(() => {});
  }

  const weekKeyNow = getUtcWeekKey(trench.dateKey);
  const [player, openGroups, closestPeerInfo, counterHunts] = await Promise.all([
    getDiverTrenchStats(group.trenchId, dive.dateKey, userKey, username),
    ensureAndListOpenGroups(trench.trenchId, dive, userKey),
    getClosestRankedPeersForUser(trench.trenchId, trench.dateKey, weekKeyNow, username),
    listCounterHuntOpportunities(trench.trenchId, userKey),
  ]);
  const huntInvites = await listRelevantHuntInvites({
    trenchId: trench.trenchId,
    dateKey: trench.dateKey,
    weekKey: weekKeyNow,
    username,
    userKey,
    preloadedLadder: closestPeerInfo.ladder,
  });

  return {
    breakdown: computed,
    shareText,
    isNewTrenchBest: boards.isNewTrenchBest,
    isNewTrenchCrown: boards.isNewTrenchCrown,
    crackedHiders,
    placedRelicIds: placedRelicRefs.map((r) => r.relicId),
    player,
    honors,
    newlyEarnedHonors: honorEval.newlyEarned,
    trenchLeaderboard: boards.trenchLeaderboard,
    cumulativeLeaderboard: boards.cumulativeLeaderboard,
    weeklyLeaderboard: boards.weeklyLeaderboard,
    openGroups,
    closestRivals: closestPeerInfo.rivals,
    huntInvites,
    counterHunts,
  };
}

api.post('/dive/new', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }
  try {
    const trench = getTrenchSlotInfo();
    const dive = buildDailyDive(trench.trenchId);
    const weekKey = getUtcWeekKey(trench.dateKey);
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    void recordUsernameToUserId(username, userId);

    const existingActive = await getActiveGroupForUser(trench.trenchId, userKey);
    if (existingActive) {
      await vacateOrSuspendActiveSeat(trench.trenchId, userKey, existingActive);
      await redis.del(`tv:uactive:${trench.trenchId}:${userKey}`);
    }

    let forceQuiet = false;
    let diveMode: DiveMode = 'past';
    try {
      const reqBody = await c.req.json<StartNewDiveRequest>();
      forceQuiet = Boolean(reqBody?.forceQuiet);
      if (reqBody?.diveMode === 'new' || reqBody?.diveMode === 'past') {
        diveMode = reqBody.diveMode;
      }
    } catch {
      // Optional JSON body
    }

    const safety = await getUserSafetySettings(userKey);
    const effectiveSafety: SafetySettings = forceQuiet
      ? { ...safety, quietMode: true }
      : safety;

    // Smart Auto-Matchmaker: decides automatically whether to weave in an unfound rival re-hide/banter
    // OR match with fresh new players so divers never feel burdened repeating games with the same rival!
    let autoPriorityByKind: Partial<Record<ArtifactKind, PersistentRelicRecord>> | undefined;
    let autoChallengeHost: string | null = null;
    let autoChallengeNote: string | null = null;
    let autoNudgeBanterId: string | null = null;
    let autoNudgeRelicKind: ArtifactKind | null = null;

    if (!effectiveSafety.quietMode) {
      const [activeThreads, foundDoneMap, recentDives] = await Promise.all([
        listBanterThreadsForUser({
          postId,
          userKey,
          username,
          safety: effectiveSafety,
          syncRedditReplies: false,
        }),
        redis.hGetAll(`tv:urelicsdone:${userKey}`),
        loadRecentMatchHistory(userKey),
      ]);

      const eligibleByBanterId = new Map<
        string,
        { fullRec: StoredBanterRecord; relicId: string; hasActiveBanter: boolean }
      >();
      const smartCandidates: SmartNudgeCandidate[] = [];

      for (const th of activeThreads) {
        if (!th.canHuntNewSpot) continue;
        const fullRec = await loadBanterRecord(th.banterId);
        if (!fullRec || !fullRec.newHidePlacement) continue;
        const relicId = fullRec.newHideRelicId ?? `banter-rehide-${fullRec.banterId}`;
        if (foundDoneMap[relicId] === '1') continue;
        const hasActiveBanter = Boolean(
          (fullRec.finderTaunt && fullRec.finderTaunt.trim().length > 0) ||
            (fullRec.replies && fullRec.replies.length > 0)
        );
        eligibleByBanterId.set(fullRec.banterId, { fullRec, relicId, hasActiveBanter });
        smartCandidates.push({
          banterId: fullRec.banterId,
          rivalUsername: fullRec.finderUsername,
          volleyCount: fullRec.volleyCount ?? 1,
          hasActiveBanter,
          updatedAtMs: fullRec.updatedAtMs,
        });
      }

      const decision = decideSmartMatchmakingNudge({
        candidates: smartCandidates,
        recentDives,
        roll01: Math.random(),
      });

      if (decision.selectedBanterId) {
        const picked = eligibleByBanterId.get(decision.selectedBanterId);
        if (picked && picked.fullRec.newHidePlacement) {
          const { fullRec, relicId } = picked;
          const art = ARTIFACT_CATALOG[fullRec.relicKind];
          const latestReplyText =
            fullRec.replies && fullRec.replies.length > 0
              ? fullRec.replies[fullRec.replies.length - 1]!.text
              : '';
          const notePreview =
            fullRec.finderTaunt ||
            latestReplyText ||
            `Moved your ${art.emoji} — check the bottle note & find their new hide!`;
          autoPriorityByKind = {
            [fullRec.relicKind]: {
              relicId,
              kind: fullRec.relicKind,
              seatIndex: fullRec.seatIndex,
              hiderUserKey: fullRec.finderUserKey,
              hiderUsername: fullRec.finderUsername,
              teaseNote: notePreview,
              placement: fullRec.newHidePlacement,
              trenchId: fullRec.trenchId,
              sourceGroupId: fullRec.groupId,
              placedAtMs: fullRec.updatedAtMs,
              findsCount: 0,
              volleyCount: fullRec.volleyCount ?? 1,
              ...(fullRec.commentId ? { rootCommentId: fullRec.commentId } : {}),
            },
          };
          autoChallengeHost = fullRec.finderUsername;
          autoChallengeNote = notePreview;
          autoNudgeBanterId = fullRec.banterId;
          autoNudgeRelicKind = fullRec.relicKind;
        }
      }
    }

    const started = await startFreshSeekFirstDive({
      trenchId: trench.trenchId,
      dive,
      userKey,
      username,
      safety: effectiveSafety,
      forceQuiet,
      diveMode,
      ...(autoPriorityByKind ? { priorityByKind: autoPriorityByKind } : {}),
      ...(autoChallengeHost ? { challengeHostUsername: autoChallengeHost } : {}),
      ...(autoChallengeNote ? { challengeNote: autoChallengeNote } : {}),
      ...(autoNudgeBanterId ? { nudgeBanterId: autoNudgeBanterId } : {}),
      ...(autoNudgeRelicKind ? { nudgeRelicKind: autoNudgeRelicKind } : {}),
    });

    const [closestPeerInfo, rawCounterHunts, revealBottles] = await Promise.all([
      getClosestRankedPeersForUser(trench.trenchId, trench.dateKey, weekKey, username),
      listCounterHuntOpportunities(trench.trenchId, userKey),
      loadRevealBottlesForTrench(trench.trenchId, effectiveSafety),
    ]);
    const rawHuntInvites = await listRelevantHuntInvites({
      trenchId: trench.trenchId,
      dateKey: trench.dateKey,
      weekKey,
      username,
      userKey,
      preloadedLadder: closestPeerInfo.ladder,
    });
    const blockedLower = new Set(safety.blockedUsers.map((u) => u.toLowerCase()));
    const huntInvites = effectiveSafety.quietMode
      ? []
      : rawHuntInvites.filter((inv) => !blockedLower.has(inv.inviterUsername.toLowerCase()));
    const counterHunts = effectiveSafety.quietMode
      ? []
      : rawCounterHunts
          .map((ch) => ({
            ...ch,
            newHiders: ch.newHiders.filter((nh) => !blockedLower.has(nh.username.toLowerCase())),
          }))
          .filter((ch) => ch.newHiders.length > 0);

    return c.json<StartNewDiveResponse>({
      type: 'start-new-dive',
      ok: true,
      diveMode,
      activeGroup: buildActiveGroupSession(started.group, started.seatIndex, {
        safety: effectiveSafety,
        extraBottles: revealBottles,
      }),
      closestRivals: closestPeerInfo.rivals,
      huntInvites,
      counterHunts,
    });
  } catch (error) {
    console.error('API /dive/new error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Failed to start dive',
      },
      500
    );
  }
});

api.post('/group/finish', async (c) => {
  const { postId, subredditName, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }
  try {
    const body = await c.req.json<FinishDiveRequest>();
    const trench = getTrenchSlotInfo();
    const dive = buildDailyDive(trench.trenchId);
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;

    const group = await loadGroup(body.groupId);
    if (!group) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Dive session not found' }, 404);
    }
    const seatIdx = group.seats.findIndex((s) => s.humanUserKey === userKey);
    if (seatIdx < 0) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Not in this dive session' }, 403);
    }
    const mySeat = group.seats[seatIdx]!;
    const hiddenCount = Object.keys(mySeat.rehiddenPlacements ?? {}).length;
    if (hiddenCount === 0 && !mySeat.placementIsHuman) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'Hide at least 1 relic before finishing!' },
        400
      );
    }

    const screenedFinishTease = sanitizeAndScreenUserText(body.teaseNote ?? '', 120);
    if (!screenedFinishTease.ok) {
      return c.json<ErrorResponse>(
        { status: 'error', message: screenedFinishTease.reason ?? 'Keep banter playful!' },
        400
      );
    }

    const res = await finalizeSeekFirstDive({
      postId,
      subredditName,
      userId,
      userKey,
      username,
      trench,
      dive,
      group,
      seatIdx,
      teaseNote: screenedFinishTease.text || null,
    });

    const safety = await getUserSafetySettings(userKey);
    const banterThreads = await listBanterThreadsForUser({
      postId,
      userKey,
      username,
      safety,
      syncRedditReplies: false,
    });

    return c.json<FinishDiveResponse>({
      type: 'finish-dive',
      ok: true,
      breakdown: res.breakdown,
      shareText: res.shareText,
      isNewTrenchBest: res.isNewTrenchBest,
      isNewTrenchCrown: res.isNewTrenchCrown,
      crackedHiders: res.crackedHiders,
      placedRelicIds: res.placedRelicIds,
      player: res.player,
      honors: res.honors,
      newlyEarnedHonors: res.newlyEarnedHonors,
      trenchLeaderboard: res.trenchLeaderboard,
      cumulativeLeaderboard: res.cumulativeLeaderboard,
      weeklyLeaderboard: res.weeklyLeaderboard,
      closestRivals: res.closestRivals,
      huntInvites: res.huntInvites,
      counterHunts: res.counterHunts,
      banterThreads,
    });
  } catch (error) {
    console.error('API /group/finish error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Failed to finish dive',
      },
      500
    );
  }
});

api.post('/relic/tease', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }
  try {
    const body = await c.req.json<UpdateTeaseRequest>();
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    const screenedTease = sanitizeAndScreenUserText(body.teaseNote ?? '', 120);
    if (!screenedTease.ok) {
      return c.json<UpdateTeaseResponse>(
        {
          type: 'update-tease',
          ok: false,
          message: screenedTease.reason ?? 'Keep banter playful!',
        },
        400
      );
    }
    const cleanTease = screenedTease.text;
    const group = await loadGroup(body.groupId);
    if (!group) {
      return c.json<UpdateTeaseResponse>({
        type: 'update-tease',
        ok: false,
        message: 'Could not find that dive session.',
      });
    }
    const mySeat = group.seats.find((s) => s.humanUserKey === userKey);
    const refs = mySeat?.rehiddenRelicIds ?? [];
    if (refs.length === 0) {
      return c.json<UpdateTeaseResponse>({
        type: 'update-tease',
        ok: false,
        message: 'Hide a relic first to attach a tease message!',
      });
    }
    await Promise.all(refs.map((r) => updateVaultRelicTease(r.kind, r.relicId, cleanTease)));
    // Also update any Found-Spot Reveal Bottle + banter thread created in this dive!
    const banterIds = Object.values(mySeat?.foundBanterIdsBySeat ?? {});
    for (const bid of banterIds) {
      const rec = await loadBanterRecord(bid);
      if (rec && rec.finderUserKey === userKey) {
        rec.finderTaunt = cleanTease;
        rec.updatedAtMs = Date.now();
        await saveBanterRecord(rec);
        const art = ARTIFACT_CATALOG[rec.relicKind];
        await saveRevealBottleAtFoundSpot(rec.trenchId, rec.groupId, {
          id: `reveal-${rec.banterId}`,
          seatIndex: rec.seatIndex,
          author: rec.finderUsername,
          x: rec.foundAt.x,
          y: rec.foundAt.y,
          z: rec.foundAt.z,
          text: cleanTease
            ? `Moved u/${rec.originalHider}'s ${art.emoji}! "${cleanTease}"`
            : `Found & moved u/${rec.originalHider}'s ${art.emoji} somewhere new!`,
          createdAtMs: rec.updatedAtMs,
          kind: 'reveal_marker',
          relicKind: rec.relicKind,
          originalHider: rec.originalHider,
          banterId: rec.banterId,
        });
      }
    }
    return c.json<UpdateTeaseResponse>({
      type: 'update-tease',
      ok: true,
      message: '😈 Playful taunt saved onto your hidden relic & found-spot bottle!',
    });
  } catch (error) {
    console.error('API /relic/tease error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to save tease message' },
      500
    );
  }
});

api.post('/group/hide', async (c) => {
  const { postId, subredditName, userId } = context;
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
      return c.json<ErrorResponse>({ status: 'error', message: 'Dive session not found' }, 404);
    }

    const seatIdx = group.seats.findIndex((s) => s.humanUserKey === userKey);
    if (seatIdx < 0) {
      return c.json<ErrorResponse>({ status: 'error', message: 'You are not in this dive' }, 403);
    }

    const mySeat = group.seats[seatIdx]!;
    const isSeekFirst = mySeat.phaseMode === 'seek_first';
    const seekTargetTotal = mySeat.seekTargets?.length || RELICS_PER_DIVE;
    const hideSeatIdx =
      isSeekFirst && typeof body.seatIndex === 'number'
        ? Math.max(0, Math.min(seekTargetTotal - 1, Math.round(body.seatIndex)))
        : Math.min(seatIdx, seekTargetTotal - 1);
    const hideKind = getArtifactForSeat(hideSeatIdx).id;

    const p = body.placement;
    const otherPlacements = isSeekFirst
      ? Object.entries(mySeat.rehiddenPlacements ?? {})
          .filter(([k]) => Number.parseInt(k, 10) !== hideSeatIdx)
          .map(([, val]) => val)
      : group.seats.filter((s) => s.seatIndex !== seatIdx).map((s) => s.placement);

    const rawCarrierIdx =
      typeof p.carrierIndex === 'number' &&
      Number.isInteger(p.carrierIndex) &&
      p.carrierIndex >= 0 &&
      p.carrierIndex < CREATURE_CARRIER_COUNT
        ? p.carrierIndex
        : undefined;
    const carrierKind: CarrierCreatureKind | undefined =
      rawCarrierIdx !== undefined ? (rawCarrierIdx < 6 ? 'manta' : 'dolphin') : undefined;
    const carrierLocalOffset: [number, number, number] | undefined =
      rawCarrierIdx !== undefined &&
      Array.isArray(p.carrierLocalOffset) &&
      p.carrierLocalOffset.length === 3 &&
      p.carrierLocalOffset.every((n) => typeof n === 'number' && Number.isFinite(n))
        ? [
            Math.max(-2.5, Math.min(2.5, Number(p.carrierLocalOffset[0].toFixed(2)))),
            Math.max(-1.5, Math.min(2.5, Number(p.carrierLocalOffset[1].toFixed(2)))),
            Math.max(-2.5, Math.min(2.5, Number(p.carrierLocalOffset[2].toFixed(2)))),
          ]
        : rawCarrierIdx !== undefined
          ? rawCarrierIdx < 6
            ? [0.24, -0.16, -0.22]
            : [0.16, -0.18, -0.06]
          : undefined;

    const check = validateArtifactPlacement(
      {
        x: p.x,
        y: p.y,
        z: p.z,
        ...(rawCarrierIdx !== undefined ? { carrierIndex: rawCarrierIdx } : {}),
      },
      dive,
      otherPlacements,
      hideSeatIdx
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
    const cleanedCamoProps =
      rawCarrierIdx === undefined ? sanitizeCamoProps(p.camoProps, { x: p.x, y: p.y, z: p.z }) : [];

    const sanitizedPlacement: ArtifactPlacement = {
      seatIndex: hideSeatIdx,
      kind: hideKind,
      x: Number(p.x.toFixed(2)),
      y: Number(p.y.toFixed(2)),
      z: Number(p.z.toFixed(2)),
      nx: Number((nx / nLen).toFixed(3)),
      ny: Number((ny / nLen).toFixed(3)),
      nz: Number((nz / nLen).toFixed(3)),
      yaw: Number((Number.isFinite(p.yaw) ? p.yaw : 0).toFixed(2)),
      surfaceType,
      craftScore: 0,
      zoneHint:
        carrierKind === 'manta'
          ? 'Gliding Manta Ray 🦈'
          : carrierKind === 'dolphin'
            ? 'Porpoising Dolphin 🐬'
            : classifyZoneHint(p.x, p.z, dive),
      ...(rawCarrierIdx !== undefined ? { carrierIndex: rawCarrierIdx } : {}),
      ...(carrierKind ? { carrierKind } : {}),
      ...(carrierLocalOffset ? { carrierLocalOffset } : {}),
      ...(cleanedCamoProps.length > 0 ? { camoProps: cleanedCamoProps } : {}),
    };
    sanitizedPlacement.craftScore = computeHideCraftScore(sanitizedPlacement, dive);

    const now = Date.now();
    const screenedHideTease = sanitizeAndScreenUserText(body.teaseNote ?? '', 120);
    if (!screenedHideTease.ok) {
      return c.json<ErrorResponse>(
        { status: 'error', message: screenedHideTease.reason ?? 'Keep banter playful!' },
        400
      );
    }
    const cleanTease =
      screenedHideTease.text ||
      mySeat.foundBottleNotesBySeat?.[String(hideSeatIdx)] ||
      '';

    const prevHideCraft = mySeat.placementIsHuman ? mySeat.placement.craftScore : 0;
    mySeat.placement = sanitizedPlacement;
    mySeat.placementIsHuman = true;
    mySeat.poolSourceUsername = null;
    mySeat.hideSubmittedAtMs = now;
    if (!mySeat.seekStartedAtMs) {
      mySeat.seekStartedAtMs = now;
    }

    const crackedMetaForVolley = mySeat.seekTargetMeta?.[String(hideSeatIdx)];
    const nextVolley = crackedMetaForVolley?.hiderUsername
      ? (crackedMetaForVolley.volleyCount ?? 1) + 1
      : 1;
    const inheritedRootCommentId = crackedMetaForVolley?.rootCommentId ?? null;

    // Always store in the Persistent Living Relic Vault (NO TTL — persists across windows & days until found!)
    const relicId = `${group.trenchId}:${group.groupId}:${hideSeatIdx}:${now}`;
    const vaultRecord: PersistentRelicRecord = {
      relicId,
      kind: hideKind,
      seatIndex: hideSeatIdx,
      hiderUserKey: userKey,
      hiderUsername: username,
      teaseNote: cleanTease,
      placement: sanitizedPlacement,
      trenchId: group.trenchId,
      sourceGroupId: group.groupId,
      placedAtMs: now,
      findsCount: 0,
      volleyCount: nextVolley,
      ...(inheritedRootCommentId ? { rootCommentId: inheritedRootCommentId } : {}),
    };
    await saveRelicToPersistentVault(vaultRecord);

    if (isSeekFirst) {
      if (!mySeat.rehiddenPlacements) mySeat.rehiddenPlacements = {};
      if (!mySeat.rehiddenRelicIds) mySeat.rehiddenRelicIds = [];
      mySeat.rehiddenPlacements[String(hideSeatIdx)] = sanitizedPlacement;
      mySeat.rehiddenRelicIds = [
        ...mySeat.rehiddenRelicIds.filter((r) => r.kind !== hideKind),
        { kind: hideKind, relicId },
      ];
    }

    await saveSeatRecord(group.groupId, mySeat);
    void recordHideToTrenchPool(group.trenchId, userKey, username, sanitizedPlacement).catch(() => {});
    void upsertBountySpot(group.trenchId, group, mySeat).catch(() => {});
    void registerCounterHuntsForEarlierMates({
      postId,
      group,
      newHiderSeatIdx: seatIdx,
      newHiderKey: userKey,
      newHiderUsername: username,
    }).catch(() => {});

    // Raise the Nudge / Challenge + threaded Reddit post comment ONLY NOW that the player actually re-hid this relic!
    const artMeta = ARTIFACT_CATALOG[hideKind];
    const redditCommentPosted = false;
    if (isSeekFirst) {
      const linkedBanterId = mySeat.foundBanterIdsBySeat?.[String(hideSeatIdx)];
      const crackedMeta = mySeat.seekTargetMeta?.[String(hideSeatIdx)];

      if (linkedBanterId) {
        const rec = await loadBanterRecord(linkedBanterId);
        if (rec) {
          rec.newHideSpot = {
            depthMeters: Math.round(Math.max(4, -sanitizedPlacement.y)),
            zoneHint: sanitizedPlacement.zoneHint,
            craftScore: sanitizedPlacement.craftScore,
            groupId: group.groupId,
          };
          rec.newHidePlacement = sanitizedPlacement;
          rec.newHideRelicId = relicId;
          rec.challengeRaised = true;
          rec.volleyCount = nextVolley;
          if (cleanTease) rec.finderTaunt = cleanTease;
          rec.updatedAtMs = now;

          // Keep re-hiding silent in the Reddit comments (no auto comment/notification spam);
          // Reddit tags & notifications fire ONLY when a player explicitly sends Banter or Ragebait!
          await saveBanterRecord(rec);

          // Found-Spot Reveal Bottle stays at rec.foundAt while the relic itself lives at sanitizedPlacement!
          const updatedBottle: BottleMessage = {
            id: `reveal-${rec.banterId}`,
            seatIndex: rec.seatIndex,
            author: username,
            x: rec.foundAt.x,
            y: rec.foundAt.y,
            z: rec.foundAt.z,
            text: rec.finderTaunt
              ? `Moved u/${rec.originalHider}'s ${artMeta.emoji}! "${rec.finderTaunt}"`
              : `Found u/${rec.originalHider}'s ${artMeta.emoji} here & re-hid it somewhere sneakier!`,
            createdAtMs: now,
            kind: 'reveal_marker',
            relicKind: hideKind,
            originalHider: rec.originalHider,
            ...(rec.originalTease ? { originalTease: rec.originalTease } : {}),
            banterId: rec.banterId,
            needsMessage: !rec.finderTaunt,
            challengeRaised: true,
            volleyCount: nextVolley,
          };
          await saveRevealBottleAtFoundSpot(rec.trenchId, group.groupId, updatedBottle);
          group.bottles = [...group.bottles.filter((b) => b.id !== updatedBottle.id), updatedBottle];
        }
      }

      if (
        crackedMeta &&
        crackedMeta.hiderUserKey &&
        crackedMeta.hiderUserKey !== userKey
      ) {
        const chKey = `tv:uchunts:${group.trenchId}:${crackedMeta.hiderUserKey}`;
        void Promise.all([
          redis.hSet(chKey, { [group.groupId]: String(now) }),
          redis.expire(chKey, TRENCH_KEY_TTL_SEC),
        ]).catch(() => {});
      }
    }

    void recordStartupActivity(group.trenchId, {
      username,
      kind: 'hide',
      text: `hid ${artMeta.emoji} ${artMeta.shortName} ${Math.round(Math.max(4, -sanitizedPlacement.y))}m deep (${sanitizedPlacement.craftScore} craft) — dares you to find it`,
    });

    if (isSeekFirst) {
      const hiddenCount = Object.keys(mySeat.rehiddenPlacements ?? {}).length;
      const foundAllRelics = mySeat.foundTargetSeats.length >= seekTargetTotal;
      const safety = await getUserSafetySettings(userKey);
      if (foundAllRelics && hiddenCount >= seekTargetTotal) {
        const fin = await finalizeSeekFirstDive({
          postId,
          subredditName,
          userId,
          userKey,
          username,
          trench,
          dive,
          group,
          seatIdx,
          teaseNote: cleanTease || null,
        });
        const banterThreads = await listBanterThreadsForUser({
          postId,
          userKey,
          username,
          safety,
          syncRedditReplies: false,
        });
        return c.json<SubmitHideResponse>({
          type: 'submit-hide',
          ok: true,
          canFinishNow: true,
          completedMatch: true,
          placedRelicId: relicId,
          redditCommentPosted,
          activeGroup: buildActiveGroupSession(group, seatIdx, { safety }),
          breakdown: fin.breakdown,
          shareText: fin.shareText,
          isNewTrenchBest: fin.isNewTrenchBest,
          isNewTrenchCrown: fin.isNewTrenchCrown,
          honors: fin.honors,
          newlyEarnedHonors: fin.newlyEarnedHonors,
          crackedHiders: fin.crackedHiders,
          player: fin.player,
          trenchLeaderboard: fin.trenchLeaderboard,
          cumulativeLeaderboard: fin.cumulativeLeaderboard,
          weeklyLeaderboard: fin.weeklyLeaderboard,
          openGroups: fin.openGroups,
          closestRivals: fin.closestRivals,
          huntInvites: fin.huntInvites,
          counterHunts: fin.counterHunts,
          banterThreads,
        });
      }

      const [player, tLb, cLb, wLb, revealBottles, banterThreads] = await Promise.all([
        getDiverTrenchStats(group.trenchId, dive.dateKey, userKey, username),
        readLeaderboard(`tv:trench_lb:${group.trenchId}`, `tv:trench_meta:${group.trenchId}`),
        readLeaderboard(`tv:cumul_lb:${dive.dateKey}`, `tv:cumul_meta:${dive.dateKey}`),
        readLeaderboard(
          `tv:week_lb:${getUtcWeekKey(dive.dateKey)}`,
          `tv:week_meta:${getUtcWeekKey(dive.dateKey)}`
        ),
        loadRevealBottlesForTrench(group.trenchId, safety),
        listBanterThreadsForUser({
          postId,
          userKey,
          username,
          safety,
          syncRedditReplies: false,
        }),
      ]);
      return c.json<SubmitHideResponse>({
        type: 'submit-hide',
        ok: true,
        canFinishNow: foundAllRelics && hiddenCount >= 1,
        completedMatch: false,
        placedRelicId: relicId,
        redditCommentPosted,
        activeGroup: buildActiveGroupSession(group, seatIdx, {
          safety,
          extraBottles: revealBottles,
        }),
        player,
        trenchLeaderboard: tLb,
        cumulativeLeaderboard: cLb,
        weeklyLeaderboard: wLb,
        banterThreads,
      });
    }

    await hydrateBotSeatsFromTrenchPool(group, userKey);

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
      placedRelicId: relicId,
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

    const pendingCounterSeats =
      mySeat.completedAtMs !== null
        ? findPendingCounterHuntSeats({
            mySeatIndex: seatIdx,
            myCompletedAtMs: mySeat.completedAtMs,
            myHuntedHideVersionBySeat: mySeat.huntedHideVersionBySeat,
            seats: group.seats,
          })
        : [];

    const player = await getDiverTrenchStats(trench.trenchId, trench.dateKey, userKey, username);
    return c.json<SyncSeekResponse>({
      type: 'sync-seek',
      activeGroup: buildActiveGroupSession(group, seatIdx, {
        ...(pendingCounterSeats.length > 0
          ? { isCounterHunt: true, counterHuntSeats: pendingCounterSeats }
          : {}),
      }),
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
  senderUsername?: string | null;
  kindTag: string;
  title: string;
  body: string;
  directPostLink?: boolean;
  explicitLinkId?: `t1_${string}` | `t3_${string}` | null;
}): Promise<void> {
  const {
    postId,
    groupId,
    targetUserKey,
    senderUsername,
    kindTag,
    title,
    body,
    directPostLink,
    explicitLinkId,
  } = params;
  if (!targetUserKey || !isRedditAccountId(targetUserKey)) return;
  try {
    // Respect recipient's Quiet Reef Mode & Block List unconditionally!
    if (await isUserQuietOrBlocked(targetUserKey, senderUsername)) return;
    const opted = await notifications.isOptedIn(targetUserKey);
    if (!opted) return;
    const cdKey = `tv:notifcd:${groupId}:${kindTag}:${targetUserKey}`;
    const lock = await redis.set(cdKey, '1', {
      nx: true,
      expiration: new Date(Date.now() + 20 * 60 * 1000),
    });
    if (lock !== 'OK') return;

    const anchor =
      explicitLinkId || directPostLink
        ? null
        : parseGroupThreadAnchor(await redis.get(`tv:grpcmt:${postId}:${groupId}`));
    await notifications.enqueue({
      title,
      body,
      recipients: [
        {
          userId: targetUserKey,
          link: explicitLinkId ?? anchor?.commentId ?? postId,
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

    const mySeat = group.seats[mySeatIdx]!;
    const seekTargetTotal = mySeat.seekTargets?.length || RELICS_PER_DIVE;
    const isSeekFirst =
      mySeat.phaseMode === 'seek_first' &&
      Array.isArray(mySeat.seekTargets) &&
      mySeat.seekTargets.length > 0 &&
      mySeat.completedAtMs === null;

    const targetIdx = Math.round(body.targetSeatIndex);
    const maxTargetSeat = isSeekFirst ? seekTargetTotal : GROUP_MAX_PLAYERS;
    if (
      targetIdx < 0 ||
      targetIdx >= maxTargetSeat ||
      (!isSeekFirst && targetIdx === mySeatIdx)
    ) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Invalid target artifact' }, 400);
    }

    if (isSeekFirst) {
      const rawElapsed = Math.max(1, Math.min(3600, Number(body.seekElapsedSec) || 0));
      const serverMinElapsed = mySeat.seekStartedAtMs
        ? Math.max(1, (Date.now() - mySeat.seekStartedAtMs) / 1000 - 4)
        : 1;
      const elapsedSec = Number(Math.max(rawElapsed, serverMinElapsed).toFixed(1));
      const pings = Math.max(
        mySeat.sonarPingsUsed,
        Math.min(99, Math.round(body.sonarPingsUsed) || 0)
      );
      mySeat.sonarPingsUsed = pings;
      mySeat.seekTimeSec = Math.max(mySeat.seekTimeSec, elapsedSec);

      const wasAlreadyFound = mySeat.foundTargetSeats.includes(targetIdx);
      if (!wasAlreadyFound) {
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

      const targetPlacement = mySeat.seekTargets!.find((p) => p.seatIndex === targetIdx);
      const targetMeta = mySeat.seekTargetMeta?.[String(targetIdx)];
      const safety = await getUserSafetySettings(userKey);
      let revealedHider: RevealedRelicHider | null = null;
      let revealedBanterId: string | null = null;
      let foundBottle: BottleMessage | null = null;

      // Always drop a '?' Found-Spot Bottle right where the relic was collected (unless in Quiet Reef mode!)
      if (targetPlacement && !safety.quietMode) {
        const blockedLower = new Set(safety.blockedUsers.map((u) => u.toLowerCase()));
        const hasVisibleHumanHider = Boolean(
          targetMeta?.hiderUsername &&
            !blockedLower.has(targetMeta.hiderUsername.toLowerCase())
        );
        const nowMs = Date.now();
        const artDef = ARTIFACT_CATALOG[targetPlacement.kind];
        const dropPos =
          body.foundAtPos &&
          typeof body.foundAtPos.x === 'number' &&
          typeof body.foundAtPos.y === 'number' &&
          typeof body.foundAtPos.z === 'number' &&
          [body.foundAtPos.x, body.foundAtPos.y, body.foundAtPos.z].every(Number.isFinite) &&
          Math.abs(body.foundAtPos.x) <= WORLD_HALF_X &&
          Math.abs(body.foundAtPos.z) <= WORLD_HALF_Z
            ? {
                x: Number(body.foundAtPos.x.toFixed(2)),
                y: Math.min(SURFACE_Y - 1.8, Number(body.foundAtPos.y.toFixed(2)) + 0.55),
                z: Number(body.foundAtPos.z.toFixed(2)),
              }
            : {
                x: targetPlacement.x,
                y: Math.min(SURFACE_Y - 1.8, targetPlacement.y + 0.85),
                z: targetPlacement.z,
              };

        if (hasVisibleHumanHider && targetMeta?.hiderUsername) {
          revealedHider = {
            seatIndex: targetIdx,
            kind: targetPlacement.kind,
            username: targetMeta.hiderUsername,
            teaseNote: targetMeta.teaseNote,
            depthMeters: Math.round(Math.max(4, -dropPos.y)),
            zoneHint: targetPlacement.zoneHint,
            ...(targetMeta.trenchId && targetMeta.trenchId !== group.trenchId
              ? { isFromEarlierWindow: true }
              : {}),
          };

          if (!wasAlreadyFound) {
            const banterId = `bnt-${group.groupId}-${targetIdx}-${nowMs}`;
            revealedBanterId = banterId;
            if (!mySeat.foundBanterIdsBySeat) mySeat.foundBanterIdsBySeat = {};
            mySeat.foundBanterIdsBySeat[String(targetIdx)] = banterId;

            // Inherit the group/volley's existing Reddit root comment so every reply & re-hide stays in ONE thread!
            let inheritedCommentId: string | null = isRedditCommentId(targetMeta.rootCommentId)
              ? targetMeta.rootCommentId
              : null;
            if (!inheritedCommentId && isRedditPostId(postId) && targetMeta.sourceGroupId) {
              const srcAnchor = parseGroupThreadAnchor(
                await redis.get(`tv:grpcmt:${postId}:${targetMeta.sourceGroupId}`)
              );
              if (srcAnchor) inheritedCommentId = srcAnchor.commentId;
            }

            foundBottle = {
              id: `reveal-${banterId}`,
              seatIndex: targetIdx,
              author: username,
              x: dropPos.x,
              y: dropPos.y,
              z: dropPos.z,
              text: targetMeta.teaseNote
                ? `Found u/${targetMeta.hiderUsername}'s ${artDef.emoji} here! (Their note: "${targetMeta.teaseNote}") — Tap ? to reply!`
                : `Found u/${targetMeta.hiderUsername}'s ${artDef.emoji} here! Tap ? to leave a bottle note!`,
              createdAtMs: nowMs,
              kind: 'reveal_marker',
              relicKind: targetPlacement.kind,
              originalHider: targetMeta.hiderUsername,
              ...(targetMeta.teaseNote ? { originalTease: targetMeta.teaseNote } : {}),
              banterId,
              needsMessage: true,
              challengeRaised: false,
              volleyCount: targetMeta.volleyCount ?? 1,
            };

            const banterRec: StoredBanterRecord = {
              banterId,
              relicKind: targetPlacement.kind,
              seatIndex: targetIdx,
              originalHider: targetMeta.hiderUsername,
              originalHiderUserKey: targetMeta.hiderUserKey,
              finderUsername: username,
              finderUserKey: userKey,
              foundAt: {
                x: dropPos.x,
                y: dropPos.y,
                z: dropPos.z,
                depthMeters: Math.round(Math.max(4, -dropPos.y)),
                zoneHint: targetPlacement.zoneHint,
              },
              newHideSpot: null,
              newHidePlacement: null,
              newHideRelicId: null,
              originalTease: targetMeta.teaseNote,
              finderTaunt: '',
              commentId: inheritedCommentId,
              groupId: group.groupId,
              trenchId: group.trenchId,
              createdAtMs: nowMs,
              updatedAtMs: nowMs,
              replies: [],
              challengeRaised: false, // Challenge ONLY raises once the player actually re-hides this relic!
              volleyCount: targetMeta.volleyCount ?? 1,
            };
            await Promise.all([
              saveBanterRecord(banterRec),
              saveRevealBottleAtFoundSpot(group.trenchId, group.groupId, foundBottle),
            ]);
            group.bottles = [...group.bottles.filter((b) => b.id !== foundBottle!.id), foundBottle];
          } else {
            revealedBanterId = mySeat.foundBanterIdsBySeat?.[String(targetIdx)] ?? null;
          }
        } else if (!wasAlreadyFound) {
          // Even for a default hide, drop a '?' bottle at the found spot (zero bot/human leak!)
          foundBottle = {
            id: `spot-${group.groupId}-${targetIdx}`,
            seatIndex: targetIdx,
            author: username,
            x: dropPos.x,
            y: dropPos.y,
            z: dropPos.z,
            text: `Found ${artDef.emoji} ${artDef.shortName} right here! Tap ? to leave a playful bottle note.`,
            createdAtMs: nowMs,
            kind: 'reveal_marker',
            relicKind: targetPlacement.kind,
            needsMessage: true,
            challengeRaised: false,
          };
          await saveRevealBottleAtFoundSpot(group.trenchId, group.groupId, foundBottle);
          group.bottles = [...group.bottles.filter((b) => b.id !== foundBottle!.id), foundBottle];
        }

        if (!wasAlreadyFound && targetMeta?.hiderUsername) {
          let firstFindInfo: {
            wasFirstFind: boolean;
            placedAtMs: number | null;
            findsCount: number;
          } | null = null;
          if (targetMeta.relicId) {
            firstFindInfo = await markVaultRelicFound(targetPlacement.kind, targetMeta.relicId);
            void redis
              .hSet(`tv:urelicsdone:${userKey}`, { [targetMeta.relicId]: '1' })
              .catch(() => {});
          }
          // Credit original hider's Defense points on leaderboard
          let defenseAward = 0;
          if (
            targetMeta.hiderUserKey &&
            targetMeta.hiderUserKey !== userKey &&
            !mySeat.awardedDefenseToSeats.includes(targetIdx)
          ) {
            mySeat.awardedDefenseToSeats.push(targetIdx);
            defenseAward = computeSingleSeekDefenseAward(elapsedSec, pings);
            void updatePlayerScoreBoards({
              trenchId: group.trenchId,
              dateKey: dive.dateKey,
              userKey: targetMeta.hiderUserKey,
              username: targetMeta.hiderUsername,
              groupTotalScore: defenseAward,
              deltaIncrementalScore: defenseAward,
              hideScore: defenseAward,
              medal: 'C',
              groupsCompletedIncrement: 0,
            }).catch(() => {});
          }
          // "Someone finally cracked your unbeaten relic" — STRICTLY 1st find only & capped at 1/day per hider!
          if (
            firstFindInfo?.wasFirstFind &&
            isRedditPostId(postId) &&
            targetMeta.hiderUserKey &&
            targetMeta.hiderUserKey !== userKey
          ) {
            const hiderKey = targetMeta.hiderUserKey;
            const dailyFirstCrackKey = `tv:notif_first_crack:${trench.dateKey}:${hiderKey}`;
            const survivedText = formatUnbeatenDuration(
              firstFindInfo.placedAtMs ?? targetMeta.placedAtMs,
              nowMs
            );
            const defPart = defenseAward > 0 ? ` (+${defenseAward} defense pts)` : '';
            void (async () => {
              const lock = await redis.set(dailyFirstCrackKey, '1', {
                nx: true,
                expiration: new Date(Date.now() + 36 * 60 * 60 * 1000),
              });
              if (lock !== 'OK') return;
              await maybeNotifyHider({
                postId,
                groupId: group.groupId,
                targetUserKey: hiderKey,
                senderUsername: username,
                kindTag: `first_crack_${targetMeta.relicId ?? targetIdx}`,
                title: `💥 u/${username} finally cracked your unbeaten ${artDef.emoji}!`,
                body: `u/${username} found your hidden ${artDef.emoji} ${artDef.shortName}${survivedText}${defPart} — dive back in to see where they stash it next!`,
                directPostLink: true,
              });
            })().catch(() => {});
          }
        }
      }

      const readyToRehide = mySeat.foundTargetSeats.length >= seekTargetTotal;
      await saveSeatRecord(group.groupId, mySeat);

      const weekKeyNow = getUtcWeekKey(trench.dateKey);
      const [
        player,
        honors,
        tLb,
        cLb,
        wLb,
        openGroups,
        bounties,
        closestPeerInfo,
        counterHunts,
        banterThreads,
        revealBottles,
      ] = await Promise.all([
        getDiverTrenchStats(group.trenchId, dive.dateKey, userKey, username),
        getDiverHonorsState(userKey, username, userId),
        readLeaderboard(`tv:trench_lb:${group.trenchId}`, `tv:trench_meta:${group.trenchId}`),
        readLeaderboard(`tv:cumul_lb:${dive.dateKey}`, `tv:cumul_meta:${dive.dateKey}`),
        readLeaderboard(`tv:week_lb:${weekKeyNow}`, `tv:week_meta:${weekKeyNow}`),
        ensureAndListOpenGroups(trench.trenchId, dive, userKey),
        listTopBounties(trench.trenchId, username, userKey),
        getClosestRankedPeersForUser(trench.trenchId, trench.dateKey, weekKeyNow, username),
        listCounterHuntOpportunities(trench.trenchId, userKey),
        listBanterThreadsForUser({
          postId,
          userKey,
          username,
          safety,
          syncRedditReplies: false,
        }),
        loadRevealBottlesForTrench(group.trenchId, safety),
      ]);
      const huntInvites = await listRelevantHuntInvites({
        trenchId: trench.trenchId,
        dateKey: trench.dateKey,
        weekKey: weekKeyNow,
        username,
        userKey,
        preloadedLadder: closestPeerInfo.ladder,
      });

      return c.json<ReportFoundResponse>({
        type: 'report-found',
        ok: true,
        activeGroup: buildActiveGroupSession(group, mySeatIdx, {
          safety,
          extraBottles: revealBottles,
        }),
        completedMatch: false,
        readyToRehide,
        revealedHider,
        revealedBanterId,
        foundBottle,
        banterThreads,
        isNewTrenchBest: false,
        isNewTrenchCrown: false,
        breakdown: null,
        shareText: null,
        player,
        honors,
        newlyEarnedHonors: [],
        trenchLeaderboard: tLb,
        cumulativeLeaderboard: cLb,
        weeklyLeaderboard: wLb,
        openGroups,
        bounties,
        closestRivals: closestPeerInfo.rivals,
        huntInvites,
        counterHunts,
      });
    }

    const targetSeat = group.seats[targetIdx]!;
    const isCounterHuntRun = mySeat.completedAtMs !== null;

    // Server-side anti-cheat timing & sonar ping floor
    const rawElapsed = Math.max(1, Math.min(3600, Number(body.seekElapsedSec) || 0));
    const serverMinElapsed =
      !isCounterHuntRun && mySeat.seekStartedAtMs
        ? Math.max(1, (Date.now() - mySeat.seekStartedAtMs) / 1000 - 4)
        : 1;
    const elapsedSec = Number(Math.max(rawElapsed, serverMinElapsed).toFixed(1));
    const pings = Math.max(mySeat.sonarPingsUsed, Math.min(99, Math.round(body.sonarPingsUsed) || 0));
    mySeat.sonarPingsUsed = pings;
    if (!isCounterHuntRun) {
      mySeat.seekTimeSec = Math.max(mySeat.seekTimeSec, elapsedSec);
    }

    if (!mySeat.foundTargetSeats.includes(targetIdx)) {
      mySeat.foundTargetSeats.push(targetIdx);
    }
    if (!mySeat.huntedHideVersionBySeat) {
      mySeat.huntedHideVersionBySeat = {};
    }
    const targetLiveVersion = getSeatHideVersion(targetSeat);
    const wasAlreadyHuntedSameVersion =
      mySeat.huntedHideVersionBySeat[String(targetIdx)] === targetLiveVersion;
    mySeat.huntedHideVersionBySeat[String(targetIdx)] = targetLiveVersion;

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
    }

    const remainingCounterHuntSeats = isCounterHuntRun
      ? findPendingCounterHuntSeats({
          mySeatIndex: mySeatIdx,
          myCompletedAtMs: mySeat.completedAtMs,
          myHuntedHideVersionBySeat: mySeat.huntedHideVersionBySeat,
          seats: group.seats,
        })
      : [];

    const completedMatch = isCounterHuntRun
      ? remainingCounterHuntSeats.length === 0
      : mySeat.foundTargetSeats.length >= 3;

    let breakdown = null;
    let shareText: string | null = null;
    let isNewTrenchBest = false;
    let isNewTrenchCrown = false;
    let newlyEarnedHonors: RedditHonorId[] = [];
    let counterHuntBonusPts = 0;
    const caughtRivalUsernames: string[] = [];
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
    if (!isCounterHuntRun && completedMatch && mySeat.completedAtMs === null) {
      mySeat.completedAtMs = Date.now();
    }

    if (isCounterHuntRun && !wasAlreadyHuntedSameVersion && targetSeat.placementIsHuman && targetSeat.humanUsername) {
      // Fair Counter-Hunt bonus per newly caught real squadmate hide (+350..+500 pts, never double-farmable)
      counterHuntBonusPts = 350 + Math.round(Math.max(0, 150 - elapsedSec * 1.2));
      mySeat.counterHuntBonusTotal = (mySeat.counterHuntBonusTotal ?? 0) + counterHuntBonusPts;
      caughtRivalUsernames.push(targetSeat.humanUsername);
    }

    const craftScore = mySeat.placementIsHuman ? mySeat.placement.craftScore : 0;
    const computed = calculateGroupScore({
      mySeatIndex: mySeatIdx,
      foundCount: isCounterHuntRun ? 3 : mySeat.foundTargetSeats.length,
      seekTimeSec: isCounterHuntRun ? mySeat.seekTimeSec || elapsedSec : elapsedSec,
      sonarPingsUsed: mySeat.sonarPingsUsed,
      hideCraftScore: craftScore,
      hideDefenseScore: mySeat.hideDefenseScore,
      completedAll: isCounterHuntRun ? true : completedMatch,
      modifierBonus: dive.modifier.completionBonusPts + (mySeat.counterHuntBonusTotal ?? 0),
      bountyBonus: (isCounterHuntRun || completedMatch) && crackedBounty ? 400 : 0,
    });
    if (!isCounterHuntRun) {
      mySeat.seekTotalScore = computed.seekTotalScore;
    }

    await saveSeatRecord(group.groupId, mySeat);
    if (hiderBoardUpdateOps) {
      await hiderBoardUpdateOps;
    }

    const incrementalDelta = isCounterHuntRun
      ? counterHuntBonusPts
      : Math.max(0, computed.seekTotalScore - prevSeekTotal);
    const boards = await updatePlayerScoreBoards({
      trenchId: group.trenchId,
      dateKey: dive.dateKey,
      userKey,
      username,
      groupTotalScore: computed.totalScore,
      deltaIncrementalScore: incrementalDelta,
      hideScore: computed.hideTotalScore,
      medal: computed.rank,
      groupsCompletedIncrement: !isCounterHuntRun && completedMatch ? 1 : 0,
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
      if (isCounterHuntRun) {
        await redis.hDel(`tv:uchunts:${group.trenchId}:${userKey}`, [group.groupId]);
        // Collect all human squadmates hunted in this squad for the Counter-Hunt debrief
        for (const s of group.seats) {
          if (
            s.seatIndex !== mySeatIdx &&
            s.placementIsHuman &&
            s.humanUsername &&
            !caughtRivalUsernames.includes(s.humanUsername)
          ) {
            caughtRivalUsernames.push(s.humanUsername);
          }
        }
      } else {
        // Mark this squad (and any source bounty squad) completed for this diver so it never reappears as a broken Join & Hunt!
        const doneKey = `tv:ubdone:${group.trenchId}:${userKey}`;
        const doneFields: Record<string, string> = { [group.groupId]: '1' };
        if (group.sourceGroupId) {
          doneFields[group.sourceGroupId] = '1';
        }
        await Promise.all([
          redis.hSet(doneKey, doneFields),
          redis.expire(doneKey, TRENCH_KEY_TTL_SEC),
        ]);
        // If another squadmate replaced a bot/pool seat while we were still seeking our last relic, unlock Counter-Hunt immediately!
        const postCompletePending = findPendingCounterHuntSeats({
          mySeatIndex: mySeatIdx,
          myCompletedAtMs: mySeat.completedAtMs,
          myHuntedHideVersionBySeat: mySeat.huntedHideVersionBySeat,
          seats: group.seats,
        });
        if (postCompletePending.length > 0) {
          const chKey = `tv:uchunts:${group.trenchId}:${userKey}`;
          await Promise.all([
            redis.hSet(chKey, { [group.groupId]: String(Date.now()) }),
            redis.expire(chKey, TRENCH_KEY_TTL_SEC),
          ]);
        }
      }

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
      } else if (isCounterHuntRun && targetSeat.humanUsername) {
        void recordStartupActivity(group.trenchId, {
          username,
          kind: 'complete',
          text: `Counter-Hunted u/${targetSeat.humanUsername}'s real hide in ${group.groupName}! ⚔️`,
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

    const weekKeyNow = getUtcWeekKey(trench.dateKey);
    const [player, openGroups, bounties, closestPeerInfo, counterHunts] = await Promise.all([
      getDiverTrenchStats(group.trenchId, dive.dateKey, userKey, username),
      ensureAndListOpenGroups(trench.trenchId, buildDailyDive(trench.trenchId), userKey),
      listTopBounties(trench.trenchId, username, userKey),
      getClosestRankedPeersForUser(trench.trenchId, trench.dateKey, weekKeyNow, username),
      listCounterHuntOpportunities(trench.trenchId, userKey),
    ]);
    const huntInvites = await listRelevantHuntInvites({
      trenchId: trench.trenchId,
      dateKey: trench.dateKey,
      weekKey: weekKeyNow,
      username,
      userKey,
      preloadedLadder: closestPeerInfo.ladder,
    });

    return c.json<ReportFoundResponse>({
      type: 'report-found',
      ok: true,
      activeGroup: buildActiveGroupSession(group, mySeatIdx, {
        ...(isCounterHuntRun && !completedMatch
          ? { isCounterHunt: true, counterHuntSeats: remainingCounterHuntSeats }
          : {}),
      }),
      completedMatch,
      ...(isCounterHuntRun ? { isCounterHunt: true, counterHuntBonusPts, caughtRivalUsernames } : {}),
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
      closestRivals: closestPeerInfo.rivals,
      huntInvites,
      counterHunts,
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
    const screenedBottle = sanitizeAndScreenUserText(body.text ?? '', 120);
    if (!screenedBottle.ok) {
      return c.json<DropBottleResponse>(
        {
          type: 'drop-bottle',
          ok: false,
          bottle: null,
          activeGroup: null,
          message: screenedBottle.reason ?? 'Keep bottle notes playful & reef-friendly!',
        },
        400
      );
    }
    const text = screenedBottle.text;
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
    const mySeat = group.seats[mySeatIdx]!;
    const isSeekFirst = mySeat.phaseMode === 'seek_first';
    const targetIdx = Math.round(body.targetSeatIndex);
    if (targetIdx < 0 || targetIdx >= GROUP_MAX_PLAYERS || (!isSeekFirst && targetIdx === mySeatIdx)) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Invalid target relic' }, 400);
    }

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
    let tippedName: string | null = null;
    if (isSeekFirst) {
      const seekMeta = mySeat.seekTargetMeta?.[String(targetIdx)];
      if (seekMeta && seekMeta.hiderUserKey && seekMeta.hiderUsername && seekMeta.hiderUserKey !== userKey) {
        tippedName = seekMeta.hiderUsername;
        await updatePlayerScoreBoards({
          trenchId: group.trenchId,
          dateKey: dive.dateKey,
          userKey: seekMeta.hiderUserKey,
          username: seekMeta.hiderUsername,
          groupTotalScore: TIP_BONUS,
          deltaIncrementalScore: TIP_BONUS,
          hideScore: TIP_BONUS,
          medal: 'C',
          groupsCompletedIncrement: 0,
        });
      }
    } else if (targetSeat.placementIsHuman && targetSeat.humanUserKey && targetSeat.humanUsername) {
      tippedName = targetSeat.humanUsername;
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
      message: tippedName
        ? `🎭 Tipped +${TIP_BONUS} Sneakiest Spot honor to u/${tippedName}!`
        : `🎭 +${TIP_BONUS} Sneakiest Spot honor logged!`,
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
  const { postId, userId } = context;
  const requestedGroupId = c.req.query('groupId')?.trim() || null;

  if (!isRedditPostId(postId)) {
    return c.json<ThreadCommentsResponse>({
      type: 'thread-comments',
      scope: requestedGroupId ? 'squad' : 'post',
      comments: [],
    });
  }

  try {
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    const safety = await getUserSafetySettings(userKey);
    if (safety.quietMode) {
      return c.json<ThreadCommentsResponse>({
        type: 'thread-comments',
        scope: requestedGroupId ? 'squad' : 'post',
        comments: [],
      });
    }
    const blockedLower = new Set(safety.blockedUsers.map((u) => u.toLowerCase()));
    const filterSafeComments = (list: ThreadSquadComment[]): ThreadSquadComment[] =>
      list.filter(
        (cm) =>
          !blockedLower.has(cm.author.toLowerCase()) &&
          sanitizeAndScreenUserText(cm.body, 300).ok
      );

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
            comments: filterSafeComments(parsed as ThreadSquadComment[]),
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
        comments: filterSafeComments(squadComments),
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
          comments: filterSafeComments(parsed as ThreadSquadComment[]),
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
      comments: filterSafeComments(comments),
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

/**
 * Posts a threaded nudge/banter comment onto the Reddit post under the group's first challenge/nudge comment!
 * - Always attempts `runAs: 'USER'` first so both Redditors see each other's real u/username natively
 *   and receive native Reddit reply notifications.
 * - If `runAs: 'USER'` is rejected, falls back cleanly to an app comment that explicitly names both u/users.
 * - Threads every follow-up nudge, bottle note, taunt, and banter reply directly beneath the group's
 *   first comment root (`preferredRootCommentId` -> `tv:grpcmt:${postId}:${groupId}` -> `postId`).
 */
async function postThreadedBanterComment(params: {
  postId: `t3_${string}`;
  groupId: string;
  extraGroupId?: string | null;
  authorUsername: string;
  preferredRootCommentId?: string | null;
  commentText: string;
}): Promise<{ commentId: `t1_${string}`; rootCommentId: `t1_${string}`; isReply: boolean } | null> {
  const { postId, groupId, extraGroupId, authorUsername, preferredRootCommentId, commentText } = params;
  const ttlExpiry = new Date(Date.now() + TRENCH_KEY_TTL_SEC * 1000);
  const primaryKey = `tv:grpcmt:${postId}:${groupId}`;
  const extraKey =
    extraGroupId && extraGroupId !== groupId ? `tv:grpcmt:${postId}:${extraGroupId}` : null;

  let rootId: `t1_${string}` | null = isRedditCommentId(preferredRootCommentId)
    ? preferredRootCommentId
    : null;
  if (!rootId) {
    const primaryAnchor = parseGroupThreadAnchor(await redis.get(primaryKey));
    if (primaryAnchor) rootId = primaryAnchor.commentId;
  }
  if (!rootId && extraKey) {
    const extraAnchor = parseGroupThreadAnchor(await redis.get(extraKey));
    if (extraAnchor) rootId = extraAnchor.commentId;
  }

  const submitAsUserOrApp = async (
    parentId: `t1_${string}` | `t3_${string}`,
    text: string
  ): Promise<`t1_${string}`> => {
    try {
      const created = await reddit.submitComment({
        id: parentId,
        text,
        runAs: 'USER',
      });
      return created.id;
    } catch (userErr) {
      console.warn('Threaded comment runAs USER fallback to app comment:', userErr);
      const prefixed = text.includes(`u/${authorUsername}`)
        ? text
        : `**u/${authorUsername}:** ${text}`;
      const created = await reddit.submitComment({
        id: parentId,
        text: prefixed,
      });
      return created.id;
    }
  };

  let postedId: `t1_${string}`;
  let finalRootId: `t1_${string}` | null = rootId;
  let isReply: boolean;

  if (rootId) {
    try {
      postedId = await submitAsUserOrApp(rootId, commentText);
      isReply = true;
    } catch (replyErr) {
      console.warn('Threaded banter root unavailable; posting fresh thread root:', replyErr);
      try {
        postedId = await submitAsUserOrApp(postId, commentText);
        finalRootId = postedId;
        isReply = false;
      } catch (rootErr) {
        console.warn('Threaded banter fallback root failed:', rootErr);
        return null;
      }
    }
  } else {
    try {
      postedId = await submitAsUserOrApp(postId, commentText);
      finalRootId = postedId;
      isReply = false;
    } catch (rootErr) {
      console.warn('Threaded banter root post failed:', rootErr);
      return null;
    }
  }

  if (!postedId || !finalRootId) return null;

  const anchorPayload = JSON.stringify({ commentId: finalRootId, author: authorUsername });
  const writes: Promise<unknown>[] = [
    redis.set(primaryKey, anchorPayload, { expiration: ttlExpiry }),
    redis.del(`tv:comments:${postId}`),
    redis.del(`tv:gcomments:${postId}:${groupId}`),
    redis.del(`tv:banter_rcmt:${finalRootId}`),
  ];
  if (extraKey) {
    writes.push(
      redis.set(extraKey, anchorPayload, { expiration: ttlExpiry }),
      redis.del(`tv:gcomments:${postId}:${extraGroupId}`)
    );
  }
  await Promise.all(writes).catch(() => {});

  return { commentId: postedId, rootCommentId: finalRootId, isReply };
}

async function resolveLatestActivePostId(
  fallbackPostId: string | undefined
): Promise<`t3_${string}` | null> {
  try {
    const active = await redis.get(ACTIVE_POST_ID_KEY);
    if (isRedditPostId(active ?? undefined)) return active as `t3_${string}`;
  } catch {
    // Fallback cleanly to the request postId
  }
  return isRedditPostId(fallbackPostId) ? fallbackPostId : null;
}

api.post('/share-comment', async (c) => {
  const { postId, userId } = context;
  const targetPostId = await resolveLatestActivePostId(postId);
  if (!targetPostId) {
    return c.json<ShareCommentResponse>(
      { type: 'share-comment', ok: false, message: 'Missing postId' },
      400
    );
  }

  try {
    const body = await c.req.json<ShareCommentRequest>();
    const screenedComment = sanitizeAndScreenUserText(body.shareText ?? '', 500);
    if (!screenedComment.ok) {
      return c.json<ShareCommentResponse>(
        {
          type: 'share-comment',
          ok: false,
          message: screenedComment.reason ?? 'Keep banter playful & reef-friendly!',
        },
        400
      );
    }
    const commentText = screenedComment.text;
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
    let shareGroupRef: GroupRecord | null = null;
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
        shareGroupRef = grp;
      }
    }

    const threadKey = validThreadGroupId ? `tv:grpcmt:${targetPostId}:${validThreadGroupId}` : null;
    const existingAnchor = threadKey
      ? parseGroupThreadAnchor(await redis.get(threadKey))
      : null;

    let isReply = false;
    let parentAuthor: string | null = null;
    let mediaAttached = false;
    let effectiveRootId: `t1_${string}` | null = existingAnchor?.commentId ?? null;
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
        effectiveRootId = existingAnchor.commentId;
      } catch (replyError) {
        // Fallback cleanly if original commenter deleted or removed their root comment
        console.warn('Group root comment unavailable; creating new thread root:', replyError);
        const submitted = await submitGroupComment({
          parentId: targetPostId,
          commentText,
          mediaDataUrl: body.mediaDataUrl,
          mediaKind: body.mediaKind,
          blurSpoiler: body.blurSpoiler,
          caption: body.caption,
        });
        mediaAttached = submitted.mediaAttached;
        effectiveRootId = submitted.id;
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
        parentId: targetPostId,
        commentText,
        mediaDataUrl: body.mediaDataUrl,
        mediaKind: body.mediaKind,
        blurSpoiler: body.blurSpoiler,
        caption: body.caption,
      });
      mediaAttached = submitted.mediaAttached;
      effectiveRootId = submitted.id;
      if (threadKey) {
        await redis.set(
          threadKey,
          JSON.stringify({ commentId: submitted.id, author: username }),
          { nx: true, expiration: ttlExpiry }
        );
      }
    }

    // Link this Reddit root comment onto the diver's newly hidden vault relics so future finders nest underneath!
    if (effectiveRootId && shareGroupRef) {
      const shareSeat = shareGroupRef.seats.find((s) => s.humanUserKey === userKey);
      const refs = shareSeat?.rehiddenRelicIds ?? [];
      if (refs.length > 0) {
        void Promise.all(
          refs.map((r) => updateVaultRelicMeta(r.kind, r.relicId, { rootCommentId: effectiveRootId }))
        ).catch(() => {});
      }
    }

    const cacheDeletes: Promise<unknown>[] = [
      redis.set(`tv:ucomment:${requestedTrenchId}:${userKey}`, '1'),
      redis.del(`tv:comments:${targetPostId}`),
    ];
    if (validThreadGroupId) {
      cacheDeletes.push(redis.del(`tv:gcomments:${targetPostId}:${validThreadGroupId}`));
    }
    await Promise.all(cacheDeletes);

    const mediaSuffix =
      body.mediaDataUrl && !mediaAttached ? ' (text only — media skipped by sub)' : mediaAttached ? ' with visual clue!' : '';
    const message = isReply
      ? parentAuthor && parentAuthor !== 'diver' && parentAuthor !== username
        ? `Replied under u/${parentAuthor}'s reef thread${mediaSuffix}`
        : `Added reply to the reef thread${mediaSuffix}`
      : validThreadGroupId
        ? `Posted your tease to the reef thread${mediaSuffix}`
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

api.post('/hunt-invite/create', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }

  try {
    const body = await c.req.json<CreateHuntInviteRequest>();
    const trench = getTrenchSlotInfo();
    const dive = buildDailyDive(trench.trenchId);
    const weekKey = getUtcWeekKey(trench.dateKey);
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    void recordUsernameToUserId(username, userId);

    const closestPeerInfo = await getClosestRankedPeersForUser(
      trench.trenchId,
      trench.dateKey,
      weekKey,
      username
    );

    // Hide-First Challenge Rule:
    // 1. Prefer any dive session in this trench where the inviter ALREADY hid a real relic (even if cohort has 4 humans!).
    // 2. If they haven't hidden yet, seat them in a fresh Seek-First dive or return `requiresHideFirst: true`.
    let targetGroup: GroupRecord | null = null;
    let mySeatIdx = 0;

    if (typeof body.groupId === 'string' && body.groupId.trim().length > 0) {
      const requested = await loadGroup(body.groupId.trim());
      if (requested && requested.trenchId === trench.trenchId) {
        const seated = requested.seats.findIndex(
          (s) =>
            s.humanUserKey === userKey &&
            (s.placementIsHuman || Object.keys(s.rehiddenPlacements ?? {}).length > 0)
        );
        if (seated >= 0) {
          targetGroup = requested;
          mySeatIdx = seated;
        }
      }
    }

    const existingActive = await getActiveGroupForUser(trench.trenchId, userKey);
    if (!targetGroup && existingActive) {
      const activeSeat = existingActive.group.seats[existingActive.seatIndex];
      if (
        activeSeat &&
        (activeSeat.placementIsHuman || Object.keys(activeSeat.rehiddenPlacements ?? {}).length > 0)
      ) {
        targetGroup = existingActive.group;
        mySeatIdx = existingActive.seatIndex;
      }
    }

    if (!targetGroup) {
      const [openGroups, huntInvites, counterHunts] = await Promise.all([
        ensureAndListOpenGroups(trench.trenchId, dive, userKey),
        listRelevantHuntInvites({
          trenchId: trench.trenchId,
          dateKey: trench.dateKey,
          weekKey,
          username,
          userKey,
          preloadedLadder: closestPeerInfo.ladder,
        }),
        listCounterHuntOpportunities(trench.trenchId, userKey),
      ]);
      return c.json<CreateHuntInviteResponse>({
        type: 'create-hunt-invite',
        ok: false,
        requiresHideFirst: true,
        message: 'Find both relics & hide yours first — then challenge rivals to crack your spot!',
        invite: null,
        activeGroup: existingActive
          ? buildActiveGroupSession(existingActive.group, existingActive.seatIndex)
          : null,
        openGroups,
        huntInvites,
        counterHunts,
        closestRivals: closestPeerInfo.rivals,
      });
    }

    const hostSeat = targetGroup.seats[mySeatIdx]!;
    const rehiddenEntries = Object.values(hostSeat.rehiddenPlacements ?? {});
    const primaryHide = rehiddenEntries[0] ?? hostSeat.placement;
    const hostArt = ARTIFACT_CATALOG[primaryHide.kind];

    const screenedNote = sanitizeAndScreenUserText(body.note ?? '', 120);
    if (!screenedNote.ok) {
      return c.json<ErrorResponse>(
        { status: 'error', message: screenedNote.reason ?? 'Keep banter playful & reef-friendly!' },
        400
      );
    }
    const customNote =
      screenedNote.text.length > 0
        ? screenedNote.text
        : `Bet you swim right past my hidden ${hostArt.emoji} ${hostArt.shortName} in ${dive.trenchName}!`;

    // Also attach this ragebait message directly onto every persistent vault relic the host just hid!
    const hostVaultRefs = hostSeat.rehiddenRelicIds ?? [];
    if (hostVaultRefs.length > 0 && typeof body.note === 'string' && body.note.trim().length > 0) {
      await Promise.all(
        hostVaultRefs.map((ref) => updateVaultRelicTease(ref.kind, ref.relicId, customNote))
      );
    }

    // Tag closest 3 ranked rivals PLUS any real diver whose relic we just cracked!
    const crackedHiderNames = Object.values(hostSeat.seekTargetMeta ?? {})
      .map((m) => m.hiderUsername)
      .filter((u): u is string => typeof u === 'string' && u.length > 0 && u.toLowerCase() !== username.toLowerCase());
    const invitedUsernames = Array.from(
      new Set([...crackedHiderNames, ...closestPeerInfo.rivals.map((r) => r.username)])
    ).slice(0, 3);
    const invitedRanksAtInvite: Record<string, number | null> = {};
    for (const r of closestPeerInfo.rivals) {
      invitedRanksAtInvite[r.username] = r.rank;
    }

    // Keep hunt invites strictly in-game (no unsolicited Reddit comments or push notifications!)
    const postedCommentId: string | null = null;
    const commentPosted = false;

    // Deduplicate: 1 active invite per squad (updates note/snapshot if re-sent on same squad)
    const inviteId = `inv-${targetGroup.groupId}`;
    const record: HuntInviteRecord = {
      inviteId,
      trenchId: trench.trenchId,
      groupId: targetGroup.groupId,
      groupName: targetGroup.groupName,
      inviterUserKey: userKey,
      inviterUsername: username,
      inviterRankAtInvite: closestPeerInfo.myRank,
      invitedUsernames,
      invitedRanksAtInvite,
      note: customNote,
      createdAtMs: Date.now(),
      commentId: postedCommentId,
    };

    const invListKey = `tv:trench_invs:${trench.trenchId}`;
    await Promise.all([
      redis.set(`tv:hinv:${inviteId}`, JSON.stringify(record), {
        expiration: new Date(Date.now() + TRENCH_KEY_TTL_SEC * 1000),
      }),
      redis.zAdd(invListKey, { member: inviteId, score: record.createdAtMs }),
      redis.expire(invListKey, TRENCH_KEY_TTL_SEC),
    ]);

    const [openGroups, huntInvites, counterHunts] = await Promise.all([
      ensureAndListOpenGroups(trench.trenchId, dive, userKey),
      listRelevantHuntInvites({
        trenchId: trench.trenchId,
        dateKey: trench.dateKey,
        weekKey,
        username,
        userKey,
        preloadedLadder: closestPeerInfo.ladder,
      }),
      listCounterHuntOpportunities(trench.trenchId, userKey),
    ]);

    const createdSummary = huntInvites.find((h) => h.inviteId === inviteId) ?? null;
    const inviterAlreadyFinished = hostSeat.completedAtMs !== null;
    const msg = commentPosted
      ? invitedUsernames.length > 0
        ? `Challenged ${invitedUsernames.map((u) => `u/${u}`).join(', ')} to find your ${hostArt.emoji}! You'll get a Counter-Hunt when they hide back.`
        : `Challenge posted for your ${hostArt.emoji} in ${targetGroup.groupName}!`
      : `Challenge live for your ${hostArt.emoji} in ${targetGroup.groupName}!`;

    return c.json<CreateHuntInviteResponse>({
      type: 'create-hunt-invite',
      ok: true,
      message: msg,
      commentPosted,
      invite: createdSummary,
      activeGroup: inviterAlreadyFinished ? null : buildActiveGroupSession(targetGroup, mySeatIdx),
      openGroups,
      huntInvites,
      counterHunts,
      closestRivals: closestPeerInfo.rivals,
    });
  } catch (error) {
    console.error('API /hunt-invite/create error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Failed to create hunt invite',
      },
      500
    );
  }
});

api.post('/hunt-invite/accept', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }

  try {
    const body = await c.req.json<AcceptHuntInviteRequest>();
    const trench = getTrenchSlotInfo();
    const dive = buildDailyDive(trench.trenchId);
    const weekKey = getUtcWeekKey(trench.dateKey);
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    void recordUsernameToUserId(username, userId);

    const invite = await loadHuntInvite(body.inviteId?.trim() ?? '');
    if (!invite || invite.trenchId !== trench.trenchId) {
      const [openGroups, bounties, huntInvites] = await Promise.all([
        ensureAndListOpenGroups(trench.trenchId, dive, userKey),
        listTopBounties(trench.trenchId, username, userKey),
        listRelevantHuntInvites({ trenchId: trench.trenchId, dateKey: trench.dateKey, weekKey, username, userKey }),
      ]);
      return c.json<AcceptHuntInviteResponse>(
        {
          type: 'accept-hunt-invite',
          ok: false,
          message: 'That challenge was from an earlier day — dive into today\'s live reef below!',
          activeGroup: null,
          openGroups,
          bounties,
          huntInvites,
        },
        410
      );
    }

    const existingActive = await getActiveGroupForUser(trench.trenchId, userKey);
    if (existingActive) {
      if (
        existingActive.group.seats[existingActive.seatIndex]?.challengeHostUsername?.toLowerCase() ===
        invite.inviterUsername.toLowerCase()
      ) {
        const [openGroups, huntInvites, counterHunts] = await Promise.all([
          ensureAndListOpenGroups(trench.trenchId, dive, userKey),
          listRelevantHuntInvites({ trenchId: trench.trenchId, dateKey: trench.dateKey, weekKey, username, userKey }),
          listCounterHuntOpportunities(trench.trenchId, userKey),
        ]);
        return c.json<AcceptHuntInviteResponse>({
          type: 'accept-hunt-invite',
          ok: true,
          message: `⚔️ Resuming u/${invite.inviterUsername}'s Challenge!`,
          activeGroup: buildActiveGroupSession(existingActive.group, existingActive.seatIndex),
          openGroups,
          huntInvites,
          counterHunts,
        });
      }
      await vacateOrSuspendActiveSeat(trench.trenchId, userKey, existingActive);
      await redis.del(`tv:uactive:${trench.trenchId}:${userKey}`);
    }

    // Collect the challenger's REAL hidden relic(s) from their source group & persistent vault!
    const priorityByKind: Partial<Record<ArtifactKind, PersistentRelicRecord>> = {};
    const sourceGrp = await loadGroup(invite.groupId);
    const hostSeat = sourceGrp?.seats.find(
      (s) =>
        s.humanUserKey === invite.inviterUserKey ||
        (s.humanUsername && s.humanUsername.toLowerCase() === invite.inviterUsername.toLowerCase())
    );
    if (hostSeat) {
      const hostRehidden = Object.values(hostSeat.rehiddenPlacements ?? {});
      const hostPlacements =
        hostRehidden.length > 0
          ? hostRehidden
          : hostSeat.placementIsHuman
            ? [hostSeat.placement]
            : [];
      for (const hp of hostPlacements) {
        const matchingRef = hostSeat.rehiddenRelicIds?.find((r) => r.kind === hp.kind);
        priorityByKind[hp.kind] = {
          relicId:
            matchingRef?.relicId ??
            `${invite.trenchId}:${invite.groupId}:${hp.seatIndex}:${hostSeat.hideSubmittedAtMs ?? invite.createdAtMs}`,
          kind: hp.kind,
          seatIndex: hp.seatIndex,
          hiderUserKey: invite.inviterUserKey,
          hiderUsername: invite.inviterUsername,
          teaseNote: invite.note,
          placement: hp,
          trenchId: invite.trenchId,
          sourceGroupId: invite.groupId,
          placedAtMs: hostSeat.hideSubmittedAtMs ?? invite.createdAtMs,
          findsCount: 0,
        };
      }
    }

    // Fallback: also pull any persistent vault hide by the inviter if source group rolled over!
    if (Object.keys(priorityByKind).length === 0) {
      const vaults = await Promise.all(ARTIFACT_SLOTS.map((k) => loadPersistentVaultForKind(k)));
      for (let i = 0; i < ARTIFACT_SLOTS.length; i++) {
        const k = ARTIFACT_SLOTS[i]!;
        const byHost = (vaults[i] ?? [])
          .filter((r) => r.hiderUsername.toLowerCase() === invite.inviterUsername.toLowerCase())
          .sort((a, b) => b.placedAtMs - a.placedAtMs)[0];
        if (byHost) {
          priorityByKind[k] = { ...byHost, teaseNote: invite.note || byHost.teaseNote };
        }
      }
    }

    // Check whether rankings drifted since invite was created (we STILL honor the challenge cleanly!)
    const ladder = await readCombinedRankLadder(trench.trenchId, trench.dateKey, weekKey);
    const inviterNowClosest = selectClosestRankedRivals(ladder, invite.inviterUsername, 3);
    const meLower = username.toLowerCase();
    const rankShifted =
      invite.invitedUsernames.some((u) => u.toLowerCase() === meLower) &&
      !inviterNowClosest.rivals.some((r) => r.username.toLowerCase() === meLower);

    // Launch a fresh Seek-4 dive with u/inviter's real hidden relic(s) guaranteed inside & unmistakable HUD banner!
    const started = await startFreshSeekFirstDive({
      trenchId: trench.trenchId,
      dive,
      userKey,
      username,
      priorityByKind,
      challengeHostUsername: invite.inviterUsername,
      challengeNote: invite.note,
      preferredGroupId: invite.groupId,
    });

    const [openGroups, bounties, huntInvites, counterHunts] = await Promise.all([
      ensureAndListOpenGroups(trench.trenchId, dive, userKey),
      listTopBounties(trench.trenchId, username, userKey),
      listRelevantHuntInvites({
        trenchId: trench.trenchId,
        dateKey: trench.dateKey,
        weekKey,
        username,
        userKey,
        preloadedLadder: ladder,
      }),
      listCounterHuntOpportunities(trench.trenchId, userKey),
    ]);

    const driftNote = rankShifted
      ? ' (Ranks shifted since invite — Cross-Rank Challenge honored!)'
      : '';
    return c.json<AcceptHuntInviteResponse>({
      type: 'accept-hunt-invite',
      ok: true,
      rankShifted,
      message: `⚔️ Accepted u/${invite.inviterUsername}'s Challenge! Find both relics (including theirs), then re-hide & taunt back!${driftNote}`,
      activeGroup: buildActiveGroupSession(started.group, started.seatIndex),
      openGroups,
      bounties,
      huntInvites,
      counterHunts,
    });
  } catch (error) {
    console.error('API /hunt-invite/accept error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Failed to accept hunt invite',
      },
      500
    );
  }
});

api.post('/counter-hunt/start', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }

  try {
    const body = await c.req.json<StartCounterHuntRequest>();
    const trench = getTrenchSlotInfo();
    const dive = buildDailyDive(trench.trenchId);
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    void recordUsernameToUserId(username, userId);

    const group = await loadGroup(body.groupId?.trim() ?? '');
    if (!group || group.trenchId !== trench.trenchId) {
      const [openGroups, counterHunts] = await Promise.all([
        ensureAndListOpenGroups(trench.trenchId, dive, userKey),
        listCounterHuntOpportunities(trench.trenchId, userKey),
      ]);
      return c.json<StartCounterHuntResponse>(
        {
          type: 'start-counter-hunt',
          ok: false,
          message: 'That Counter-Hunt was from an earlier day — dive into today\'s live reef!',
          activeGroup: null,
          openGroups,
          counterHunts,
        },
        410
      );
    }

    const mySeatIdx = group.seats.findIndex((s) => s.humanUserKey === userKey);
    if (mySeatIdx < 0) {
      // Cross-cohort Counter-Hunt: launch a fresh Seek-4 dive containing the rival's newly re-hidden relic(s)!
      const priorityByKind: Partial<Record<ArtifactKind, PersistentRelicRecord>> = {};
      let rivalHostName: string | null = null;
      for (const s of group.seats) {
        if (!s.humanUserKey || s.humanUserKey === userKey || !s.humanUsername) continue;
        const list = Object.values(s.rehiddenPlacements ?? {});
        const hides = list.length > 0 ? list : s.placementIsHuman ? [s.placement] : [];
        if (hides.length > 0 && !rivalHostName) rivalHostName = s.humanUsername;
        for (const hp of hides) {
          const ref = s.rehiddenRelicIds?.find((r) => r.kind === hp.kind);
          priorityByKind[hp.kind] = {
            relicId: ref?.relicId ?? `${group.trenchId}:${group.groupId}:${hp.seatIndex}:${s.hideSubmittedAtMs ?? Date.now()}`,
            kind: hp.kind,
            seatIndex: hp.seatIndex,
            hiderUserKey: s.humanUserKey,
            hiderUsername: s.humanUsername,
            teaseNote: '',
            placement: hp,
            trenchId: group.trenchId,
            sourceGroupId: group.groupId,
            placedAtMs: s.hideSubmittedAtMs ?? Date.now(),
            findsCount: 0,
          };
        }
      }
      await redis.hDel(`tv:uchunts:${trench.trenchId}:${userKey}`, [group.groupId]);
      if (Object.keys(priorityByKind).length === 0) {
        const [openGroups, counterHunts] = await Promise.all([
          ensureAndListOpenGroups(trench.trenchId, dive, userKey),
          listCounterHuntOpportunities(trench.trenchId, userKey),
        ]);
        return c.json<StartCounterHuntResponse>({
          type: 'start-counter-hunt',
          ok: false,
          message: 'That rival hide has already been cleared — starting a fresh dive!',
          activeGroup: null,
          openGroups,
          counterHunts,
        });
      }

      const existingActive = await getActiveGroupForUser(trench.trenchId, userKey);
      if (existingActive) {
        await vacateOrSuspendActiveSeat(trench.trenchId, userKey, existingActive);
        await redis.del(`tv:uactive:${trench.trenchId}:${userKey}`);
      }

      const started = await startFreshSeekFirstDive({
        trenchId: trench.trenchId,
        dive,
        userKey,
        username,
        priorityByKind,
        challengeHostUsername: rivalHostName,
        challengeNote: rivalHostName ? `Counter-Hunting u/${rivalHostName}'s re-hidden relic!` : null,
      });
      const [openGroups, counterHunts] = await Promise.all([
        ensureAndListOpenGroups(trench.trenchId, dive, userKey),
        listCounterHuntOpportunities(trench.trenchId, userKey),
      ]);
      return c.json<StartCounterHuntResponse>({
        type: 'start-counter-hunt',
        ok: true,
        message: rivalHostName
          ? `⚔️ Counter-Hunting u/${rivalHostName}'s re-hidden relic!`
          : '⚔️ Counter-Hunt live!',
        activeGroup: buildActiveGroupSession(started.group, started.seatIndex),
        openGroups,
        counterHunts,
      });
    }

    const mySeat = group.seats[mySeatIdx]!;
    const pendingSeats = findPendingCounterHuntSeats({
      mySeatIndex: mySeatIdx,
      myCompletedAtMs: mySeat.completedAtMs,
      myHuntedHideVersionBySeat: mySeat.huntedHideVersionBySeat,
      seats: group.seats,
    });

    if (pendingSeats.length === 0) {
      await redis.hDel(`tv:uchunts:${trench.trenchId}:${userKey}`, [group.groupId]);
      const [openGroups, counterHunts] = await Promise.all([
        ensureAndListOpenGroups(trench.trenchId, dive, userKey),
        listCounterHuntOpportunities(trench.trenchId, userKey),
      ]);
      return c.json<StartCounterHuntResponse>({
        type: 'start-counter-hunt',
        ok: false,
        message: 'You have already hunted every real squadmate hide in this squad!',
        activeGroup: null,
        openGroups,
        counterHunts,
      });
    }

    const existingActive = await getActiveGroupForUser(trench.trenchId, userKey);
    if (existingActive && existingActive.group.groupId !== group.groupId) {
      await vacateOrSuspendActiveSeat(trench.trenchId, userKey, existingActive);
    }

    const activeRefKey = `tv:uactive:${trench.trenchId}:${userKey}`;
    await redis.set(
      activeRefKey,
      JSON.stringify({ groupId: group.groupId, seatIndex: mySeatIdx, isCounterHunt: true }),
      { expiration: new Date(Date.now() + TRENCH_KEY_TTL_SEC * 1000) }
    );

    const newNames = pendingSeats
      .map((idx) => group.seats[idx]?.humanUsername)
      .filter((u): u is string => Boolean(u))
      .map((u) => `u/${u}`);

    const [openGroups, counterHunts] = await Promise.all([
      ensureAndListOpenGroups(trench.trenchId, dive, userKey),
      listCounterHuntOpportunities(trench.trenchId, userKey),
    ]);

    return c.json<StartCounterHuntResponse>({
      type: 'start-counter-hunt',
      ok: true,
      message: `⚔️ Counter-Hunt live! Find ${newNames.join(' & ')}'s brand-new hide${newNames.length === 1 ? '' : 's'} in ${group.groupName}!`,
      activeGroup: buildActiveGroupSession(group, mySeatIdx, {
        isCounterHunt: true,
        counterHuntSeats: pendingSeats,
      }),
      openGroups,
      counterHunts,
    });
  } catch (error) {
    console.error('API /counter-hunt/start error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Failed to start Counter-Hunt',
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


// ---------------------------------------------------------------------------
// In-Game Hider Reveal Banter Inbox, Re-Hide Taunts, Two-Way Replies & Safety
// ---------------------------------------------------------------------------

api.get('/banter/inbox', async (c) => {
  const { postId, userId } = context;
  try {
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    const safety = await getUserSafetySettings(userKey);
    const banterThreads = await listBanterThreadsForUser({
      postId,
      userKey,
      username,
      safety,
      syncRedditReplies: true,
    });
    return c.json<GetBanterInboxResponse>({
      type: 'banter-inbox',
      banterThreads,
      safety,
    });
  } catch (error) {
    console.error('API /banter/inbox error:', error);
    return c.json<GetBanterInboxResponse>({
      type: 'banter-inbox',
      banterThreads: [],
      safety: { quietMode: false, blockedUsers: [] },
    });
  }
});

api.post('/banter/taunt', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }
  try {
    const body = await c.req.json<PostRehideTauntRequest>();
    const screened = sanitizeAndScreenUserText(body.text ?? '', 180);
    if (!screened.ok) {
      return c.json<PostRehideTauntResponse>(
        {
          type: 'rehide-taunt',
          ok: false,
          message: screened.reason ?? 'Keep banter playful & reef-friendly!',
          notifiedUsers: [],
          banterThreads: [],
        },
        400
      );
    }
    const tauntText = screened.text;
    if (tauntText.length < 2) {
      return c.json<PostRehideTauntResponse>(
        {
          type: 'rehide-taunt',
          ok: false,
          message: 'Pick a classic ragebait or write a short playful taunt first!',
          notifiedUsers: [],
          banterThreads: [],
        },
        400
      );
    }

    const trench = getTrenchSlotInfo();
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    const safety = await getUserSafetySettings(userKey);
    const nowMs = Date.now();
    const cleanTimeSec =
      typeof body.seekTimeSec === 'number' && Number.isFinite(body.seekTimeSec) && body.seekTimeSec > 0
        ? Number(Math.min(999, Math.max(1, body.seekTimeSec)).toFixed(1))
        : 0;
    const cleanScore =
      typeof body.score === 'number' && Number.isFinite(body.score) && body.score > 0
        ? Math.round(body.score)
        : 0;

    // ALWAYS save this diver's bait (name, avatar, time, ragebait) for the Start Screen scroll-hook!
    const snoovatarUrl = await getCachedSnoovatar(username);
    const savedFeedBait: FeedRagebaitEntry = {
      id: `bait-${nowMs}-${Math.floor(Math.random() * 1000)}`,
      username,
      snoovatarUrl,
      seekTimeSec: cleanTimeSec,
      score: cleanScore,
      text: tauntText,
      createdAtMs: nowMs,
    };
    await saveFeedRagebait({
      id: savedFeedBait.id,
      username: savedFeedBait.username,
      seekTimeSec: savedFeedBait.seekTimeSec,
      score: savedFeedBait.score,
      text: savedFeedBait.text,
      createdAtMs: savedFeedBait.createdAtMs,
    });

    const group = body.groupId ? await loadGroup(body.groupId) : null;
    const mySeat = group?.seats.find((s) => s.humanUserKey === userKey) ?? null;

    if (mySeat) {
      const refs = mySeat.rehiddenRelicIds ?? [];
      if (refs.length > 0) {
        await Promise.all(refs.map((r) => updateVaultRelicTease(r.kind, r.relicId, tauntText)));
      }
    }

    const banterIds = Object.values(mySeat?.foundBanterIdsBySeat ?? {});
    const matchedThreads: StoredBanterRecord[] = [];
    for (const bid of banterIds) {
      const rec = await loadBanterRecord(bid);
      if (rec && rec.finderUserKey === userKey) {
        matchedThreads.push(rec);
      }
    }

    const notifiedUsers: string[] = [];
    let commentPosted = false;
    let postedCommentId: `t1_${string}` | null = null;
    let postedRootId: `t1_${string}` | null = null;
    let dailyQuotaHit = false;
    let dailyBanterRemaining: number | undefined;
    const rehiddenList = Object.values(mySeat?.rehiddenPlacements ?? {});
    const primaryNewHide = rehiddenList[0] ?? (mySeat?.placementIsHuman ? mySeat.placement : null);

    // ALWAYS post the ragebait comment onto the LATEST active post of the day (Asia Morning or EST Morning thread,
    // falling back to context.postId if needed), subject to the 5/day banter cap!
    const targetPostId = await resolveLatestActivePostId(postId);
    let postedOnPostId: `t3_${string}` | null = targetPostId;
    if (targetPostId && body.postToReddit !== false) {
      const quota = await consumeDailyBanterPingQuota(trench.dateKey, userKey);
      dailyBanterRemaining = quota.remaining;
      if (quota.allowed) {
        const timeTag = cleanTimeSec > 0 ? ` in ${cleanTimeSec.toFixed(1)}s` : '';

        let existingRoot: `t1_${string}` | null = null;
        let commentBody: string;

        if (matchedThreads.length > 0) {
          const hiderMentions = Array.from(
            new Set(matchedThreads.map((t) => `u/${t.originalHider}`))
          ).join(', ');
          const firstRec = matchedThreads[0]!;
          const art = ARTIFACT_CATALOG[firstRec.relicKind];
          const samePostRoot = matchedThreads.find(
            (t) =>
              isRedditCommentId(t.commentId) &&
              (!t.commentPostId || t.commentPostId === targetPostId)
          )?.commentId;
          existingRoot = isRedditCommentId(samePostRoot) ? samePostRoot : null;
          commentBody = `😈 u/${username} cleared ${hiderMentions}'s ${art.emoji}${timeTag} & re-hid it — "${tauntText}"`;
        } else {
          commentBody = `😈 u/${username} cleared both relics${timeTag} & hid 2 fresh traps — "${tauntText}"`;
        }

        let posted = await postThreadedBanterComment({
          postId: targetPostId,
          groupId: group?.groupId ?? `daily-${trench.dateKey}`,
          authorUsername: username,
          preferredRootCommentId: existingRoot,
          commentText: commentBody,
        });
        if (!posted && isRedditPostId(postId) && postId !== targetPostId) {
          postedOnPostId = postId;
          posted = await postThreadedBanterComment({
            postId,
            groupId: group?.groupId ?? `daily-${trench.dateKey}`,
            authorUsername: username,
            preferredRootCommentId: null,
            commentText: commentBody,
          });
        }
        if (posted) {
          postedCommentId = posted.commentId;
          postedRootId = posted.rootCommentId;
          commentPosted = true;
        }
      } else {
        dailyQuotaHit = true;
      }
    }

    for (const rec of matchedThreads) {
      const matchingNewHide =
        mySeat?.rehiddenPlacements?.[String(rec.seatIndex)] ?? primaryNewHide;
      const art = ARTIFACT_CATALOG[rec.relicKind];
      rec.finderTaunt = tauntText;
      if (postedRootId && (!rec.commentId || rec.commentPostId !== postedOnPostId)) {
        rec.commentId = postedRootId;
        rec.commentPostId = postedOnPostId;
      }
      if (postedRootId && rec.newHideRelicId) {
        void updateVaultRelicMeta(rec.relicKind, rec.newHideRelicId, {
          rootCommentId: postedRootId,
        }).catch(() => {});
      }
      if (group && matchingNewHide && !rec.newHideSpot) {
        rec.newHideSpot = {
          depthMeters: Math.round(Math.max(4, -matchingNewHide.y)),
          zoneHint: matchingNewHide.zoneHint,
          craftScore: matchingNewHide.craftScore,
          groupId: group.groupId,
        };
        rec.newHidePlacement = matchingNewHide;
      }
      rec.updatedAtMs = nowMs;
      await saveBanterRecord(rec);

      await saveRevealBottleAtFoundSpot(rec.trenchId, rec.groupId, {
        id: `reveal-${rec.banterId}`,
        seatIndex: rec.seatIndex,
        author: username,
        x: rec.foundAt.x,
        y: rec.foundAt.y,
        z: rec.foundAt.z,
        text: `Moved u/${rec.originalHider}'s ${art.emoji}! "${tauntText}"`,
        createdAtMs: nowMs,
        kind: 'reveal_marker',
        relicKind: rec.relicKind,
        originalHider: rec.originalHider,
        banterId: rec.banterId,
      });

      if (
        !dailyQuotaHit &&
        group &&
        rec.originalHiderUserKey &&
        rec.originalHiderUserKey !== userKey
      ) {
        notifiedUsers.push(rec.originalHider);
        const notifyPostId = postedOnPostId ?? (isRedditPostId(postId) ? postId : null);
        if (notifyPostId) {
          void maybeNotifyHider({
            postId: notifyPostId,
            groupId: group.groupId,
            targetUserKey: rec.originalHiderUserKey,
            senderUsername: username,
            kindTag: `taunt_${rec.banterId}`,
            title: `😈 u/${username} ragebaited your ${art.emoji}!`,
            body: `u/${username} → u/${rec.originalHider}: "${tauntText}"`,
            explicitLinkId:
              postedCommentId ?? (isRedditCommentId(rec.commentId) ? rec.commentId : notifyPostId),
          });
        }
      }
    }

    const banterThreads = await listBanterThreadsForUser({
      postId,
      userKey,
      username,
      safety,
      syncRedditReplies: false,
    });

    const uniqueNotified = Array.from(new Set(notifiedUsers));
    const msg = dailyQuotaHit
      ? `😈 Live on Start Screen! (Daily ${MAX_DAILY_BANTER_PINGS}/${MAX_DAILY_BANTER_PINGS} Reddit comment cap reached — resets tomorrow)`
      : commentPosted && uniqueNotified.length > 0
        ? `😈 Posted to today's thread, live on Start Screen & tagged ${uniqueNotified.map((u) => `u/${u}`).join(', ')}!`
        : commentPosted
          ? `😈 Ragebait commented on today's thread & live on Start Screen!`
          : '😈 Saved to Start Screen (Reddit comment could not post in this mode).';

    return c.json<PostRehideTauntResponse>({
      type: 'rehide-taunt',
      ok: true,
      message: msg,
      commentPosted,
      ...(typeof dailyBanterRemaining === 'number' ? { dailyBanterRemaining } : {}),
      feedBait: savedFeedBait,
      notifiedUsers: uniqueNotified,
      banterThreads,
    });
  } catch (error) {
    console.error('API /banter/taunt error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: error instanceof Error ? error.message : 'Failed to post taunt' },
      500
    );
  }
});

api.post('/banter/reply', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }
  try {
    const body = await c.req.json<SendBanterReplyRequest>();
    const screened = sanitizeAndScreenUserText(body.text ?? '', 180);
    if (!screened.ok) {
      return c.json<SendBanterReplyResponse>(
        {
          type: 'banter-reply',
          ok: false,
          message: screened.reason ?? 'Keep banter playful & reef-friendly!',
          thread: null,
          banterThreads: [],
        },
        400
      );
    }
    const replyText = screened.text;
    if (replyText.length < 2) {
      return c.json<SendBanterReplyResponse>(
        {
          type: 'banter-reply',
          ok: false,
          message: 'Type a quick playful reply (2+ chars)!',
          thread: null,
          banterThreads: [],
        },
        400
      );
    }

    const trench = getTrenchSlotInfo();
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    const safety = await getUserSafetySettings(userKey);

    const rlKey = `tv:banter_rl:${userKey}`;
    const rlCount = await redis.incrBy(rlKey, 1);
    if (rlCount === 1) {
      await redis.expire(rlKey, 60);
    }
    if (rlCount > 4) {
      return c.json<SendBanterReplyResponse>(
        {
          type: 'banter-reply',
          ok: false,
          message: 'Easy diver — wait a few seconds before sending another banter reply!',
          thread: null,
          banterThreads: [],
        },
        429
      );
    }

    const rec = await loadBanterRecord(body.banterId?.trim() ?? '');
    if (!rec) {
      return c.json<SendBanterReplyResponse>(
        {
          type: 'banter-reply',
          ok: false,
          message: 'That reveal thread was not found.',
          thread: null,
          banterThreads: [],
        },
        404
      );
    }

    const isFinder =
      rec.finderUserKey === userKey || rec.finderUsername.toLowerCase() === username.toLowerCase();
    const otherUsername = isFinder ? rec.originalHider : rec.finderUsername;
    const otherUserKey = isFinder ? rec.originalHiderUserKey : rec.finderUserKey;

    let commentPosted = false;
    let replyCommentId: `t1_${string}` | null = null;
    let dailyQuotaHit = false;
    let dailyBanterRemaining: number | undefined;
    const targetPostId = await resolveLatestActivePostId(postId);
    let postedOnPostId: `t3_${string}` | null = targetPostId;
    if (targetPostId && body.postToReddit !== false) {
      const quota = await consumeDailyBanterPingQuota(trench.dateKey, userKey);
      dailyBanterRemaining = quota.remaining;
      if (quota.allowed) {
        const art = ARTIFACT_CATALOG[rec.relicKind];
        const redditBody = `💬 u/${username} → u/${otherUsername} (${art.emoji}): "${replyText}"`;
        const preferredRoot =
          isRedditCommentId(rec.commentId) &&
          (!rec.commentPostId || rec.commentPostId === targetPostId)
            ? rec.commentId
            : null;
        let posted = await postThreadedBanterComment({
          postId: targetPostId,
          groupId: rec.groupId,
          authorUsername: username,
          preferredRootCommentId: preferredRoot,
          commentText: redditBody,
        });
        if (!posted && isRedditPostId(postId) && postId !== targetPostId) {
          postedOnPostId = postId;
          posted = await postThreadedBanterComment({
            postId,
            groupId: rec.groupId,
            authorUsername: username,
            preferredRootCommentId: null,
            commentText: redditBody,
          });
        }
        if (posted) {
          replyCommentId = posted.commentId;
          commentPosted = true;
          if (!rec.commentId || rec.commentPostId !== postedOnPostId) {
            rec.commentId = posted.rootCommentId;
            rec.commentPostId = postedOnPostId;
          }
          if (rec.newHideRelicId) {
            void updateVaultRelicMeta(rec.relicKind, rec.newHideRelicId, {
              rootCommentId: posted.rootCommentId,
            }).catch(() => {});
          }
        }
      } else {
        dailyQuotaHit = true;
      }
    }

    const nowMs = Date.now();
    const newReply: RelicBanterReply = {
      id: replyCommentId ?? `rep-${nowMs}-${Math.floor(Math.random() * 1000)}`,
      author: username,
      text: replyText,
      createdAtMs: nowMs,
      fromReddit: false,
    };
    rec.replies = [...rec.replies.slice(-15), newReply];
    rec.updatedAtMs = nowMs;
    await saveBanterRecord(rec);

    const art = ARTIFACT_CATALOG[rec.relicKind];
    await saveRevealBottleAtFoundSpot(rec.trenchId, rec.groupId, {
      id: `reveal-${rec.banterId}`,
      seatIndex: rec.seatIndex,
      author: username,
      x: rec.foundAt.x,
      y: rec.foundAt.y,
      z: rec.foundAt.z,
      text: `${art.emoji} Banter w/ u/${otherUsername}: "${replyText}"`,
      createdAtMs: nowMs,
      kind: 'reveal_marker',
      relicKind: rec.relicKind,
      originalHider: rec.originalHider,
      banterId: rec.banterId,
    });

    const notifyPostId = postedOnPostId ?? (isRedditPostId(postId) ? postId : null);
    if (!dailyQuotaHit && notifyPostId && otherUserKey && otherUserKey !== userKey) {
      void maybeNotifyHider({
        postId: notifyPostId,
        groupId: rec.groupId,
        targetUserKey: otherUserKey,
        senderUsername: username,
        kindTag: `reply_${rec.banterId}`,
        title: `💬 u/${username} replied to your ${art.emoji} banter!`,
        body: `u/${username} → u/${otherUsername}: "${replyText}"`,
        explicitLinkId:
          replyCommentId ?? (isRedditCommentId(rec.commentId) ? rec.commentId : notifyPostId),
      });
    }

    const banterThreads = await listBanterThreadsForUser({
      postId,
      userKey,
      username,
      safety,
      syncRedditReplies: false,
    });

    return c.json<SendBanterReplyResponse>({
      type: 'banter-reply',
      ok: true,
      message: dailyQuotaHit
        ? `💬 Saved in-game! (Daily ${MAX_DAILY_BANTER_PINGS}/${MAX_DAILY_BANTER_PINGS} Reddit comment cap reached)`
        : commentPosted
          ? `💬 Banter tagged u/${otherUsername} in comments (${dailyBanterRemaining ?? 0}/${MAX_DAILY_BANTER_PINGS} pings left today)`
          : `💬 Banter reply saved in-game for u/${otherUsername}!`,
      commentPosted,
      ...(typeof dailyBanterRemaining === 'number' ? { dailyBanterRemaining } : {}),
      thread: toPublicBanterThread(rec, username),
      banterThreads,
    });
  } catch (error) {
    console.error('API /banter/reply error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: error instanceof Error ? error.message : 'Failed to send reply' },
      500
    );
  }
});

api.post('/banter/hunt', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }
  try {
    const body = await c.req.json<StartBanterHuntRequest>();
    const trench = getTrenchSlotInfo();
    const dive = buildDailyDive(trench.trenchId);
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    const safety = await getUserSafetySettings(userKey);

    const rec = await loadBanterRecord(body.banterId?.trim() ?? '');
    if (!rec || !rec.newHidePlacement) {
      const banterThreads = await listBanterThreadsForUser({
        postId,
        userKey,
        username,
        safety,
        syncRedditReplies: false,
      });
      return c.json<StartBanterHuntResponse>({
        type: 'start-banter-hunt',
        ok: false,
        message: 'That rival has not re-hidden that relic yet — dive into the live reef!',
        activeGroup: null,
        banterThreads,
      });
    }

    const existingActive = await getActiveGroupForUser(trench.trenchId, userKey);
    if (existingActive) {
      await vacateOrSuspendActiveSeat(trench.trenchId, userKey, existingActive);
      await redis.del(`tv:uactive:${trench.trenchId}:${userKey}`);
    }

    const art = ARTIFACT_CATALOG[rec.relicKind];
    const priorityByKind: Partial<Record<ArtifactKind, PersistentRelicRecord>> = {
      [rec.relicKind]: {
        relicId: rec.newHideRelicId ?? `banter-rehide-${rec.banterId}`,
        kind: rec.relicKind,
        seatIndex: rec.seatIndex,
        hiderUserKey: rec.finderUserKey,
        hiderUsername: rec.finderUsername,
        teaseNote: rec.finderTaunt || `Find where I moved your ${art.shortName}!`,
        placement: rec.newHidePlacement,
        trenchId: rec.trenchId,
        sourceGroupId: rec.groupId,
        placedAtMs: rec.updatedAtMs,
        findsCount: 0,
        volleyCount: rec.volleyCount ?? 1,
        ...(rec.commentId ? { rootCommentId: rec.commentId } : {}),
      },
    };

    const effectiveSafety: SafetySettings = { ...safety, quietMode: false };
    const started = await startFreshSeekFirstDive({
      trenchId: trench.trenchId,
      dive,
      userKey,
      username,
      priorityByKind,
      challengeHostUsername: rec.finderUsername,
      challengeNote:
        rec.finderTaunt || `Re-hid your ${art.emoji} ${art.shortName} — find where I tucked it!`,
      nudgeBanterId: rec.banterId,
      nudgeRelicKind: rec.relicKind,
      safety: effectiveSafety,
    });

    const foundSpotBottle: BottleMessage = {
      id: `reveal-${rec.banterId}`,
      seatIndex: rec.seatIndex,
      author: rec.finderUsername,
      x: rec.foundAt.x,
      y: rec.foundAt.y,
      z: rec.foundAt.z,
      text: rec.finderTaunt
        ? `Moved your ${art.emoji} from here! "${rec.finderTaunt}"`
        : `Cracked your ${art.emoji} right here & hid it somewhere new!`,
      createdAtMs: rec.updatedAtMs,
      kind: 'reveal_marker',
      relicKind: rec.relicKind,
      originalHider: rec.originalHider,
      banterId: rec.banterId,
    };
    const [revealBottles, banterThreads] = await Promise.all([
      loadRevealBottlesForTrench(trench.trenchId, effectiveSafety),
      listBanterThreadsForUser({
        postId,
        userKey,
        username,
        safety: effectiveSafety,
        syncRedditReplies: false,
      }),
    ]);

    return c.json<StartBanterHuntResponse>({
      type: 'start-banter-hunt',
      ok: true,
      message: `😈 Hunting u/${rec.finderUsername}'s new ${art.emoji} spot! Your old spot has their reveal bottle.`,
      activeGroup: buildActiveGroupSession(started.group, started.seatIndex, {
        safety: effectiveSafety,
        extraBottles: [foundSpotBottle, ...revealBottles],
      }),
      banterThreads,
    });
  } catch (error) {
    console.error('API /banter/hunt error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: error instanceof Error ? error.message : 'Failed to start hunt' },
      500
    );
  }
});

api.post('/safety/update', async (c) => {
  const { userId } = context;
  try {
    const body = await c.req.json<UpdateSafetyRequest>();
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;

    if (body.action === 'set_quiet') {
      const enabled = Boolean(body.quietMode);
      const safety = await setUserQuietMode(userKey, enabled);
      return c.json<UpdateSafetyResponse>({
        type: 'safety-update',
        ok: true,
        message: enabled
          ? '🧘 Quiet Reef ON — zero player nudges, banter, or bottles. Roam in total peace!'
          : '🌊 Quiet Reef OFF — banter, reveal bottles & challenges are back on!',
        safety,
      });
    }

    if (body.action === 'block_user' && typeof body.username === 'string') {
      const target = body.username.replace(/^u\//i, '').trim();
      const safety = await blockUserForDiver(userKey, username, target);
      return c.json<UpdateSafetyResponse>({
        type: 'safety-update',
        ok: true,
        message: `🚫 Blocked u/${target} — their messages, bottles, nudges & relics are now hidden from you.`,
        safety,
      });
    }

    if (body.action === 'unblock_user' && typeof body.username === 'string') {
      const target = body.username.replace(/^u\//i, '').trim();
      const safety = await unblockUserForDiver(userKey, target);
      return c.json<UpdateSafetyResponse>({
        type: 'safety-update',
        ok: true,
        message: `✓ Unblocked u/${target}.`,
        safety,
      });
    }

    const safety = await getUserSafetySettings(userKey);
    return c.json<UpdateSafetyResponse>({
      type: 'safety-update',
      ok: false,
      message: 'Unknown safety action.',
      safety,
    });
  } catch (error) {
    console.error('API /safety/update error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: error instanceof Error ? error.message : 'Safety update failed' },
      500
    );
  }
});


api.post('/bottle/found-note', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }
  try {
    const body = await c.req.json<SaveFoundBottleNoteRequest>();
    const screened = sanitizeAndScreenUserText(body.text ?? '', 140);
    if (!screened.ok) {
      return c.json<SaveFoundBottleNoteResponse>(
        {
          type: 'found-bottle-note',
          ok: false,
          message: screened.reason ?? 'Keep bottle messages playful & reef-friendly!',
          bottle: null,
          activeGroup: null,
          banterThreads: [],
        },
        400
      );
    }
    const cleanText = screened.text;
    if (cleanText.length < 2) {
      return c.json<SaveFoundBottleNoteResponse>(
        {
          type: 'found-bottle-note',
          ok: false,
          message: 'Write a quick playful note (or tap a preset) for the bottle!',
          bottle: null,
          activeGroup: null,
          banterThreads: [],
        },
        400
      );
    }

    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    const safety = await getUserSafetySettings(userKey);
    const group = await loadGroup(body.groupId);
    if (!group) {
      return c.json<SaveFoundBottleNoteResponse>({
        type: 'found-bottle-note',
        ok: false,
        message: 'Dive session not found.',
        bottle: null,
        activeGroup: null,
        banterThreads: [],
      });
    }

    const mySeatIdx = group.seats.findIndex((s) => s.humanUserKey === userKey);
    if (mySeatIdx < 0) {
      return c.json<SaveFoundBottleNoteResponse>({
        type: 'found-bottle-note',
        ok: false,
        message: 'Not in this dive session.',
        bottle: null,
        activeGroup: null,
        banterThreads: [],
      });
    }
    const mySeat = group.seats[mySeatIdx]!;
    const seatIdx = Math.max(0, Math.min(GROUP_MAX_PLAYERS - 1, Math.round(body.seatIndex)));
    if (!mySeat.foundBottleNotesBySeat) mySeat.foundBottleNotesBySeat = {};
    mySeat.foundBottleNotesBySeat[String(seatIdx)] = cleanText;
    await saveSeatRecord(group.groupId, mySeat);

    const art = getArtifactForSeat(seatIdx);
    const nowMs = Date.now();
    const targetPlacement = mySeat.seekTargets?.find((p) => p.seatIndex === seatIdx);
    const linkedBanterId = mySeat.foundBanterIdsBySeat?.[String(seatIdx)] ?? null;
    const alreadyRehidden = Boolean(mySeat.rehiddenPlacements?.[String(seatIdx)]);
    let savedBottle: BottleMessage | null = null;

    if (linkedBanterId) {
      const rec = await loadBanterRecord(linkedBanterId);
      if (rec) {
        rec.finderTaunt = cleanText;
        rec.updatedAtMs = nowMs;

        // Bottle notes stay strictly IN-GAME (saved on the 3D bottle & vault tease — ZERO Reddit thread spam!)
        if (alreadyRehidden && rec.challengeRaised && rec.newHideRelicId) {
          void updateVaultRelicTease(rec.relicKind, rec.newHideRelicId, cleanText).catch(() => {});
        }

        await saveBanterRecord(rec);
        savedBottle = {
          id: `reveal-${rec.banterId}`,
          seatIndex: seatIdx,
          author: username,
          x: rec.foundAt.x,
          y: rec.foundAt.y,
          z: rec.foundAt.z,
          text: alreadyRehidden
            ? `Moved u/${rec.originalHider}'s ${art.emoji}! "${cleanText}"`
            : `Note for u/${rec.originalHider}: "${cleanText}"`,
          createdAtMs: nowMs,
          kind: 'reveal_marker',
          relicKind: rec.relicKind,
          originalHider: rec.originalHider,
          ...(rec.originalTease ? { originalTease: rec.originalTease } : {}),
          banterId: rec.banterId,
          needsMessage: false,
          challengeRaised: Boolean(rec.challengeRaised),
          volleyCount: rec.volleyCount ?? 1,
        };
        await saveRevealBottleAtFoundSpot(rec.trenchId, group.groupId, savedBottle);
      }
    } else if (targetPlacement) {
      // Sealed note on a default-spot bottle (zero bot/human leak — bottle still seals & carries onto re-hide!)
      const rehidRef = mySeat.rehiddenRelicIds?.find((r) => r.kind === art.id);
      if (rehidRef) {
        void updateVaultRelicTease(rehidRef.kind, rehidRef.relicId, cleanText).catch(() => {});
      }
      savedBottle = {
        id: `spot-${group.groupId}-${seatIdx}`,
        seatIndex: seatIdx,
        author: username,
        x: targetPlacement.x,
        y: Math.min(SURFACE_Y - 1.8, targetPlacement.y + 0.85),
        z: targetPlacement.z,
        text: `${art.emoji} "${cleanText}"`,
        createdAtMs: nowMs,
        kind: 'reveal_marker',
        relicKind: art.id,
        needsMessage: false,
        challengeRaised: alreadyRehidden,
      };
      await saveRevealBottleAtFoundSpot(group.trenchId, group.groupId, savedBottle);
    }

    if (savedBottle) {
      group.bottles = [...group.bottles.filter((b) => b.id !== savedBottle!.id), savedBottle];
    }

    const [revealBottles, banterThreads] = await Promise.all([
      loadRevealBottlesForTrench(group.trenchId, safety),
      listBanterThreadsForUser({
        postId,
        userKey,
        username,
        safety,
        syncRedditReplies: true,
      }),
    ]);

    const msg = alreadyRehidden
      ? `🍾 Bottle sealed & nudge sent! Now see if they can find where you re-hid ${art.emoji}!`
      : `🍾 Bottle sealed! Tap the wiggling ${art.emoji} by your right stick to re-hide it & raise the challenge!`;

    return c.json<SaveFoundBottleNoteResponse>({
      type: 'found-bottle-note',
      ok: true,
      message: msg,
      bottle: savedBottle,
      activeGroup: buildActiveGroupSession(group, mySeatIdx, {
        safety,
        extraBottles: revealBottles,
      }),
      banterThreads,
    });
  } catch (error) {
    console.error('API /bottle/found-note error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: error instanceof Error ? error.message : 'Failed to seal bottle note' },
      500
    );
  }
});

api.post('/group/camo', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId' }, 400);
  }
  try {
    const body = await c.req.json<SaveCamoPropsRequest>();
    const trench = getTrenchSlotInfo();
    const dive = buildDailyDive(trench.trenchId);
    const username = (await reddit.getCurrentUsername()) ?? 'diver';
    const userKey = userId ?? username;
    const safety = await getUserSafetySettings(userKey);
    const group = await loadGroup(body.groupId);
    if (!group) {
      return c.json<SaveCamoPropsResponse>({
        type: 'save-camo-props',
        ok: false,
        message: 'Dive session not found.',
        craftScore: 0,
        activeGroup: null,
      });
    }

    const mySeatIdx = group.seats.findIndex((s) => s.humanUserKey === userKey);
    if (mySeatIdx < 0) {
      return c.json<SaveCamoPropsResponse>({
        type: 'save-camo-props',
        ok: false,
        message: 'Not in this dive session.',
        craftScore: 0,
        activeGroup: null,
      });
    }
    const mySeat = group.seats[mySeatIdx]!;
    const seatIdx = Math.max(0, Math.min(GROUP_MAX_PLAYERS - 1, Math.round(body.seatIndex)));
    const targetPlacement =
      mySeat.rehiddenPlacements?.[String(seatIdx)] ??
      (mySeat.seatIndex === seatIdx && mySeat.placementIsHuman ? mySeat.placement : null);
    if (!targetPlacement) {
      return c.json<SaveCamoPropsResponse>({
        type: 'save-camo-props',
        ok: false,
        message: 'Hide this relic first before piling camouflage around it!',
        craftScore: 0,
        activeGroup: null,
      });
    }
    if (typeof targetPlacement.carrierIndex === 'number') {
      return c.json<SaveCamoPropsResponse>({
        type: 'save-camo-props',
        ok: false,
        message: 'Moving sea-creature hides do not use stationary reef cover!',
        craftScore: targetPlacement.craftScore,
        activeGroup: null,
      });
    }

    const cleaned = sanitizeCamoProps(body.camoProps, targetPlacement);
    const updatedPlacement: ArtifactPlacement = {
      ...targetPlacement,
      camoProps: cleaned,
    };
    updatedPlacement.craftScore = computeHideCraftScore(updatedPlacement, dive);

    if (mySeat.rehiddenPlacements && mySeat.rehiddenPlacements[String(seatIdx)]) {
      mySeat.rehiddenPlacements[String(seatIdx)] = updatedPlacement;
    }
    if (mySeat.placement.seatIndex === seatIdx) {
      mySeat.placement = updatedPlacement;
    }
    await saveSeatRecord(group.groupId, mySeat);

    const art = getArtifactForSeat(seatIdx);
    const vaultRef = mySeat.rehiddenRelicIds?.find((r) => r.kind === art.id);
    if (vaultRef) {
      await updateVaultRelicMeta(art.id, vaultRef.relicId, {
        camoProps: cleaned,
        craftScore: updatedPlacement.craftScore,
      });
    }
    const linkedBanterId = mySeat.foundBanterIdsBySeat?.[String(seatIdx)];
    if (linkedBanterId) {
      const rec = await loadBanterRecord(linkedBanterId);
      if (rec && rec.newHidePlacement && rec.newHideSpot) {
        rec.newHidePlacement = updatedPlacement;
        rec.newHideSpot.craftScore = updatedPlacement.craftScore;
        rec.updatedAtMs = Date.now();
        await saveBanterRecord(rec);
      }
    }

    const revealBottles = await loadRevealBottlesForTrench(group.trenchId, safety);
    return c.json<SaveCamoPropsResponse>({
      type: 'save-camo-props',
      ok: true,
      message: `🪸 Camouflage saved (${cleaned.length}/${MAX_CAMO_PROPS_PER_RELIC} cover props · ${updatedPlacement.craftScore} craft)!`,
      craftScore: updatedPlacement.craftScore,
      activeGroup: buildActiveGroupSession(group, mySeatIdx, {
        safety,
        extraBottles: revealBottles,
      }),
    });
  } catch (error) {
    console.error('API /group/camo error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: error instanceof Error ? error.message : 'Failed to save camouflage' },
      500
    );
  }
});
