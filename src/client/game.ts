import {
  addWebViewModeListener,
  connectRealtime,
  disconnectRealtime,
  getWebViewMode,
  requestExpandedMode,
  showToast,
} from '@devvit/web/client';
import { telemetry } from '@devvit/analytics/client/reddit';
import {
  ARTIFACT_CATALOG,
  ARTIFACT_SLOTS,
  GROUP_MAX_PLAYERS,
  OCEAN_ZONES,
  buildDailyDive,
  computeHideCraftScore,
  generateBotPlacementsForGroup,
  generateGroupName,
  getArtifactForSeat,
  getTrenchSlotInfo,
  type ArtifactKind,
  type ArtifactPlacement,
  type DailyDiveSpec,
} from '../shared/dailyDive';
import {
  buildGroupShareText,
  buildMidDiveShareText,
  calculateGroupScore,
  type GroupScoreBreakdown,
} from '../shared/scoring';
import { buildDivePostcardImage, captureCanvasHighResSnapshot } from './canvasCapture';
import {
  createDefaultHonorsState,
  getHonorDef,
  type DiverHonorsState,
  type RedditHonorId,
} from '../shared/honors';
import type {
  AcceptHuntInviteResponse,
  ActiveGroupSession,
  BottleMessage,
  CounterHuntOpportunity,
  CreateHuntInviteResponse,
  DiverTrenchStats,
  DropBottleResponse,
  EquipFlairResponse,
  HuntInviteSummary,
  JoinGroupResponse,
  LeaderboardEntry,
  OpenGroupSummary,
  OptInNotificationsResponse,
  RankedRivalPeer,
  RateHideResponse,
  ReportFoundResponse,
  ShareCommentResponse,
  StartCounterHuntResponse,
  SubmitHideResponse,
  SyncSeekResponse,
  ThreadCommentsResponse,
  ThreadSquadComment,
  TrenchBountySpot,
  TrenchInitResponse,
} from '../shared/api';
import { selectClosestRankedRivals } from '../shared/huntMatching';
import { OceanAudio } from './oceanAudio';
import { createBubblePlungeCurtain } from './bubbleCurtain';
import type {
  DiveHudTelemetry,
  DiveSimulation,
  PendingHideSubmission,
  SwimInput,
} from './diveSim';
import type { OceanEngine } from './worldBoot';
import type { SplashShowcase3D } from './splashScene3d';

const rawCanvas = document.getElementById('bg');
if (!(rawCanvas instanceof HTMLCanvasElement)) {
  throw new Error('Missing WebGL canvas #bg');
}
const canvas = rawCanvas;

const rawBubbleCurtain = document.getElementById('bubble-curtain-canvas');
const bubbleCurtain = createBubblePlungeCurtain(
  rawBubbleCurtain instanceof HTMLCanvasElement ? rawBubbleCurtain : null
);

// Immediately start biome-matched fine underwater bubbles on frame 0 and prefetch 3D chunk!
const initialModeGuess: 'inline' | 'expanded' = (() => {
  try {
    return getWebViewMode();
  } catch {
    return 'inline';
  }
})();
const bootDivePreview = buildDailyDive(getTrenchSlotInfo().trenchId);
bubbleCurtain.setBiome(bootDivePreview.biome);
// Feed load starts submerged (0ms fade-in -> smooth fade-out); expanded entry fades IN & OUT seamlessly!
bubbleCurtain.plunge(
  initialModeGuess === 'inline' ? 'top' : 'behind-insights',
  initialModeGuess === 'inline' ? 0 : 0.34
);
const prefetchedSplash3dModule =
  initialModeGuess === 'inline' ? import('./splashScene3d') : null;
let prefetchedWorldBootModule: Promise<typeof import('./worldBoot')> | null =
  initialModeGuess === 'expanded' ? import('./worldBoot') : null;

// Splash elements
const inlineSplash = document.getElementById('inline-splash');
const splashMusicBtn = document.getElementById('splash-music-btn');
const splashMuteBtn = document.getElementById('splash-mute-btn');
const splashDiverAvatar = document.getElementById('splash-diver-avatar');
const splashDiverNametag = document.getElementById('splash-diver-nametag');
const glassRelicPin = document.getElementById('glass-relic-pin');
const glassPinTag = document.getElementById('glass-pin-tag');
const splashWaterBadge = document.getElementById('splash-water-badge');
const splashCalloutCard = document.getElementById('splash-callout-card');
const splashPlayerAvatar = document.getElementById('splash-player-avatar');
const splashCalloutText = document.getElementById('splash-callout-text');
const splashTabDay = document.getElementById('splash-tab-day');
const splashTabWeek = document.getElementById('splash-tab-week');
const splashPodium = document.getElementById('splash-podium');
const splashWeeklyHighlight = document.getElementById('splash-weekly-highlight');
const hlChampAvatar = document.getElementById('hl-champ-avatar');
const hlChampText = document.getElementById('hl-champ-text');
const splashStartBtn = document.getElementById('splash-start-btn');
const splashStartLabel = document.getElementById('splash-start-label');

// Dive insights loading overlay elements
const loadingOverlay = document.getElementById('loading-overlay');
const loadingBiomePill = document.getElementById('loading-biome-pill');
const plungeDiverAvatar = document.getElementById('plunge-diver-avatar');
const insightsStatusRow = document.getElementById('insights-status-row');
const loadingStage = document.getElementById('loading-stage');
const insightsArtifacts = document.getElementById('insights-artifacts');
const rawInsightsReadyBtn = document.getElementById('insights-ready-btn');
const insightsReadyBtn =
  rawInsightsReadyBtn instanceof HTMLButtonElement ? rawInsightsReadyBtn : null;
const swipeLookCue = document.getElementById('swipe-look-cue');
const hudTorchSlot = document.getElementById('hud-torch-slot');

// HUD elements
const hudEl = document.getElementById('hud');
const hudSquadPill = document.getElementById('hud-squad-pill');
const squadBtn = document.getElementById('squad-btn');
const lobbyBtn = document.getElementById('lobby-btn');
const helpBtn = document.getElementById('help-btn');
const musicBtn = document.getElementById('music-btn');
const muteBtn = document.getElementById('mute-btn');
const relicSlots = Array.from(document.querySelectorAll<HTMLElement>('.relic-slot'));
const hudDepth = document.getElementById('hud-depth');
const hudLightPill = document.getElementById('hud-light-pill');
const hudTime = document.getElementById('hud-time');
const hudTrenchClock = document.getElementById('hud-trench-clock');
const compassHeadingEl = document.getElementById('compass-heading');
const compassLandmarksEl = document.getElementById('compass-landmarks');
const missionBanner = document.getElementById('mission-banner');
const missionStep = document.getElementById('mission-step');
const missionSub = document.getElementById('mission-sub');
const sonarStrip = document.getElementById('sonar-strip');
const hydrophonePill = document.getElementById('hydrophone-pill');
const calloutEl = document.getElementById('callout');
const bottleToast = document.getElementById('bottle-toast');
const rawHudTipBtn = document.getElementById('hud-tip-btn');
const hudTipBtn = rawHudTipBtn instanceof HTMLButtonElement ? rawHudTipBtn : null;
const controlsToast = document.getElementById('controls-toast');
const crosshairEl = document.getElementById('crosshair');
const reticlePromptEl = document.getElementById('reticle-prompt');

// Touch & Action controls
const stickZone = document.getElementById('stick-zone');
const stickNub = document.getElementById('stick-nub');
const vertStickZone = document.getElementById('vert-stick-zone');
const vertStickNub = document.getElementById('vert-stick-nub');
const actionBtn = document.getElementById('action-btn');
const torchBtn = document.getElementById('torch-btn');
const sonarBtn = document.getElementById('sonar-btn');
const boostBtn = document.getElementById('boost-btn');

// Lobby elements
const lobbyOverlay = document.getElementById('lobby-overlay');
const lobbyTrenchKicker = document.getElementById('lobby-trench-kicker');
const lobbyTitle = document.getElementById('lobby-title');
const lobbyCountdown = document.getElementById('lobby-countdown');
const lobbyViewSquads = document.getElementById('lobby-view-squads');
const lobbyViewInvites = document.getElementById('lobby-view-invites');
const lobbyViewRanks = document.getElementById('lobby-view-ranks');
const lobbyPaneSquads = document.getElementById('lobby-pane-squads');
const lobbyPaneInvites = document.getElementById('lobby-pane-invites');
const lobbyPaneRanks = document.getElementById('lobby-pane-ranks');
const lobbyDesc = document.getElementById('lobby-desc');
const lobbyPassportBar = document.getElementById('lobby-passport-bar');
const lobbyBountyWrap = document.getElementById('lobby-bounty-wrap');
const lobbyBountyList = document.getElementById('lobby-bounty-list');
const rawLobbySearch = document.getElementById('lobby-search-input');
const lobbySearchInput = rawLobbySearch instanceof HTMLInputElement ? rawLobbySearch : null;
const lobbySquadList = document.getElementById('lobby-squad-list');
const lobbyCounterHuntWrap = document.getElementById('lobby-counterhunt-wrap');
const lobbyCounterHuntList = document.getElementById('lobby-counterhunt-list');
const lobbyRivalsChips = document.getElementById('lobby-rivals-chips');
const rawHuntInviteNote = document.getElementById('hunt-invite-note-input');
const huntInviteNoteInput = rawHuntInviteNote instanceof HTMLInputElement ? rawHuntInviteNote : null;
const rawHuntInviteSendBtn = document.getElementById('hunt-invite-send-btn');
const huntInviteSendBtn =
  rawHuntInviteSendBtn instanceof HTMLButtonElement ? rawHuntInviteSendBtn : null;
const rawHuntInvitesRefreshBtn = document.getElementById('hunt-invites-refresh-btn');
const huntInvitesRefreshBtn =
  rawHuntInvitesRefreshBtn instanceof HTMLButtonElement ? rawHuntInvitesRefreshBtn : null;
const lobbyInvitesList = document.getElementById('lobby-invites-list');
const lobbyTabTrench = document.getElementById('lobby-tab-trench');
const lobbyTabCumul = document.getElementById('lobby-tab-cumul');
const lobbyTabWeekly = document.getElementById('lobby-tab-weekly');
const lobbyBoardList = document.getElementById('lobby-board-list');
const lobbyCloseBtn = document.getElementById('lobby-close-btn');
const lobbyDiveBtn = document.getElementById('lobby-dive-btn');

// Squad modal elements
const squadOverlay = document.getElementById('squad-overlay');
const squadModalTitle = document.getElementById('squad-modal-title');
const squadCloseBtn = document.getElementById('squad-close-btn');
const squadDiveBtn = document.getElementById('squad-dive-btn');
const squadMetaBox = document.getElementById('squad-meta-box');
const rawBottleInput = document.getElementById('bottle-input');
const bottleInput = rawBottleInput instanceof HTMLInputElement ? rawBottleInput : null;
const bottleDropBtn = document.getElementById('bottle-drop-btn');
const rawSquadQuip = document.getElementById('squad-quip-input');
const squadQuipInput = rawSquadQuip instanceof HTMLInputElement ? rawSquadQuip : null;
const rawSquadPreview = document.getElementById('squad-media-preview');
const squadMediaPreview =
  rawSquadPreview instanceof HTMLImageElement ? rawSquadPreview : null;
const threadScopeLabel = document.getElementById('thread-scope-label');
const squadPostBtn = document.getElementById('squad-post-btn');
const threadCommentsList = document.getElementById('thread-comments-list');

// Debrief elements
const debriefOverlay = document.getElementById('debrief-overlay');
const debriefMedal = document.getElementById('debrief-medal');
const debriefModeTag = document.getElementById('debrief-mode-tag');
const debriefTitle = document.getElementById('debrief-title');
const debriefScore = document.getElementById('debrief-score');
const debriefBestTag = document.getElementById('debrief-best-tag');
const debriefTip = document.getElementById('debrief-tip');
const debriefBadges = document.getElementById('debrief-badges');
const debriefPassportRow = document.getElementById('debrief-passport-row');
const dSeek = document.getElementById('d-seek');
const dCraft = document.getElementById('d-craft');
const dDefense = document.getElementById('d-defense');
const dTime = document.getElementById('d-time');
const debriefCodex = document.getElementById('debrief-codex');
const debriefTipWrap = document.getElementById('debrief-tip-wrap');
const debriefTipRow = document.getElementById('debrief-tip-row');
const rawDebriefQuip = document.getElementById('debrief-quip-input');
const debriefQuipInput = rawDebriefQuip instanceof HTMLInputElement ? rawDebriefQuip : null;
const rawDebriefPreview = document.getElementById('debrief-media-preview');
const debriefMediaPreview =
  rawDebriefPreview instanceof HTMLImageElement ? rawDebriefPreview : null;
const honorBanner = document.getElementById('honor-banner');
const honorText = document.getElementById('honor-text');
const rawHonorClaim = document.getElementById('honor-claim-btn');
const honorClaimBtn = rawHonorClaim instanceof HTMLButtonElement ? rawHonorClaim : null;
const debriefViewSummary = document.getElementById('debrief-view-summary');
const debriefViewRanks = document.getElementById('debrief-view-ranks');
const debriefPaneSummary = document.getElementById('debrief-pane-summary');
const debriefPaneRanks = document.getElementById('debrief-pane-ranks');
const debriefCounterHuntBanner = document.getElementById('debrief-counterhunt-banner');
const debriefCounterHuntText = document.getElementById('debrief-counterhunt-text');
const debriefCounterHuntBtn = document.getElementById('debrief-counterhunt-btn');
const debriefRivalsChips = document.getElementById('debrief-rivals-chips');
const debriefTabTrench = document.getElementById('debrief-tab-trench');
const debriefTabCumul = document.getElementById('debrief-tab-cumul');
const debriefTabWeekly = document.getElementById('debrief-tab-weekly');
const boardTitle = document.getElementById('board-title');
const boardRank = document.getElementById('board-rank');
const boardList = document.getElementById('board-list');
const nextGroupBtn = document.getElementById('next-group-btn');
const rawDebriefInviteRivalsBtn = document.getElementById('debrief-invite-rivals-btn');
const debriefInviteRivalsBtn =
  rawDebriefInviteRivalsBtn instanceof HTMLButtonElement ? rawDebriefInviteRivalsBtn : null;
const commentBtn = document.getElementById('comment-btn');
const crownAlertBtn = document.getElementById('crown-alert-btn');
const copyBtn = document.getElementById('copy-btn');

let engine: OceanEngine | null = null;
let splash3d: SplashShowcase3D | null = null;
let sharedWebGlRenderer: SplashShowcase3D['renderer'] | undefined;
let splash3dBooting = false;
let splash3dStartMs = 0;
let lastSplashFrameMs = 0;
let splashRafId: number | null = null;

function handleViewportResize(): void {
  const w = Math.max(2, window.innerWidth);
  const h = Math.max(2, window.innerHeight);
  engine?.resize(w, h);
  splash3d?.resize(w, h);
}

window.addEventListener('resize', handleViewportResize);
if (typeof ResizeObserver !== 'undefined') {
  const ro = new ResizeObserver(() => handleViewportResize());
  ro.observe(canvas);
}

canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  if (splash3d) {
    splash3d = null;
    sharedWebGlRenderer = undefined;
    if (splashRafId !== null) {
      cancelAnimationFrame(splashRafId);
      splashRafId = null;
    }
    if (splashDioramaActive) {
      bubbleCurtain.keepAmbient('behind-insights');
    }
  }
});

document.addEventListener('visibilitychange', () => {
  audio.setPageHidden(document.hidden);
  if (document.hidden) {
    if (splashRafId !== null) {
      cancelAnimationFrame(splashRafId);
      splashRafId = null;
    }
  } else if (splashDioramaActive && splash3d && splashRafId === null) {
    lastSplashFrameMs = 0;
    splashRafId = requestAnimationFrame(stepSplash3DLoop);
  }
});

const audio = new OceanAudio();

function syncAudioUi(): void {
  const soundMuted = audio.isMuted();
  const musicMuted = audio.isMusicMuted();
  const musicEffectiveOff = audio.isMusicEffectivelyMuted();

  const soundIcon = soundMuted ? '🔇' : '🔊';
  if (muteBtn) {
    muteBtn.classList.toggle('is-off', soundMuted);
    muteBtn.title = soundMuted
      ? 'All Sound Muted — tap to unmute ocean & music (M)'
      : 'Mute All Sound & Music (M)';
    const icoEl = muteBtn.querySelector('.hud-tile-ico');
    const lblEl = muteBtn.querySelector('.hud-tile-lbl');
    if (icoEl && lblEl) {
      icoEl.textContent = soundIcon;
      lblEl.textContent = soundMuted ? 'MUTED' : 'SOUND';
    } else {
      muteBtn.textContent = soundIcon;
    }
  }
  if (splashMuteBtn) {
    splashMuteBtn.textContent = soundIcon;
    splashMuteBtn.classList.toggle('is-off', soundMuted);
  }

  if (musicBtn) {
    musicBtn.classList.toggle('is-off', musicEffectiveOff);
    musicBtn.title = soundMuted
      ? 'Sound is muted — tap SOUND (M) to hear ocean & music'
      : musicMuted
        ? 'Ocean Music Muted — tap to turn music on (B)'
        : 'Mute Ocean Music only (B)';
    const icoEl = musicBtn.querySelector('.hud-tile-ico');
    const lblEl = musicBtn.querySelector('.hud-tile-lbl');
    if (icoEl && lblEl) {
      icoEl.textContent = soundMuted ? '🔇' : '🎵';
      lblEl.textContent = soundMuted ? 'MUTED' : musicMuted ? 'OFF' : 'MUSIC';
    } else {
      musicBtn.textContent = musicEffectiveOff ? '🔇' : '🎵';
    }
  }
  if (splashMusicBtn) {
    splashMusicBtn.textContent = '🎵';
    splashMusicBtn.classList.toggle('is-off', musicEffectiveOff);
    splashMusicBtn.title = soundMuted
      ? 'Sound is muted — tap 🔊 to hear ocean & music'
      : musicMuted
        ? 'Unmute Ocean Music (B)'
        : 'Mute Ocean Music (B)';
  }
}

function handleToggleSound(): void {
  audio.unlockFromGesture();
  audio.toggleMuted();
  syncAudioUi();
}

function handleToggleMusic(): void {
  audio.unlockFromGesture();
  const nowMusicMuted = audio.toggleMusicMuted();
  syncAudioUi();
  if (!nowMusicMuted && audio.isMuted()) {
    showToast('Sound is muted — tap 🔊 SOUND to hear ocean & music.');
  }
}

syncAudioUi();

let activeDive: DailyDiveSpec = buildDailyDive(getTrenchSlotInfo().trenchId);
let serverClockOffsetMs = 0;
let playerState: DiverTrenchStats = {
  username: 'diver',
  trenchBestScore: null,
  trenchRank: null,
  cumulativeTodayScore: 0,
  allTimeScore: 0,
  groupsCompletedInTrench: 0,
  groupsCompletedToday: 0,
  commentedToday: false,
};
let honorsState: DiverHonorsState = createDefaultHonorsState();
let displayHonorId: RedditHonorId | null = null;
let activeGroup: ActiveGroupSession | null = null;
let openGroups: OpenGroupSummary[] = [];
let trenchBounties: TrenchBountySpot[] = [];
let closestRivals: RankedRivalPeer[] = [];
let huntInvites: HuntInviteSummary[] = [];
let counterHunts: CounterHuntOpportunity[] = [];
let pendingChallengeAfterHide: { groupId: string; note: string } | null = null;
let lobbyViewTab: 'squads' | 'invites' | 'ranks' = 'squads';
let debriefViewTab: 'summary' | 'ranks' = 'summary';
let lastLobbyRefreshMs = 0;
let lobbyRefreshInFlight = false;
let lobbySearchQuery = '';
let splashDioramaActive = false;
let splashRivalsTab: 'day' | 'week' = 'day';
let splashCalloutLines: string[] = [];
let splashCalloutIdx = 0;
let splashCycleTimer: number | null = null;
let trenchLeaderboard: LeaderboardEntry[] = [];
let cumulativeLeaderboard: LeaderboardEntry[] = [];
let weeklyLeaderboard: LeaderboardEntry[] = [];
let activeBoardTab: 'trench' | 'cumulative' | 'weekly' = 'trench';
let offlineMode = false;

let latestShareText = '';
let latestShareGroupId: string | null = null;
let customQuipText = '';
let cachedClueImageDataUrl: string | null = null;
let cachedScenicShotDataUrl: string | null = null;
let cachedPostcardDataUrl: string | null = null;
let postcardPromise: Promise<string | null> | null = null;
let lastKnownFlashlightFound = false;
let latestDebriefMeta: {
  groupId: string;
  groupName: string;
  mySeatIndex: number;
  teammates: string[];
  seekTimeSec: number;
  sonarPingsUsed: number;
  breakdown: GroupScoreBreakdown;
  placementHint: { surfaceType: 'sand' | 'rock' | 'coral' | 'wood'; depthMeters: number; zoneHint: string } | null;
  foundSeatIndices: number[];
  tippedSeatIndices: number[];
} | null = null;
let hudTipSeatIndex: number | null = null;
let hudTipTimer: number | null = null;
let sim: DiveSimulation | null = null;
let connectedChannel: string | null = null;
let threadComments: ThreadSquadComment[] = [];

let gameBootStarted = false;
let worldLoaded = false;
let insightsReady = false;
let insightsDismissed = false;
let loadingFadeTimer: number | null = null;
let totalLookDragPx = 0;
let activeWebViewMode: 'inline' | 'expanded' = initialModeGuess;
let cachedInit: TrenchInitResponse | null = null;
let calloutTimer: number | null = null;
let missionFlashTimer: number | null = null;

// Input state
const keys = new Set<string>();
let stickX = 0;
let stickZ = 0;
let stickAutoBoost = false;
let vertStickY = 0;
let touchBoost = false;
let pendingSonar = false;
let pendingTorch = false;
let lastNotifiedLightPhase: 'sunlit' | 'shadows' | 'dusk' | 'night' = 'sunlit';
let activeStickId: number | null = null;
let stickCenter = { x: 0, y: 0 };
let activeVertStickId: number | null = null;
let vertStickCenter = { x: 0, y: 0 };
let activeLookId: number | null = null;
let lastLookPt = { x: 0, y: 0 };
let downLookPt = { x: 0, y: 0 };
let mouseDragging = false;
let journeyActive = false;

// Local fallback store when testing standalone outside Devvit server
const offlineBotPlacementsByGroup = new Map<string, ArtifactPlacement[]>();
let offlineGroupSeq = 1;

function isRecordObj(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null;
}

function formatTrenchRemaining(endMs: number): string {
  const now = Date.now() + serverClockOffsetMs;
  const remMs = Math.max(0, endMs - now);
  const totalMin = Math.floor(remMs / 60_000);
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

function showCallout(message: string, durationMs = 2600): void {
  if (!calloutEl) return;
  calloutEl.textContent = message;
  calloutEl.classList.remove('hidden');
  if (calloutTimer !== null) {
    window.clearTimeout(calloutTimer);
  }
  calloutTimer = window.setTimeout(() => {
    calloutEl.classList.add('hidden');
  }, durationMs);
}

function setLoadingProgress(pct: number, stage: string): void {
  if (loadingStage) loadingStage.textContent = stage;
  if (!insightsReady && insightsReadyBtn && pct > 0 && pct < 100) {
    insightsReadyBtn.textContent = `⏳ LOADING REEF · ${Math.round(pct)}%`;
  }
}

function ensureOfflineOpenGroups(): void {
  if (openGroups.length >= 4) return;
  while (openGroups.length < 5) {
    const seq = offlineGroupSeq++;
    const gId = `${activeDive.trenchId}-local-g${seq}`;
    const gName = generateGroupName(seq, activeDive.seed);
    offlineBotPlacementsByGroup.set(
      gId,
      generateBotPlacementsForGroup(activeDive, activeDive.seed ^ (seq * 2654435761))
    );
    openGroups.push({
      groupId: gId,
      groupName: gName,
      memberCount: 0,
      maxMembers: GROUP_MAX_PLAYERS,
      memberUsernames: [],
    });
  }
}

const BIOME_PASSPORT_ICONS: ReadonlyArray<{ id: string; emoji: string; name: string }> = [
  { id: 'sunlit_reef', emoji: '🪸', name: 'Sunlit Coral Canyon' },
  { id: 'kelp_cathedral', emoji: '🌿', name: 'Emerald Kelp Cathedral' },
  { id: 'twilight_trench', emoji: '🌌', name: 'Twilight Sapphire Trench' },
  { id: 'biolume_grotto', emoji: '✨', name: 'Violet Biolume Grotto' },
  { id: 'sunken_shoal', emoji: '⛵', name: 'Sunken Galleon Shoal' },
  { id: 'thermal_rift', emoji: '🌋', name: 'Thermal Vent Rift' },
];

function renderPassportInto(el: HTMLElement | null): void {
  if (!el) return;
  const visited = new Set<string>(playerState.visitedBiomes ?? []);
  const streak = playerState.currentStreakDays ?? 0;
  el.innerHTML = '';

  const lbl = document.createElement('span');
  lbl.textContent =
    streak >= 1
      ? `🔥 ${streak}D STREAK · PASSPORT ${visited.size}/${OCEAN_ZONES.length}`
      : `🧭 BIOME PASSPORT ${visited.size}/${OCEAN_ZONES.length}`;

  const dots = document.createElement('span');
  dots.className = 'passport-dots';
  for (const b of BIOME_PASSPORT_ICONS) {
    const d = document.createElement('span');
    d.className = `passport-dot ${visited.has(b.id) ? 'done' : ''}`;
    d.textContent = b.emoji;
    d.title = `${b.name}${visited.has(b.id) ? ' ✓' : ''}`;
    dots.appendChild(d);
  }

  el.append(lbl, dots);
  el.classList.remove('hidden');
}

function buildFallbackSnooSvg(seedName: string): string {
  const palettes = [
    ['#ff6b35', '#fef08a'],
    ['#38bdf8', '#a5f3fc'],
    ['#f472b6', '#fbcfe8'],
    ['#34d399', '#a7f3d0'],
    ['#fbbf24', '#fde68a'],
    ['#a78bfa', '#ddd6fe'],
  ] as const;
  let hash = 0;
  for (let i = 0; i < seedName.length; i++) {
    hash = (hash * 31 + seedName.charCodeAt(i)) >>> 0;
  }
  const [accent, glow] = palettes[hash % palettes.length]!;
  return `<svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
    <defs><linearGradient id="snBg${hash % 97}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0c4a6e"/><stop offset="100%" stop-color="#041929"/></linearGradient></defs>
    <rect width="64" height="64" rx="32" fill="url(#snBg${hash % 97})"/>
    <path d="M32 22 L38 11 L46 13" fill="none" stroke="${glow}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="48" cy="13.5" r="3.4" fill="${accent}"/>
    <circle cx="17" cy="36" r="5" fill="#f8fafc"/>
    <circle cx="47" cy="36" r="5" fill="#f8fafc"/>
    <ellipse cx="32" cy="38" rx="16.5" ry="13.5" fill="#f8fafc"/>
    <rect x="20" y="31" width="24" height="10.5" rx="5.2" fill="#082f49" stroke="${accent}" stroke-width="2"/>
    <circle cx="26.5" cy="36.2" r="2.6" fill="${accent}"/>
    <circle cx="37.5" cy="36.2" r="2.6" fill="${accent}"/>
    <path d="M26 44.5 Q32 48.5 38 44.5" fill="none" stroke="#0f172a" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`;
}

function renderSnooAvatarInto(
  container: HTMLElement | null,
  snoovatarUrl: string | null | undefined,
  username: string
): void {
  if (!container) return;
  container.innerHTML = '';
  if (snoovatarUrl && snoovatarUrl.trim().length > 0) {
    const img = document.createElement('img');
    img.src = snoovatarUrl.trim();
    img.alt = `u/${username}`;
    img.loading = 'eager';
    img.addEventListener('error', () => {
      container.innerHTML = buildFallbackSnooSvg(username);
    });
    container.appendChild(img);
    return;
  }
  container.innerHTML = buildFallbackSnooSvg(username);
}

function stopSplashCycles(): void {
  if (splashCycleTimer !== null) {
    window.clearInterval(splashCycleTimer);
    splashCycleTimer = null;
  }
}

function startSplashCycles(): void {
  stopSplashCycles();
  splashCycleTimer = window.setInterval(() => {
    if (!splashDioramaActive || document.hidden) return;
    if (splashCalloutLines.length > 1 && splashCalloutText) {
      splashCalloutIdx = (splashCalloutIdx + 1) % splashCalloutLines.length;
      splashCalloutText.classList.add('swapping');
      window.setTimeout(() => {
        if (splashCalloutText) {
          splashCalloutText.textContent = splashCalloutLines[splashCalloutIdx] ?? '';
          splashCalloutText.classList.remove('swapping');
        }
      }, 240);
    }
  }, 5200);
}

function stepSplash3DLoop(nowMs: number): void {
  splashRafId = null;
  if (!splashDioramaActive || !splash3d || document.hidden) return;

  // Throttle inline splash to ~30fps so mobile Reddit feeds stay buttery-smooth & never freeze
  if (lastSplashFrameMs > 0 && nowMs - lastSplashFrameMs < 32) {
    splashRafId = requestAnimationFrame(stepSplash3DLoop);
    return;
  }
  lastSplashFrameMs = nowMs;

  if (splash3dStartMs === 0) splash3dStartMs = nowMs;
  const elapsedSec = (nowMs - splash3dStartMs) * 0.001;
  const beat = splash3d.stepAndRender(elapsedSec);

  if (glassRelicPin && glassPinTag) {
    glassRelicPin.style.left = `${beat.pinXPct.toFixed(1)}%`;
    glassRelicPin.style.top = `${beat.pinYPct.toFixed(1)}%`;
    glassRelicPin.style.opacity = beat.pinVisible ? '1' : '0';
    glassRelicPin.classList.toggle('phase-sonar', beat.phase === 'sonar_reveal');

    if (beat.phase === 'hide_preview') {
      glassPinTag.textContent = '📍 HIDE ⛵';
    } else if (beat.phase === 'hide_locked') {
      glassPinTag.textContent = '🤫 HIDDEN';
    } else if (beat.phase === 'seek_scan') {
      glassPinTag.textContent = '👀 FIND 🗿';
    } else {
      glassPinTag.textContent = '📡 SONAR HIT!';
    }
  }

  splashRafId = requestAnimationFrame(stepSplash3DLoop);
}

async function bootSplash3D(): Promise<void> {
  if (splash3d || splash3dBooting || sim) return;
  splash3dBooting = true;
  try {
    const { createSplashShowcase3D } = await (prefetchedSplash3dModule ?? import('./splashScene3d'));
    if (!splashDioramaActive || sim) return;
    splash3d = createSplashShowcase3D({
      canvas,
      dive: activeDive,
      ...(sharedWebGlRenderer ? { existingRenderer: sharedWebGlRenderer } : {}),
    });
    sharedWebGlRenderer = splash3d.renderer;
    splash3dStartMs = performance.now();
    lastSplashFrameMs = 0;
    // Render frame 0 underneath, then smoothly lift the Dive-Splash Bubble Curtain upward!
    splash3d.stepAndRender(0);
    inlineSplash?.classList.remove('fallback-2d');
    if (!document.hidden) {
      splashRafId = requestAnimationFrame(stepSplash3DLoop);
    }
    bubbleCurtain.clear(0.92);
    // Gently prefetch the full 3D world chunk on idle while the welcome reef animates
    if (!prefetchedWorldBootModule) {
      window.setTimeout(() => {
        if (!prefetchedWorldBootModule && !sim) {
          prefetchedWorldBootModule = import('./worldBoot');
        }
      }, 900);
    }
  } catch (err) {
    console.warn('3D splash preview unavailable, keeping calm deep-water bubbles:', err);
    bubbleCurtain.keepAmbient('behind-insights');
  } finally {
    splash3dBooting = false;
  }
}

function startSplashDiorama(): void {
  if (splashDioramaActive) return;
  splashDioramaActive = true;
  startSplashCycles();
  if (splash3d) {
    inlineSplash?.classList.remove('fallback-2d');
    lastSplashFrameMs = 0;
    if (!document.hidden && splashRafId === null) {
      splashRafId = requestAnimationFrame(stepSplash3DLoop);
    }
    bubbleCurtain.clear(0.65);
  } else if (!sim) {
    bubbleCurtain.plunge('top');
    void bootSplash3D();
  }
}

function pauseSplashLoopOnly(): void {
  splashDioramaActive = false;
  stopSplashCycles();
  if (splashRafId !== null) {
    cancelAnimationFrame(splashRafId);
    splashRafId = null;
  }
  lastSplashFrameMs = 0;
}

function stopSplashDiorama(): void {
  pauseSplashLoopOnly();
  if (splash3d) {
    sharedWebGlRenderer = splash3d.renderer;
    splash3d.disposeSceneOnly();
    splash3d = null;
  }
}

function getActionableDirectInvites(): HuntInviteSummary[] {
  const meLower = playerState.username.toLowerCase();
  return huntInvites.filter(
    (inv) =>
      !inv.isMine &&
      (inv.status === 'open' || inv.status === 'full') &&
      inv.groupId !== activeGroup?.groupId &&
      inv.invitedUsernames.some((u) => u.toLowerCase() === meLower)
  );
}

function getActionableOpenInvites(): HuntInviteSummary[] {
  return huntInvites.filter(
    (inv) =>
      !inv.isMine &&
      (inv.status === 'open' || inv.status === 'full') &&
      inv.groupId !== activeGroup?.groupId
  );
}

function getActionableCounterHunts(): CounterHuntOpportunity[] {
  return counterHunts.filter(
    (ch) =>
      ch.newHiders.length > 0 &&
      !(activeGroup?.isCounterHunt && activeGroup.groupId === ch.groupId)
  );
}

function getTargetHiderForSeat(
  group: ActiveGroupSession | null,
  seatIndex: number
): { label: string; isHuman: boolean; source: 'squadmate' | 'trench_pool' | 'bot' } {
  const h = group?.targetHiders?.find((x) => x.seatIndex === seatIndex);
  if (h && h.hiderUsername) {
    return {
      label: h.source === 'squadmate' ? `squadmate u/${h.hiderUsername}` : `u/${h.hiderUsername}`,
      isHuman: true,
      source: h.source,
    };
  }
  return { label: 'Reef Bot', isHuman: false, source: 'bot' };
}

function syncIncomingInviteBadge(): void {
  const chCount = getActionableCounterHunts().length;
  const directCount = getActionableDirectInvites().length;
  const anyOpenCount = getActionableOpenInvites().length;
  const urgentCount = chCount + directCount;
  if (lobbyBtn) {
    lobbyBtn.classList.toggle('has-invite', urgentCount > 0);
    const icoEl = lobbyBtn.querySelector('.hud-tile-ico');
    const lblEl = lobbyBtn.querySelector('.hud-tile-lbl');
    if (icoEl && lblEl) {
      if (chCount > 0) {
        icoEl.textContent = '⚔️';
        lblEl.textContent = chCount > 1 ? `HUNT (${chCount})` : 'HUNT!';
      } else if (directCount > 0) {
        icoEl.textContent = '🤝';
        lblEl.textContent = directCount > 1 ? `CHAL (${directCount})` : 'CHALLENGE!';
      } else {
        icoEl.textContent = '🏆';
        lblEl.textContent = 'RANKS';
      }
    }
    lobbyBtn.title =
      chCount > 0
        ? `${chCount} Counter-Hunt${chCount === 1 ? '' : 's'} ready — friends hid back!`
        : directCount > 0
          ? `${directCount} live Rival Challenge${directCount === 1 ? '' : 's'} waiting for you!`
          : anyOpenCount > 0
            ? `Squads, ${anyOpenCount} Live Challenge${anyOpenCount === 1 ? '' : 's'} & Leaderboards`
            : 'Squads, Challenges & Leaderboards';
  }
  if (lobbyViewInvites) {
    const badgeCount = chCount + (directCount > 0 ? directCount : anyOpenCount);
    lobbyViewInvites.textContent =
      badgeCount > 0 ? `🤝 CHALLENGES (${badgeCount})` : '🤝 CHALLENGES';
  }
}

function applyInitResponse(raw: TrenchInitResponse): void {
  serverClockOffsetMs = raw.serverNowMs - Date.now();
  activeDive = raw.dive;
  bubbleCurtain.setBiome(activeDive.biome);
  playerState = raw.player;
  honorsState = raw.honors;
  activeGroup = raw.activeGroup;
  openGroups = raw.openGroups;
  trenchBounties = raw.bounties ?? [];
  closestRivals = raw.closestRivals ?? [];
  huntInvites = raw.huntInvites ?? [];
  counterHunts = raw.counterHunts ?? [];
  trenchLeaderboard = raw.trenchLeaderboard;
  cumulativeLeaderboard = raw.cumulativeLeaderboard;
  weeklyLeaderboard = raw.weeklyLeaderboard ?? [];
  syncIncomingInviteBadge();
}

function getEffectiveClosestRivals(): RankedRivalPeer[] {
  if (closestRivals.length > 0) return closestRivals;
  const fallbackLadder =
    trenchLeaderboard.length > 0
      ? trenchLeaderboard
      : cumulativeLeaderboard.length > 0
        ? cumulativeLeaderboard
        : weeklyLeaderboard;
  if (fallbackLadder.length === 0) return [];
  return selectClosestRankedRivals(
    fallbackLadder.map((e) => ({
      username: e.username,
      score: e.score,
      medal: e.medal,
      snoovatarUrl: e.snoovatarUrl ?? null,
    })),
    playerState.username,
    3
  ).rivals;
}

function renderClosestRivalsInto(container: HTMLElement | null): void {
  if (!container) return;
  const peers = getEffectiveClosestRivals();
  container.innerHTML = '';
  if (peers.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'rival-peer-chip';
    empty.style.gridColumn = '1 / -1';
    empty.innerHTML =
      '<span class="rival-peer-rank">4-DIVER MATCHING</span><span class="rival-peer-score">More divers are joining this 4h trench — you can still post an open squad invite!</span>';
    container.appendChild(empty);
    return;
  }
  for (const peer of peers) {
    const chip = document.createElement('div');
    chip.className = 'rival-peer-chip';
    const deltaLabel =
      peer.rankDelta === 0
        ? 'SAME TIER'
        : peer.rankDelta > 0
          ? `▲ ${peer.rankDelta} ABOVE`
          : `▼ ${Math.abs(peer.rankDelta)} BELOW`;
    const rankEl = document.createElement('span');
    rankEl.className = 'rival-peer-rank';
    rankEl.textContent = `#${peer.rank} · ${deltaLabel}`;
    const nameEl = document.createElement('span');
    nameEl.className = 'rival-peer-name';
    nameEl.textContent = `u/${peer.username}`;
    const scoreEl = document.createElement('span');
    scoreEl.className = 'rival-peer-score';
    scoreEl.textContent = `${peer.medal} · ${peer.score.toLocaleString()}`;
    chip.append(rankEl, nameEl, scoreEl);
    container.appendChild(chip);
  }
}

function syncLobbyViewTabs(): void {
  lobbyViewSquads?.classList.toggle('active', lobbyViewTab === 'squads');
  lobbyViewInvites?.classList.toggle('active', lobbyViewTab === 'invites');
  lobbyViewRanks?.classList.toggle('active', lobbyViewTab === 'ranks');
  lobbyPaneSquads?.classList.toggle('hidden', lobbyViewTab !== 'squads');
  lobbyPaneInvites?.classList.toggle('hidden', lobbyViewTab !== 'invites');
  lobbyPaneRanks?.classList.toggle('hidden', lobbyViewTab !== 'ranks');
  const scrollBody = lobbyOverlay?.querySelector<HTMLElement>('.panel-scroll-body');
  if (scrollBody) scrollBody.scrollTop = 0;
}

function syncDebriefViewTabs(): void {
  debriefViewSummary?.classList.toggle('active', debriefViewTab === 'summary');
  debriefViewRanks?.classList.toggle('active', debriefViewTab === 'ranks');
  debriefPaneSummary?.classList.toggle('hidden', debriefViewTab !== 'summary');
  debriefPaneRanks?.classList.toggle('hidden', debriefViewTab !== 'ranks');
  const scrollBody = debriefOverlay?.querySelector<HTMLElement>('.panel-scroll-body');
  if (scrollBody) scrollBody.scrollTop = 0;
}

function renderLobbyInvitesSection(): void {
  renderClosestRivalsInto(lobbyRivalsChips);
  syncIncomingInviteBadge();

  const meLower = playerState.username.toLowerCase();

  // 1. Living Squad Counter-Hunts (when later friends hid real relics in a squad you already finished!)
  const activeCounterHunts = getActionableCounterHunts();
  if (lobbyCounterHuntWrap && lobbyCounterHuntList) {
    if (activeCounterHunts.length > 0) {
      lobbyCounterHuntList.innerHTML = '';
      for (const ch of activeCounterHunts) {
        const card = document.createElement('div');
        card.className = 'counterhunt-card';

        const meta = document.createElement('div');
        meta.className = 'invite-meta';

        const title = document.createElement('div');
        title.className = 'invite-title';
        const cnt = ch.newHiders.length;
        title.textContent = `⚔️ ${ch.groupName} · ${cnt} New Rival Hide${cnt === 1 ? '' : 's'}`;

        const sub = document.createElement('div');
        sub.className = 'invite-sub';
        const hiderDesc = ch.newHiders
          .map((nh) => {
            const art = ARTIFACT_CATALOG[nh.kind];
            return `u/${nh.username} hid ${art.emoji} ${art.shortName} (~${nh.depthMeters}m)`;
          })
          .join(' · ');
        sub.textContent = `${hiderDesc} — hunt for +350 bonus!`;

        meta.append(title, sub);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'counterhunt-btn';
        btn.textContent = cnt > 1 ? `⚔️ HUNT ${cnt} NEW` : '⚔️ HUNT NOW';
        btn.addEventListener('click', () => {
          void handleStartCounterHunt(ch.groupId);
        });

        card.append(meta, btn);
        lobbyCounterHuntList.appendChild(card);
      }
      lobbyCounterHuntWrap.classList.remove('hidden');
    } else {
      lobbyCounterHuntWrap.classList.add('hidden');
    }
  }

  // 2. Crystal-clear Hide-First CTA label so players always know whether their real hide is already ready!
  if (huntInviteSendBtn) {
    const peersCount = getEffectiveClosestRivals().length;
    const hasReadyHide = Boolean(
      (activeGroup && activeGroup.myPlacement !== null && activeGroup.openSeatsCount > 0) ||
        (!activeGroup && latestDebriefMeta?.groupId)
    );
    huntInviteSendBtn.disabled = false;
    if (!hasReadyHide) {
      huntInviteSendBtn.textContent = '📍 HIDE 1ST → CHALLENGE';
    } else {
      huntInviteSendBtn.textContent =
        peersCount > 0 ? `📣 CHALLENGE ${peersCount} & POST` : '📣 POST CHALLENGE';
    }
  }

  if (!lobbyInvitesList) return;
  lobbyInvitesList.innerHTML = '';

  if (huntInvites.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'lobby-desc';
    empty.textContent =
      'No active rival challenges in this 4h trench yet — hide your relic and tap CHALLENGE above to dare your 3 closest rivals!';
    lobbyInvitesList.appendChild(empty);
    return;
  }

  for (const inv of huntInvites) {
    const isDirectToMe =
      !inv.isMine && inv.invitedUsernames.some((u) => u.toLowerCase() === meLower);
    const card = document.createElement('div');
    card.className = `invite-card${isDirectToMe ? ' direct-to-me' : ''}`;

    const meta = document.createElement('div');
    meta.className = 'invite-meta';

    const title = document.createElement('div');
    title.className = 'invite-title';
    const hostRankTag =
      inv.inviterRankAtInvite !== null ? ` (#${inv.inviterRankAtInvite})` : '';
    const hostArt = inv.hostArtifactKind ? ARTIFACT_CATALOG[inv.hostArtifactKind] : null;
    const relicTag =
      inv.hostHasHidden && hostArt ? ` · hid ${hostArt.emoji} ${hostArt.shortName}` : '';
    title.textContent = `u/${inv.inviterUsername}${hostRankTag}${relicTag}`;

    const sub = document.createElement('div');
    sub.className = 'invite-sub';
    const seatsTxt = `${inv.groupName} (${inv.joinedUsernames.length}/${GROUP_MAX_PLAYERS})`;
    const taggedTxt =
      inv.invitedUsernames.length > 0
        ? `Rivals: ${inv.invitedUsernames.map((u) => `u/${u}`).join(', ')}`
        : 'Open 4-diver challenge';
    sub.textContent = inv.note
      ? `"${inv.note}" · ${seatsTxt} · ${taggedTxt}`
      : `${seatsTxt} · ${taggedTxt}`;

    meta.append(title, sub);

    if (inv.rankShifted && inv.rankShiftLabel) {
      const drift = document.createElement('span');
      drift.className = 'invite-drift-pill';
      drift.textContent = `↕ ${inv.rankShiftLabel}`;
      meta.appendChild(drift);
    }

    const actionBtnEl = document.createElement('button');
    actionBtnEl.type = 'button';
    actionBtnEl.className = 'invite-accept-btn';

    if (inv.status === 'joined') {
      actionBtnEl.textContent = '▶ RESUME';
      actionBtnEl.addEventListener('click', () => {
        if (activeGroup && activeGroup.groupId === inv.groupId) {
          closeAllOverlays();
        } else {
          void handleAcceptHuntInvite(inv.inviteId);
        }
      });
    } else if (inv.isMine && inv.status === 'open') {
      actionBtnEl.textContent = `✓ LIVE (${inv.seatsOpen} OPEN)`;
      actionBtnEl.addEventListener('click', () => {
        if (activeGroup && activeGroup.groupId === inv.groupId) {
          closeAllOverlays();
        } else {
          showToast('Your real hide is live — you will get a ⚔️ Counter-Hunt alert as soon as rivals hide back!');
        }
      });
    } else if (inv.status === 'open') {
      actionBtnEl.textContent = '🤝 ACCEPT & HUNT';
      actionBtnEl.addEventListener('click', () => {
        void handleAcceptHuntInvite(inv.inviteId);
      });
    } else if (inv.status === 'full') {
      actionBtnEl.classList.add('overflow-btn');
      actionBtnEl.textContent = '⚡ REMATCH';
      actionBtnEl.title =
        'Original 4/4 squad filled — launches an instant fresh rematch hunt against the host!';
      actionBtnEl.addEventListener('click', () => {
        void handleAcceptHuntInvite(inv.inviteId);
      });
    } else {
      actionBtnEl.disabled = true;
      actionBtnEl.textContent = inv.status === 'completed' ? '✓ DONE' : '⏳ ENDED';
    }

    card.append(meta, actionBtnEl);
    lobbyInvitesList.appendChild(card);
  }
}

function buildPersonalizedRagebaitHooks(params: {
  username: string;
  dailyLeader: LeaderboardEntry | null;
  weeklyLeader: LeaderboardEntry | null;
  topBounty: TrenchBountySpot | null;
  hotSquad: OpenGroupSummary | null;
  playerRank: number | null;
  playerBest: number | null;
}): string[] {
  const { username, dailyLeader, weeklyLeader, topBounty, hotSquad, playerRank, playerBest } =
    params;
  const tag = username && username !== 'diver' ? `u/${username}` : 'Diver';
  const lines: string[] = [];

  if (dailyLeader && dailyLeader.username !== username) {
    if (playerRank && playerRank > 1 && playerBest !== null) {
      const gap = Math.max(1, dailyLeader.score - playerBest);
      lines.push(`${tag}, ${gap.toLocaleString()} pts off #1 — beat u/${dailyLeader.username} 🔥`);
    }
    lines.push(`${tag}, u/${dailyLeader.username} bet you miss their relic 👀`);
  } else if (dailyLeader && dailyLeader.username === username) {
    lines.push(`👑 ${tag} holds #1 — defend your hiding spot!`);
  }

  if (topBounty && topBounty.hiderUsername !== username) {
    const art = ARTIFACT_CATALOG[topBounty.kind];
    lines.push(`🚨 0 found u/${topBounty.hiderUsername}'s ${art.emoji} (+400) 💀`);
  }

  if (weeklyLeader && weeklyLeader.username !== username) {
    lines.push(`${tag}, steal Weekly #1 from u/${weeklyLeader.username} 🏆`);
  }

  if (hotSquad && hotSquad.memberCount >= 2) {
    lines.push(`🔥 ${hotSquad.memberCount}/4 divers waiting — hide 1, find 3!`);
  }

  lines.push(`${tag}, hide 1 relic they miss · find 3 they hid 👀`);
  lines.push(`${tag}, bet you swim right past their boat ⛵💀`);

  return lines;
}

function renderSplashRivalsStrip(): void {
  if (!splashPodium) return;
  splashTabDay?.classList.toggle('active', splashRivalsTab === 'day');
  splashTabWeek?.classList.toggle('active', splashRivalsTab === 'week');

  const dayBoard = cumulativeLeaderboard.length > 0 ? cumulativeLeaderboard : trenchLeaderboard;
  const weekBoard = weeklyLeaderboard.length > 0 ? weeklyLeaderboard : dayBoard;
  const source = splashRivalsTab === 'week' ? weekBoard : dayBoard;

  splashPodium.innerHTML = '';
  const top3 = source.slice(0, 3);
  if (top3.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'lb-empty-note';
    empty.textContent =
      splashRivalsTab === 'week'
        ? 'Weekly board open — claim #1!'
        : 'Today’s board open — claim #1!';
    splashPodium.appendChild(empty);
  } else {
    for (const entry of top3) {
      const chip = document.createElement('div');
      chip.className = `rival-chip ${entry.username === playerState.username ? 'is-me' : ''}`;

      const avWrap = document.createElement('div');
      avWrap.className = 'rival-chip-avatar';
      renderSnooAvatarInto(avWrap, entry.snoovatarUrl, entry.username);

      const meta = document.createElement('div');
      meta.className = 'rival-chip-meta';

      const nameEl = document.createElement('span');
      nameEl.className = 'rival-chip-name';
      nameEl.textContent = `#${entry.rank} u/${entry.username}`;

      const scoreEl = document.createElement('span');
      scoreEl.className = 'rival-chip-score';
      scoreEl.textContent = `${entry.medal} · ${entry.score.toLocaleString()}`;

      meta.append(nameEl, scoreEl);
      chip.append(avWrap, meta);
      splashPodium.appendChild(chip);
    }
  }

  // Highlight bar always spotlights the companion Weekly #1 (or Today #1 when viewing Weekly)
  if (hlChampAvatar && hlChampText) {
    const spotlight = splashRivalsTab === 'day' ? weekBoard[0] ?? null : dayBoard[0] ?? null;
    if (splashRivalsTab === 'day') {
      if (spotlight) {
        renderSnooAvatarInto(hlChampAvatar, spotlight.snoovatarUrl, spotlight.username);
        hlChampText.textContent = `⭐ Weekly #1 · u/${spotlight.username} (${spotlight.score.toLocaleString()})`;
      } else {
        renderSnooAvatarInto(hlChampAvatar, honorsState.snoovatarUrl, playerState.username);
        hlChampText.textContent = '⭐ Weekly #1 · Claim the throne';
      }
    } else if (spotlight) {
      renderSnooAvatarInto(hlChampAvatar, spotlight.snoovatarUrl, spotlight.username);
      hlChampText.textContent = `👑 Today #1 · u/${spotlight.username} (${spotlight.score.toLocaleString()})`;
    } else {
      renderSnooAvatarInto(hlChampAvatar, honorsState.snoovatarUrl, playerState.username);
      hlChampText.textContent = '👑 Today #1 · Open throne';
    }
  }
}

function renderSplashIdentityAndHooks(params: {
  dive: DailyDiveSpec;
  player: DiverTrenchStats;
  snoovatarUrl: string | null;
  trenchBoard: LeaderboardEntry[];
  dailyBoard: LeaderboardEntry[];
  weekBoard: LeaderboardEntry[];
  bounties: TrenchBountySpot[];
  groups: OpenGroupSummary[];
}): void {
  const { dive, player, snoovatarUrl, trenchBoard, dailyBoard, weekBoard, bounties, groups } =
    params;

  const displayName =
    player.username && player.username !== 'diver' ? `u/${player.username}` : 'diver';

  // 1. Player's original Reddit character in the swimming scuba diver + callout + plunge
  renderSnooAvatarInto(splashDiverAvatar, snoovatarUrl, player.username);
  renderSnooAvatarInto(splashPlayerAvatar, snoovatarUrl, player.username);
  renderSnooAvatarInto(plungeDiverAvatar, snoovatarUrl, player.username);
  if (splashDiverNametag) {
    splashDiverNametag.textContent = displayName;
  }

  // 2. Compact trench timer beside brand logo
  if (splashWaterBadge) {
    splashWaterBadge.textContent = `⏳ ${formatTrenchRemaining(dive.endMs)}`;
  }

  // 3. Concise 1-line personalized Reddit callout
  const dailyLeader = dailyBoard[0] ?? trenchBoard[0] ?? null;
  const weeklyLeader = weekBoard[0] ?? dailyLeader ?? null;
  const topBounty = bounties[0] ?? null;
  const hotSquad = [...groups].sort((a, b) => b.memberCount - a.memberCount)[0] ?? null;

  splashCalloutLines = buildPersonalizedRagebaitHooks({
    username: player.username,
    dailyLeader,
    weeklyLeader,
    topBounty,
    hotSquad,
    playerRank: player.trenchRank,
    playerBest: player.trenchBestScore,
  });
  const topCounterHunt = getActionableCounterHunts()[0] ?? null;
  const directSplashInvite = getActionableDirectInvites()[0] ?? null;
  const openSplashInvite = directSplashInvite ?? getActionableOpenInvites()[0] ?? null;
  if (topCounterHunt && topCounterHunt.newHiders[0]) {
    const firstHider = topCounterHunt.newHiders[0];
    splashCalloutLines.unshift(
      `⚔️ u/${firstHider.username} hid back in ${topCounterHunt.groupName} — Counter-Hunt ready!`
    );
  } else if (directSplashInvite) {
    splashCalloutLines.unshift(
      `🤝 u/${directSplashInvite.inviterUsername} challenged you in ${directSplashInvite.groupName}!`
    );
  } else if (openSplashInvite) {
    splashCalloutLines.unshift(
      `🤝 u/${openSplashInvite.inviterUsername} posted a 4-diver hide challenge (${openSplashInvite.groupName})!`
    );
  }
  splashCalloutIdx = 0;
  if (splashCalloutText && splashCalloutLines[0]) {
    splashCalloutText.textContent = splashCalloutLines[0];
  }

  // 4. Explicit Leaderboard (Today / Weekly) + Weekly Highlight bar
  renderSplashRivalsStrip();

  // 5. Crisp Start CTA label (prioritizes Counter-Hunts & direct challenges!)
  if (splashStartLabel) {
    if (topCounterHunt && topCounterHunt.newHiders[0]) {
      const hName =
        topCounterHunt.newHiders[0].username.length <= 12
          ? `u/${topCounterHunt.newHiders[0].username}`
          : 'RIVAL';
      splashStartLabel.textContent = `⚔️ COUNTER-HUNT ${hName}`;
    } else if (directSplashInvite) {
      const hostShort =
        directSplashInvite.inviterUsername.length <= 13
          ? `u/${directSplashInvite.inviterUsername}`
          : 'RIVAL';
      splashStartLabel.textContent = `🤝 JOIN ${hostShort}'S HUNT`;
    } else if (dailyLeader && dailyLeader.username !== player.username && dailyLeader.username.length <= 14) {
      splashStartLabel.textContent = `🤿 BEAT u/${dailyLeader.username}`;
    } else {
      splashStartLabel.textContent = '🌊 ENTER THE REEF';
    }
  }
}

function renderInlineSplash(raw: TrenchInitResponse): void {
  renderSplashIdentityAndHooks({
    dive: raw.dive,
    player: raw.player,
    snoovatarUrl: raw.honors.snoovatarUrl,
    trenchBoard: raw.trenchLeaderboard,
    dailyBoard: raw.cumulativeLeaderboard,
    weekBoard: raw.weeklyLeaderboard ?? [],
    bounties: raw.bounties ?? [],
    groups: raw.openGroups,
  });
}

async function fetchTrenchInit(forceRefresh = false): Promise<TrenchInitResponse | null> {
  if (!forceRefresh && cachedInit) return cachedInit;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch('/api/trench/init', { signal: controller.signal });
    if (res.ok) {
      const raw: unknown = await res.json();
      if (isRecordObj(raw) && raw.type === 'trench-init') {
        const typed = raw as TrenchInitResponse;
        cachedInit = typed;
        applyInitResponse(typed);
        renderInlineSplash(typed);
        return typed;
      }
    }
  } catch (err) {
    console.warn('Using offline hide-and-seek fallback:', err);
  } finally {
    window.clearTimeout(timer);
  }
  offlineMode = true;
  ensureOfflineOpenGroups();
  return null;
}

async function refreshLobbyLiveFromServer(manual = false): Promise<void> {
  if (offlineMode || lobbyRefreshInFlight) return;
  const now = Date.now();
  if (!manual && now - lastLobbyRefreshMs < 2500) return;
  lobbyRefreshInFlight = true;
  lastLobbyRefreshMs = now;
  if (manual && huntInvitesRefreshBtn) {
    huntInvitesRefreshBtn.disabled = true;
    huntInvitesRefreshBtn.textContent = '…';
  }
  try {
    const res = await fetch('/api/trench/init');
    if (res.ok) {
      const raw: unknown = await res.json();
      if (isRecordObj(raw) && raw.type === 'trench-init') {
        const typed = raw as TrenchInitResponse;
        cachedInit = typed;
        serverClockOffsetMs = typed.serverNowMs - Date.now();
        playerState = typed.player;
        honorsState = typed.honors;
        openGroups = typed.openGroups;
        trenchBounties = typed.bounties ?? [];
        closestRivals = typed.closestRivals ?? [];
        huntInvites = typed.huntInvites ?? [];
        counterHunts = typed.counterHunts ?? [];
        trenchLeaderboard = typed.trenchLeaderboard;
        cumulativeLeaderboard = typed.cumulativeLeaderboard;
        weeklyLeaderboard = typed.weeklyLeaderboard ?? [];
        if (!activeGroup && typed.activeGroup) {
          activeGroup = typed.activeGroup;
        }
        syncIncomingInviteBadge();
        if (lobbyOverlay && !lobbyOverlay.classList.contains('hidden')) {
          renderLobbyOverlay(undefined, true);
        }
        if (manual) {
          showToast('Invites & open squads refreshed!');
        }
      }
    }
  } catch {
    if (manual) showToast('Could not refresh invites right now.');
  } finally {
    lobbyRefreshInFlight = false;
    if (huntInvitesRefreshBtn) {
      huntInvitesRefreshBtn.disabled = false;
      huntInvitesRefreshBtn.textContent = '🔄 REFRESH';
    }
  }
}

function unsubscribeGroupChannel(): void {
  if (connectedChannel) {
    try {
      disconnectRealtime(connectedChannel);
    } catch {
      // Ignore disconnect outside Devvit runtime
    }
    connectedChannel = null;
  }
}

function subscribeGroupChannel(groupId: string): void {
  unsubscribeGroupChannel();
  if (offlineMode) return;
  const channel = `tv_grp_${groupId}`;
  connectedChannel = channel;
  try {
    connectRealtime<{
      type?: string;
      humanMembers?: string[];
      seatIndex?: number;
      bottle?: BottleMessage;
    }>({
      channel,
      onMessage(msg) {
        if (!activeGroup || activeGroup.groupId !== groupId) return;
        if (msg.type === 'roster-update' && Array.isArray(msg.humanMembers)) {
          activeGroup.humanMembers = msg.humanMembers;
          activeGroup.openSeatsCount = Math.max(0, GROUP_MAX_PLAYERS - msg.humanMembers.length);
          syncSquadHeaderUI();
          showCallout('👥 A Redditor just joined your squad!', 2400);
        } else if (msg.type === 'hide-updated') {
          void syncActiveGroupWithServer();
        } else if (msg.type === 'bottle-updated' && msg.bottle) {
          const list = [...(activeGroup.bottles ?? [])];
          const idx = list.findIndex((b) => b.seatIndex === msg.bottle!.seatIndex);
          if (idx >= 0) list[idx] = msg.bottle;
          else list.push(msg.bottle);
          activeGroup.bottles = list;
          sim?.syncMessageBottles(list);
          if (msg.bottle.seatIndex !== activeGroup.mySeatIndex) {
            showCallout(`🍾 u/${msg.bottle.author} set a message bottle adrift!`, 2600);
          }
        }
      },
    });
  } catch {
    // Realtime optional outside Devvit sandbox
  }
}

async function syncActiveGroupWithServer(): Promise<void> {
  if (!activeGroup || offlineMode) return;
  try {
    const res = await fetch('/api/group/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trenchId: activeDive.trenchId,
        groupId: activeGroup.groupId,
        sonarPingsUsed: activeGroup.sonarPingsUsed,
      }),
    });
    if (res.ok) {
      const raw: unknown = await res.json();
      if (isRecordObj(raw) && raw.type === 'sync-seek') {
        const data = raw as SyncSeekResponse;
        activeGroup = data.activeGroup;
        playerState = data.player;
        syncSquadHeaderUI();
        sim?.syncMessageBottles(activeGroup.bottles ?? []);
        sim?.syncGhostTrails(activeGroup.ghostTrails ?? []);
        if (sim && activeGroup.phase === 'seek') {
          sim.syncIncomingTargets(activeGroup.targetPlacements, activeGroup.foundSeatIndices);
        }
      }
    }
  } catch {
    // Non-fatal sync skip
  }
}

function syncSquadHeaderUI(): void {
  if (hudTrenchClock) {
    hudTrenchClock.textContent = formatTrenchRemaining(activeDive.endMs);
  }
  if (!activeGroup) {
    if (hudSquadPill) hudSquadPill.textContent = 'NO SQUAD ACTIVE';
    return;
  }
  if (hudSquadPill) {
    hudSquadPill.textContent = activeGroup.isCounterHunt
      ? `⚔️ ${activeGroup.groupName}`
      : `${activeGroup.groupName} (${activeGroup.humanMembers.length}/4)`;
  }

  const foundSet = new Set(activeGroup.foundSeatIndices);
  const mySeat = activeGroup.mySeatIndex;
  for (const slot of relicSlots) {
    const kind = slot.dataset.relic as ArtifactKind | undefined;
    if (!kind) continue;
    const entry = ARTIFACT_CATALOG[kind];
    const isMine = entry.seatIndex === mySeat;
    const isCollected = isMine
      ? activeGroup.phase !== 'hide'
      : foundSet.has(entry.seatIndex);
    slot.classList.toggle('mine', isMine);
    slot.classList.toggle('found', isCollected);
    slot.title = isMine
      ? `YOUR RELIC: ${entry.shortName}`
      : isCollected
        ? `${entry.shortName} (Found ✓)`
        : `${entry.shortName} (Hidden)`;
  }
}

function renderBoardListInto(
  container: HTMLElement | null,
  board: ReadonlyArray<LeaderboardEntry>
): void {
  if (!container) return;
  container.innerHTML = '';
  if (board.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'board-row';
    empty.textContent = 'No scores logged yet — be the first challenger!';
    container.appendChild(empty);
    return;
  }
  for (const entry of board) {
    const row = document.createElement('div');
    row.className = `board-row ${entry.username === playerState.username ? 'me' : ''}`;

    const left = document.createElement('span');
    left.className = 'podium-user-wrap';
    if (entry.snoovatarUrl) {
      const img = document.createElement('img');
      img.className = 'podium-avatar';
      img.src = entry.snoovatarUrl;
      img.alt = '';
      left.appendChild(img);
    }
    const txt = document.createElement('span');
    txt.textContent = `#${entry.rank} u/${entry.username} (${entry.groupsCompleted} grp)`;
    left.appendChild(txt);

    const right = document.createElement('span');
    right.className = 'podium-score';
    right.textContent = `${entry.medal} · ${entry.score.toLocaleString()}`;
    row.append(left, right);
    container.appendChild(row);
  }
}

function renderLobbyOverlay(
  preferredTab?: 'squads' | 'invites' | 'ranks',
  skipRefresh = false
): void {
  if (!lobbyOverlay) return;
  if (preferredTab) {
    lobbyViewTab = preferredTab;
  }
  if (!skipRefresh) {
    void refreshLobbyLiveFromServer(false);
  }
  if (lobbyTrenchKicker) {
    lobbyTrenchKicker.textContent = `4-HOUR TRENCH #${activeDive.trenchNumber} · ${activeDive.trenchName.toUpperCase()} · ${activeDive.modifier.badge}`;
  }
  if (lobbyCountdown) {
    lobbyCountdown.textContent = `${formatTrenchRemaining(activeDive.endMs)} left`;
  }

  if (lobbyTitle) {
    lobbyTitle.textContent = activeGroup
      ? `ACTIVE SQUAD: ${activeGroup.groupName.toUpperCase()}`
      : 'OPEN SQUADS & HUNT INVITES';
  }
  if (lobbyDesc) {
    lobbyDesc.textContent = activeGroup
      ? `Playing ${activeGroup.groupName} — resume below, switch to a friend's squad, or open 🤝 Invites.`
      : `${activeDive.modifier.description} Pick any squad, hunt a live bounty, or invite your 3 closest rivals.`;
  }

  if (lobbyDiveBtn) {
    lobbyDiveBtn.textContent = activeGroup ? '🌊 RESUME DIVE →' : '🌊 QUICK-DIVE NEXT SQUAD →';
  }

  renderPassportInto(lobbyPassportBar);

  if (lobbyBountyWrap && lobbyBountyList) {
    const visibleBounties = trenchBounties.filter((b) => b.groupId !== activeGroup?.groupId);
    if (visibleBounties.length > 0) {
      lobbyBountyList.innerHTML = '';
      for (const b of visibleBounties) {
        const art = ARTIFACT_CATALOG[b.kind];
        const card = document.createElement('div');
        card.className = 'bounty-card';
        const meta = document.createElement('div');
        meta.className = 'bounty-meta';
        meta.innerHTML = `<strong>u/${b.hiderUsername}'s ${art.emoji} ${art.shortName}</strong><span class="bounty-sub">${b.zoneHint} (~${b.depthMeters}m) · ${b.craftScore} craft · ${b.defenseScore > 0 ? `+${b.defenseScore} defense` : 'Unsolved!'}</span>`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bounty-hunt-btn';
        btn.textContent = b.isOpenGroup ? '💀 JOIN & HUNT' : '💀 HUNT BOUNTY';
        btn.addEventListener('click', () => {
          void handleJoinGroup(b.groupId, true, true);
        });
        card.append(meta, btn);
        lobbyBountyList.appendChild(card);
      }
      lobbyBountyWrap.classList.remove('hidden');
    } else {
      lobbyBountyWrap.classList.add('hidden');
    }
  }

  if (lobbySearchInput) {
    lobbySearchInput.classList.remove('hidden');
  }

  if (lobbySquadList) {
    lobbySquadList.innerHTML = '';
    if (activeGroup) {
      const resumeBtn = document.createElement('button');
      resumeBtn.type = 'button';
      resumeBtn.className = 'squad-row';
      const others = activeGroup.humanMembers.filter((u) => u !== playerState.username);
      const rosterDesc =
        others.length > 0 ? `Teammates: ${others.map((u) => `u/${u}`).join(', ')}` : 'Solo human so far';
      resumeBtn.innerHTML = `
        <div>
          <div class="squad-row-title">${activeGroup.groupName} (${activeGroup.phase === 'hide' ? 'Step 1: Hide' : `Step 2: Seek ${activeGroup.foundSeatIndices.length}/3`})</div>
          <div class="squad-row-sub">${rosterDesc} · Your relic: ${getArtifactForSeat(activeGroup.mySeatIndex).emoji} ${getArtifactForSeat(activeGroup.mySeatIndex).shortName}</div>
        </div>
        <span class="squad-join-pill">RESUME DIVE</span>
      `;
      resumeBtn.addEventListener('click', () => {
        closeAllOverlays();
      });
      lobbySquadList.appendChild(resumeBtn);

      const div = document.createElement('div');
      div.className = 'squad-section-divider';
      div.textContent = 'OR SWITCH TO ANOTHER LIVE SQUAD (SEARCH BY SQUAD OR u/USER)';
      lobbySquadList.appendChild(div);
    }

    const q = lobbySearchQuery.trim().toLowerCase().replace(/^u\//, '');
    const candidates = openGroups.filter((g) => g.groupId !== activeGroup?.groupId);
    const filtered = q
      ? candidates.filter(
          (g) =>
            g.groupName.toLowerCase().includes(q) ||
            g.memberUsernames.some((u) => u.toLowerCase().includes(q))
        )
      : candidates;
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'lobby-desc';
      empty.textContent = q
        ? 'No open squads match that filter — clear search to see all live squads.'
        : 'All other open squads are full — open 🤝 Invites or tap Refresh!';
      lobbySquadList.appendChild(empty);
    }
    for (const grp of filtered) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'squad-row';
      const matesTxt =
        grp.memberUsernames.length > 0
          ? `Divers: ${grp.memberUsernames.map((u) => `u/${u}`).join(', ')}`
          : 'Open squad ready for first challenger';
      btn.innerHTML = `
        <div>
          <div class="squad-row-title">${grp.groupName}</div>
          <div class="squad-row-sub">${grp.memberCount}/${grp.maxMembers} Redditors · ${matesTxt}</div>
        </div>
        <span class="squad-join-pill">${activeGroup ? 'SWITCH SQUAD' : 'JOIN SQUAD'}</span>
      `;
      btn.addEventListener('click', () => {
        void handleJoinGroup(grp.groupId, false, Boolean(activeGroup));
      });
      lobbySquadList.appendChild(btn);
    }
  }

  renderLobbyInvitesSection();

  lobbyTabTrench?.classList.toggle('active', activeBoardTab === 'trench');
  lobbyTabCumul?.classList.toggle('active', activeBoardTab === 'cumulative');
  lobbyTabWeekly?.classList.toggle('active', activeBoardTab === 'weekly');
  renderBoardListInto(
    lobbyBoardList,
    activeBoardTab === 'trench'
      ? trenchLeaderboard
      : activeBoardTab === 'cumulative'
        ? cumulativeLeaderboard
        : weeklyLeaderboard
  );

  syncLobbyViewTabs();
  closeAllOverlays(lobbyOverlay);
  lobbyOverlay.classList.remove('hidden');
  syncTopHudActiveState();
}

async function handleJoinGroup(
  groupId: string,
  huntBounty = false,
  switchSquad = false
): Promise<void> {
  audio.unlockFromGesture();
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock?.();
  }

  if (!offlineMode) {
    try {
      const res = await fetch('/api/group/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trenchId: activeDive.trenchId,
          groupId,
          huntBounty,
          switchSquad: switchSquad || huntBounty,
        }),
      });
      const raw: unknown = await res.json();
      if (isRecordObj(raw) && raw.type === 'join-group') {
        const data = raw as JoinGroupResponse;
        openGroups = data.openGroups;
        if (data.bounties) trenchBounties = data.bounties;
        if (data.huntInvites) huntInvites = data.huntInvites;
        syncIncomingInviteBadge();
        if (data.trenchRolledOver) {
          cachedInit = null;
          await fetchTrenchInit(true);
          showToast(data.message ?? 'New 4-hour trench started! Pick a fresh squad.');
          renderLobbyOverlay('squads', true);
          return;
        }
        if (!data.ok || !data.activeGroup) {
          showToast(data.message ?? 'Squad unavailable — pick another open squad.');
          renderLobbyOverlay('squads', true);
          return;
        }
        activeGroup = data.activeGroup;
        syncIncomingInviteBadge();
        if (data.message) {
          showToast(data.message);
        }
        startMatchFromActiveGroup(true);
        return;
      }
    } catch {
      showToast('Could not join squad online.');
    }
  }

  // Offline local fallback
  ensureOfflineOpenGroups();
  const chosen = openGroups.find((g) => g.groupId === groupId) ?? openGroups[0];
  if (!chosen) return;
  if (huntBounty) {
    trenchBounties = trenchBounties.filter((b) => b.groupId !== groupId);
  }
  const placements =
    offlineBotPlacementsByGroup.get(chosen.groupId) ??
    generateBotPlacementsForGroup(activeDive, activeDive.seed + 7);
  const mySeatIndex = 0;
  activeGroup = {
    trenchId: activeDive.trenchId,
    groupId: chosen.groupId,
    groupName: chosen.groupName,
    mySeatIndex,
    myArtifactKind: getArtifactForSeat(mySeatIndex).id,
    phase: 'hide',
    humanMembers: [playerState.username],
    openSeatsCount: 3,
    myPlacement: null,
    targetPlacements: placements.filter((p) => p.seatIndex !== mySeatIndex),
    foundSeatIndices: [],
    tippedSeatIndices: [],
    bottles: [],
    seekStartedAtMs: null,
    sonarPingsUsed: 0,
    hideDefenseScore: 0,
    seekTotalScore: 0,
    totalScore: 0,
  };
  openGroups = openGroups.filter((g) => g.groupId !== chosen.groupId);
  ensureOfflineOpenGroups();
  startMatchFromActiveGroup(true);
}

async function handleCreateHuntInvite(
  noteOverride?: string,
  triggerBtn?: HTMLButtonElement | null,
  explicitGroupId?: string | null
): Promise<void> {
  audio.unlockFromGesture();
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock?.();
  }
  const rawNote =
    noteOverride !== undefined ? noteOverride : (huntInviteNoteInput?.value ?? '');
  const note = rawNote.replace(/\s+/g, ' ').trim().slice(0, 100);
  const idleLabel = triggerBtn?.textContent ?? '📣 CHALLENGE & POST';
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = 'SENDING…';
  }
  const targetGroupId =
    explicitGroupId !== undefined
      ? explicitGroupId
      : activeGroup?.groupId ?? latestDebriefMeta?.groupId ?? null;

  if (!offlineMode) {
    try {
      const res = await fetch('/api/hunt-invite/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trenchId: activeDive.trenchId,
          groupId: targetGroupId,
          note: note || null,
        }),
      });
      const raw: unknown = await res.json();
      if (isRecordObj(raw) && raw.type === 'create-hunt-invite') {
        const data = raw as CreateHuntInviteResponse;
        openGroups = data.openGroups;
        huntInvites = data.huntInvites;
        closestRivals = data.closestRivals;
        if (data.counterHunts) counterHunts = data.counterHunts;
        syncIncomingInviteBadge();
        if (triggerBtn) {
          triggerBtn.disabled = false;
          triggerBtn.textContent = idleLabel;
        }
        if (data.requiresHideFirst && data.activeGroup) {
          // Hide-First guarantee: queue auto-post right after player hides their real relic!
          pendingChallengeAfterHide = {
            groupId: data.activeGroup.groupId,
            note,
          };
          const sameGroup = activeGroup?.groupId === data.activeGroup.groupId;
          activeGroup = data.activeGroup;
          showToast(data.message);
          startMatchFromActiveGroup(!sameGroup);
          showCallout(
            '📍 Hide your relic first — your Rival Challenge posts automatically the instant you hide it!',
            5200
          );
          return;
        }
        if (huntInviteNoteInput) huntInviteNoteInput.value = '';
        showToast(data.message);
        if (data.ok && data.activeGroup) {
          const sameGroup = activeGroup?.groupId === data.activeGroup.groupId;
          activeGroup = data.activeGroup;
          if (!sameGroup) {
            startMatchFromActiveGroup(true);
          } else if (lobbyOverlay && !lobbyOverlay.classList.contains('hidden')) {
            renderLobbyOverlay('invites', true);
          }
          showCallout(
            `🤝 Challenge posted! You'll get a ⚔️ Counter-Hunt alert as soon as rivals hide back!`,
            4800
          );
        } else if (data.ok) {
          // Inviter challenged from an already-completed squad (their real hide is already live!)
          if (debriefInviteRivalsBtn && triggerBtn === debriefInviteRivalsBtn) {
            debriefInviteRivalsBtn.textContent = '✓ CHALLENGED!';
            debriefInviteRivalsBtn.disabled = true;
          }
          if (lobbyOverlay && !lobbyOverlay.classList.contains('hidden')) {
            renderLobbyOverlay('invites', true);
          }
        } else {
          renderLobbyOverlay('invites', true);
        }
        return;
      }
    } catch {
      showToast('Could not send challenge online right now.');
    }
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.textContent = idleLabel;
    }
    return;
  }

  // Offline preview fallback
  if (!activeGroup) {
    ensureOfflineOpenGroups();
    if (openGroups[0]) {
      await handleJoinGroup(openGroups[0].groupId);
    }
  }
  if (activeGroup) {
    const peers = getEffectiveClosestRivals();
    const localInvite: HuntInviteSummary = {
      inviteId: `local-inv-${Date.now()}`,
      trenchId: activeDive.trenchId,
      groupId: activeGroup.groupId,
      groupName: activeGroup.groupName,
      inviterUsername: playerState.username,
      inviterSnoovatarUrl: honorsState.snoovatarUrl ?? null,
      inviterRankAtInvite: playerState.trenchRank,
      currentInviterRank: playerState.trenchRank,
      invitedUsernames: peers.map((p) => p.username),
      joinedUsernames: [...activeGroup.humanMembers],
      seatsOpen: activeGroup.openSeatsCount,
      note,
      createdAtMs: Date.now(),
      status: 'open',
      rankShifted: false,
      rankShiftLabel: null,
      isMine: true,
      hostHasHidden: Boolean(activeGroup.myPlacement),
      hostArtifactKind: activeGroup.myArtifactKind,
    };
    huntInvites = [localInvite, ...huntInvites];
    if (huntInviteNoteInput) huntInviteNoteInput.value = '';
    showToast('📣 Closest-4 rival challenge created (offline preview)!');
  }
  if (triggerBtn) {
    triggerBtn.disabled = false;
    triggerBtn.textContent = idleLabel;
  }
}

async function handleStartCounterHunt(groupId: string): Promise<void> {
  audio.unlockFromGesture();
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock?.();
  }
  pendingChallengeAfterHide = null;

  if (!offlineMode) {
    try {
      const res = await fetch('/api/counter-hunt/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trenchId: activeDive.trenchId, groupId }),
      });
      const raw: unknown = await res.json();
      if (isRecordObj(raw) && raw.type === 'start-counter-hunt') {
        const data = raw as StartCounterHuntResponse;
        openGroups = data.openGroups;
        counterHunts = data.counterHunts;
        showToast(data.message);
        if (data.ok && data.activeGroup) {
          activeGroup = data.activeGroup;
          syncIncomingInviteBadge();
          startMatchFromActiveGroup(true);
          return;
        }
        syncIncomingInviteBadge();
        renderLobbyOverlay('invites', true);
        return;
      }
    } catch {
      showToast('Could not start Counter-Hunt online right now.');
    }
    return;
  }
  showToast('Counter-Hunt requires live online trench sync.');
}

async function handleAcceptHuntInvite(inviteId: string): Promise<void> {
  audio.unlockFromGesture();
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock?.();
  }
  pendingChallengeAfterHide = null;

  if (!offlineMode) {
    try {
      const res = await fetch('/api/hunt-invite/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteId }),
      });
      const raw: unknown = await res.json();
      if (isRecordObj(raw) && raw.type === 'accept-hunt-invite') {
        const data = raw as AcceptHuntInviteResponse;
        openGroups = data.openGroups;
        if (data.bounties) trenchBounties = data.bounties;
        huntInvites = data.huntInvites;
        if (data.counterHunts) counterHunts = data.counterHunts;
        showToast(data.message);
        if (data.ok && data.activeGroup) {
          const sameGroup = activeGroup?.groupId === data.activeGroup.groupId;
          activeGroup = data.activeGroup;
          syncIncomingInviteBadge();
          startMatchFromActiveGroup(!sameGroup);
          if (data.overflowedToNewHunt) {
            showCallout('⚡ Original squad filled — launched a fresh rematch hunt!', 4400);
          } else if (data.rankShifted) {
            showCallout('🤝 Rank shifted since invite, but your trench seat was honored!', 4200);
          }
          return;
        }
        syncIncomingInviteBadge();
        if (data.message.toLowerCase().includes('new 4-hour trench')) {
          cachedInit = null;
          await fetchTrenchInit(true);
          renderLobbyOverlay('squads', true);
          return;
        }
        renderLobbyOverlay('invites', true);
        return;
      }
    } catch {
      showToast('Could not accept invite online right now.');
    }
    return;
  }

  // Offline fallback
  const inv = huntInvites.find((i) => i.inviteId === inviteId);
  if (inv) {
    await handleJoinGroup(inv.groupId);
  }
}

function triggerMissionFlash(durationMs = 5600): void {
  if (!missionBanner) return;
  if (missionFlashTimer !== null) {
    window.clearTimeout(missionFlashTimer);
    missionFlashTimer = null;
  }
  missionBanner.classList.remove('condensed');
  missionBanner.classList.add('flash-active');
  missionFlashTimer = window.setTimeout(() => {
    missionFlashTimer = null;
    missionBanner.classList.remove('flash-active');
    missionBanner.classList.add('condensed');
  }, durationMs);
}

function getArtifactVisualSvg(kind: ArtifactKind): string {
  switch (kind) {
    case 'flower_pot':
      return `<svg viewBox="0 0 100 100" aria-hidden="true">
        <defs><linearGradient id="gp" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#eab38f"/><stop offset="100%" stop-color="#8c4a2b"/></linearGradient></defs>
        <path d="M50 30 Q36 22 30 30 Q40 34 50 34 M50 30 Q64 22 70 30 Q60 34 50 34" fill="#34d399" stroke="#a7f3d0" stroke-width="1.4"/>
        <circle cx="50" cy="18" r="7" fill="#fb7185" stroke="#fecdd3" stroke-width="1.6"/>
        <circle cx="50" cy="18" r="3" fill="#fde047"/>
        <path d="M36 32h28l-4 11c11 9 14 25 8 36l-4 11H36l-4-11c-6-11-3-27 8-36z" fill="url(#gp)" stroke="#fde68a" stroke-width="2.2"/>
        <path d="M36 40c-11 2-11 18-2 22M64 40c11 2 11 18 2 22" fill="none" stroke="#f59e0b" stroke-width="4" stroke-linecap="round"/>
        <ellipse cx="50" cy="32" rx="15" ry="4.5" fill="#7c2d12" stroke="#fde68a" stroke-width="2"/>
        <path d="M38 64c8 4 16 4 24 0" fill="none" stroke="#fed7aa" stroke-width="2" opacity="0.75"/>
      </svg>`;
    case 'seashell':
      return `<svg viewBox="0 0 100 100" aria-hidden="true">
        <defs><linearGradient id="gs" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef3c7"/><stop offset="100%" stop-color="#f472b6"/></linearGradient></defs>
        <path d="M50 10 L65 32 L74 52 C74 70 63 86 48 88 C33 88 24 72 28 54 L36 32 Z" fill="url(#gs)" stroke="#fbcfe8" stroke-width="2.2"/>
        <path d="M36 36 C45 39 55 39 64 36 M32 50 C44 55 58 55 70 50 M30 65 C44 71 58 70 71 63" fill="none" stroke="#be185d" stroke-width="2.2" opacity="0.65"/>
        <ellipse cx="48" cy="70" rx="11" ry="15" fill="#831843" stroke="#fbcfe8" stroke-width="1.8"/>
      </svg>`;
    case 'statue':
      return `<svg viewBox="0 0 100 100" aria-hidden="true">
        <defs><linearGradient id="gst" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#a5f3fc"/><stop offset="100%" stop-color="#1e40af"/></linearGradient></defs>
        <rect x="26" y="76" width="48" height="14" rx="3" fill="#334155" stroke="#93c5fd" stroke-width="2"/>
        <path d="M34 76 L37 40 Q50 32 63 40 L66 76 Z" fill="url(#gst)" stroke="#bae6fd" stroke-width="2"/>
        <circle cx="50" cy="24" r="13" fill="url(#gst)" stroke="#bae6fd" stroke-width="2"/>
        <path d="M40 16 L44 8 L50 13 L56 8 L60 16" fill="#fde047" stroke="#fef08a" stroke-width="1.6"/>
        <circle cx="45" cy="23" r="2" fill="#0f172a"/><circle cx="55" cy="23" r="2" fill="#0f172a"/>
      </svg>`;
    case 'wooden_boat':
      return `<svg viewBox="0 0 100 100" aria-hidden="true">
        <defs><linearGradient id="gb" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#d97706"/><stop offset="100%" stop-color="#451a03"/></linearGradient></defs>
        <path d="M12 56 Q50 68 88 54 L76 76 Q50 86 24 76 Z" fill="url(#gb)" stroke="#fde68a" stroke-width="2.2"/>
        <path d="M22 57 Q50 64 78 56" fill="none" stroke="#fef3c7" stroke-width="2"/>
        <line x1="50" y1="58" x2="50" y2="16" stroke="#fde68a" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M51 18 L78 46 L51 50 Z" fill="#fef3c7" stroke="#f59e0b" stroke-width="1.8" opacity="0.92"/>
        <line x1="36" y1="62" x2="36" y2="74" stroke="#78350f" stroke-width="2"/><line x1="64" y1="62" x2="64" y2="74" stroke="#78350f" stroke-width="2"/>
      </svg>`;
  }
}

function syncTopHudActiveState(): void {
  const guideOpen = Boolean(loadingOverlay && !loadingOverlay.classList.contains('hidden') && worldLoaded);
  const lobbyOpen = Boolean(lobbyOverlay && !lobbyOverlay.classList.contains('hidden'));
  const squadOpen = Boolean(squadOverlay && !squadOverlay.classList.contains('hidden'));
  helpBtn?.classList.toggle('active', guideOpen);
  lobbyBtn?.classList.toggle('active', lobbyOpen);
  squadBtn?.classList.toggle('active', squadOpen);
  document.body.classList.toggle('modal-open', isAnyModalOpen());
}

function closeAllOverlays(except?: HTMLElement | null): void {
  if (loadingFadeTimer !== null) {
    window.clearTimeout(loadingFadeTimer);
    loadingFadeTimer = null;
  }
  if (loadingOverlay && loadingOverlay !== except) {
    loadingOverlay.classList.add('hidden');
    loadingOverlay.classList.remove('insights-ready');
    loadingOverlay.style.opacity = '1';
    insightsDismissed = true;
    insightsReady = false;
  }
  if (lobbyOverlay && lobbyOverlay !== except) {
    lobbyOverlay.classList.add('hidden');
  }
  if (squadOverlay && squadOverlay !== except) {
    squadOverlay.classList.add('hidden');
  }
  if (debriefOverlay && debriefOverlay !== except) {
    debriefOverlay.classList.add('hidden');
  }
  syncTopHudActiveState();
}

function isAnyModalOpen(): boolean {
  return Boolean(
    (loadingOverlay && !loadingOverlay.classList.contains('hidden')) ||
      (lobbyOverlay && !lobbyOverlay.classList.contains('hidden')) ||
      (squadOverlay && !squadOverlay.classList.contains('hidden')) ||
      (debriefOverlay && !debriefOverlay.classList.contains('hidden'))
  );
}

function getFlashlightVisualSvg(): string {
  return `<svg viewBox="0 0 100 100" aria-hidden="true">
    <defs>
      <linearGradient id="gtb" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fde047"/><stop offset="100%" stop-color="#ca8a04"/></linearGradient>
      <linearGradient id="gtbeam" x1="0" y1="0.5" x2="1" y2="0.5"><stop offset="0%" stop-color="#fef9c3" stop-opacity="0.85"/><stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/></linearGradient>
    </defs>
    <polygon points="58,34 96,12 96,58 58,46" fill="url(#gtbeam)"/>
    <g transform="rotate(-24 44 54)">
      <rect x="14" y="44" width="38" height="20" rx="6" fill="url(#gtb)" stroke="#fef08a" stroke-width="2.2"/>
      <rect x="48" y="40" width="16" height="28" rx="4" fill="#1e293b" stroke="#fde047" stroke-width="2.2"/>
      <ellipse cx="64" cy="54" rx="4" ry="11" fill="#fef9c3"/>
      <rect x="24" y="48" width="10" height="5" rx="2" fill="#0f172a"/>
    </g>
  </svg>`;
}

function renderInsightsArtifacts(myKind: ArtifactKind | null): void {
  if (!insightsArtifacts) return;
  insightsArtifacts.innerHTML = '';
  const ordered: ArtifactKind[] = myKind
    ? [myKind, ...ARTIFACT_SLOTS.filter((k) => k !== myKind)]
    : [...ARTIFACT_SLOTS];

  for (const kind of ordered) {
    const def = ARTIFACT_CATALOG[kind];
    const isMine = myKind !== null && kind === myKind;
    const chip = document.createElement('div');
    chip.className = `insight-art-chip ${isMine ? 'is-mine' : ''}`;
    chip.innerHTML = `
      <span class="insight-art-tag">${myKind ? (isMine ? 'HIDE' : 'FIND') : 'RELIC'}</span>
      <div class="insight-art-svg">${getArtifactVisualSvg(kind)}</div>
      <span class="insight-art-name">${def.emoji} ${def.shortName}</span>
    `;
    insightsArtifacts.appendChild(chip);
  }

  // Always spotlight the hidden Dive Torch right alongside the 4 artifacts
  const torchChip = document.createElement('div');
  torchChip.className = 'insight-art-chip is-torch';
  torchChip.innerHTML = `
    <span class="insight-art-tag">FIND 1ST</span>
    <div class="insight-art-svg">${getFlashlightVisualSvg()}</div>
    <span class="insight-art-name">🔦 Torch</span>
  `;
  insightsArtifacts.appendChild(torchChip);
}

function dismissDiveInsights(): void {
  if (!worldLoaded) return;
  insightsDismissed = true;
  insightsReady = false;
  audio.unlockFromGesture();
  bubbleCurtain.clear(0.6);
  if (loadingFadeTimer !== null) {
    window.clearTimeout(loadingFadeTimer);
    loadingFadeTimer = null;
  }
  if (loadingOverlay) {
    loadingOverlay.style.opacity = '0';
    loadingFadeTimer = window.setTimeout(() => {
      loadingFadeTimer = null;
      loadingOverlay.classList.add('hidden');
      loadingOverlay.classList.remove('insights-ready');
      loadingOverlay.style.opacity = '1';
      syncTopHudActiveState();
    }, 200);
  }
  syncTopHudActiveState();
  triggerMissionFlash(5200);
}

function openDiveGuideOverlay(): void {
  if (!loadingOverlay) return;
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock?.();
  }
  closeAllOverlays(loadingOverlay);
  renderSnooAvatarInto(plungeDiverAvatar, honorsState.snoovatarUrl, playerState.username);
  renderInsightsArtifacts(activeGroup?.myArtifactKind ?? null);

  if (loadingBiomePill) {
    loadingBiomePill.textContent = activeGroup
      ? `${activeDive.title.toUpperCase()} · ${activeGroup.phase === 'hide' ? 'STEP 1: HIDE RELIC' : `STEP 2: FIND ${3 - activeGroup.foundSeatIndices.length} MORE`}`
      : activeDive.title.toUpperCase();
  }
  if (insightsStatusRow) {
    insightsStatusRow.classList.add('hidden');
  }
  if (insightsReadyBtn) {
    insightsReadyBtn.disabled = false;
    insightsReadyBtn.classList.remove('loading-pending');
    insightsReadyBtn.textContent = '🌊 DIVE IN REEF →';
  }
  insightsReady = true;
  insightsDismissed = false;
  loadingOverlay.style.opacity = '1';
  loadingOverlay.classList.remove('hidden');
  loadingOverlay.classList.add('insights-ready');
  syncTopHudActiveState();
}

function startMatchFromActiveGroup(resetPosition: boolean): void {
  if (!activeGroup || !sim) return;
  if (worldLoaded) {
    closeAllOverlays();
  } else {
    lobbyOverlay?.classList.add('hidden');
    debriefOverlay?.classList.add('hidden');
    squadOverlay?.classList.add('hidden');
  }
  hudEl?.classList.remove('hidden');
  controlsToast?.classList.remove('hidden');

  const entry = getArtifactForSeat(activeGroup.mySeatIndex);
  if (resetPosition) {
    cachedClueImageDataUrl = null;
    cachedScenicShotDataUrl = null;
    cachedPostcardDataUrl = null;
    postcardPromise = null;
    lastKnownFlashlightFound = false;
    lastNotifiedLightPhase = 'sunlit';
    customQuipText = '';
    syncSocialComposerUI();
  }
  sim.configureSession({
    phase: activeGroup.phase === 'hide' ? 'hide' : 'seek',
    mySeatIndex: activeGroup.mySeatIndex,
    myPlacement: activeGroup.myPlacement,
    targetPlacements: activeGroup.targetPlacements,
    foundSeatIndices: activeGroup.foundSeatIndices,
    sonarPingsUsed: activeGroup.sonarPingsUsed,
    resetPosition,
  });
  sim.syncMessageBottles(activeGroup.bottles ?? []);
  sim.syncGhostTrails(activeGroup.ghostTrails ?? []);

  syncSquadHeaderUI();
  subscribeGroupChannel(activeGroup.groupId);

  triggerMissionFlash(5600);

  // Check if any teammate's ghost trail passed right past our hidden relic!
  let nearMissMate: string | null = null;
  if (activeGroup.myPlacement && activeGroup.ghostTrails && activeGroup.ghostTrails.length > 0) {
    const mp = activeGroup.myPlacement;
    for (const tr of activeGroup.ghostTrails) {
      if (tr.points.some((pt) => Math.hypot(pt[0] - mp.x, pt[1] - mp.y, pt[2] - mp.z) <= 9.5)) {
        nearMissMate = tr.username;
        break;
      }
    }
  }

  if (activeGroup.isCounterHunt) {
    const targetSeats = activeGroup.counterHuntSeats ?? [];
    const targetDesc = targetSeats
      .map((idx) => {
        const art = getArtifactForSeat(idx);
        const h = getTargetHiderForSeat(activeGroup, idx);
        return `${h.label}'s ${art.emoji}`;
      })
      .join(' & ');
    showCallout(
      `⚔️ COUNTER-HUNT: Find ${targetDesc || 'your rival’s new hide'} in ${activeGroup.groupName} (+350 bonus)!`,
      5200
    );
  } else if (pendingChallengeAfterHide && pendingChallengeAfterHide.groupId === activeGroup.groupId) {
    showCallout(
      `📍 STEP 1: Hide your ${entry.emoji} ${entry.shortName} — your Rival Challenge posts automatically!`,
      5200
    );
  } else if (nearMissMate) {
    showCallout(`😂 u/${nearMissMate} swam right past your hidden ${entry.emoji} ${entry.shortName}!`, 4600);
  } else if (activeGroup.isBountyChallenge && activeGroup.bountyTargetUsername) {
    showCallout(
      `💀 BOUNTY HUNT: Hide your ${entry.emoji}, then crack u/${activeGroup.bountyTargetUsername}'s stash (+400 bonus)!`,
      4800
    );
  } else if (activeGroup.phase === 'hide') {
    showCallout(
      `STEP 1 · ${activeDive.modifier.badge}: Hide your ${entry.emoji} ${entry.shortName} on coral, rock, wreck, or sand!`,
      4400
    );
  } else {
    const humanHiderNames = (activeGroup.targetHiders ?? [])
      .filter((h) => h.hiderUsername)
      .map((h) => `u/${h.hiderUsername}`);
    showCallout(
      humanHiderNames.length > 0
        ? `STEP 2: Find ${humanHiderNames.length}/3 real Redditors' hides (${humanHiderNames.join(', ')})!`
        : `STEP 2: Find the 3 other squad artifacts! Press F for Sonar & L for Torch.`,
      4600
    );
  }

  if (!journeyActive) {
    journeyActive = true;
    void telemetry.startJourney().catch(() => {});
  }
}

async function handleHidePlaced(submission: PendingHideSubmission): Promise<void> {
  if (!activeGroup) return;
  const entry = getArtifactForSeat(activeGroup.mySeatIndex);

  window.requestAnimationFrame(() => {
    const snap = captureCanvasHighResSnapshot(canvas, () => sim?.render(), {
      maxWidth: 800,
      format: 'image/jpeg',
      quality: 0.9,
    });
    if (snap) {
      cachedClueImageDataUrl = snap;
      syncSocialComposerUI();
    }
  });
  window.setTimeout(() => {
    if (!sim || sim.getMatchPhase() === 'completed') return;
    const cleanSnap = captureCanvasHighResSnapshot(canvas, () => sim?.render(), {
      maxWidth: 800,
      format: 'image/jpeg',
      quality: 0.9,
    });
    if (cleanSnap) {
      cachedClueImageDataUrl = cleanSnap;
      syncSocialComposerUI();
    }
  }, 1050);

  if (!offlineMode) {
    try {
      const res = await fetch('/api/group/hide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trenchId: activeDive.trenchId,
          groupId: activeGroup.groupId,
          placement: submission,
        }),
      });
      if (res.ok) {
        const raw: unknown = await res.json();
        if (isRecordObj(raw) && raw.type === 'submit-hide') {
          const data = raw as SubmitHideResponse;
          activeGroup = data.activeGroup;
          playerState = data.player;
          trenchLeaderboard = data.trenchLeaderboard;
          cumulativeLeaderboard = data.cumulativeLeaderboard;
          if (data.weeklyLeaderboard) weeklyLeaderboard = data.weeklyLeaderboard;
          sim?.syncIncomingTargets(activeGroup.targetPlacements, activeGroup.foundSeatIndices);
          syncSquadHeaderUI();
          triggerMissionFlash(5600);
          if (pendingChallengeAfterHide && pendingChallengeAfterHide.groupId === activeGroup.groupId) {
            const queuedNote = pendingChallengeAfterHide.note;
            pendingChallengeAfterHide = null;
            showCallout(
              `${entry.emoji} ${entry.shortName} hidden (+${activeGroup.myPlacement?.craftScore ?? 0} craft)! Posting your Rival Challenge now…`,
              4400
            );
            void handleCreateHuntInvite(queuedNote, null, activeGroup.groupId);
          } else {
            const realHiders = (activeGroup.targetHiders ?? [])
              .filter((h) => h.hiderUsername)
              .map((h) => `u/${h.hiderUsername}`);
            showCallout(
              realHiders.length > 0
                ? `${entry.emoji} hidden (+${activeGroup.myPlacement?.craftScore ?? 0} craft)! Now hunt ${realHiders.join(', ')}!`
                : `${entry.emoji} ${entry.shortName} hidden (+${activeGroup.myPlacement?.craftScore ?? 0} craft pts)! NOW FIND THE OTHER 3 RELICS!`,
              4400
            );
          }
          return;
        }
      }
    } catch {
      // Fallback gracefully
    }
  }

  // Offline local update
  const localCraft = computeHideCraftScore(
    { x: submission.x, y: submission.y, z: submission.z, ny: submission.ny, surfaceType: submission.surfaceType },
    activeDive
  );
  activeGroup.phase = 'seek';
  activeGroup.myPlacement = {
    seatIndex: activeGroup.mySeatIndex,
    kind: activeGroup.myArtifactKind,
    ...submission,
    craftScore: localCraft,
    zoneHint: 'Canyon Cover',
  };
  sim?.syncIncomingTargets(activeGroup.targetPlacements, activeGroup.foundSeatIndices);
  syncSquadHeaderUI();
  triggerMissionFlash(5600);
  showCallout(
    `${entry.emoji} ${entry.shortName} hidden (+${localCraft} craft pts)! NOW FIND THE OTHER 3 RELICS!`,
    4400
  );
}

async function handleSonarUsed(pingsUsed: number): Promise<void> {
  if (!activeGroup) return;
  activeGroup.sonarPingsUsed = pingsUsed;
  if (!offlineMode) {
    void fetch('/api/group/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trenchId: activeDive.trenchId,
        groupId: activeGroup.groupId,
        sonarPingsUsed: pingsUsed,
      }),
    }).catch(() => {});
  }
}

async function handleTargetCollected(ev: {
  seatIndex: number;
  kind: ArtifactKind;
  seekElapsedSec: number;
  sonarPingsUsed: number;
  maxDepthMeters: number;
  foundCount: number;
}): Promise<void> {
  if (!activeGroup) return;
  const entry = getArtifactForSeat(ev.seatIndex);
  if (!activeGroup.foundSeatIndices.includes(ev.seatIndex)) {
    activeGroup.foundSeatIndices.push(ev.seatIndex);
  }
  syncSquadHeaderUI();

  const foundHider = getTargetHiderForSeat(activeGroup, ev.seatIndex);
  if (ev.foundCount < 3) {
    showCallout(
      foundHider.isHuman
        ? `${entry.emoji} ${entry.shortName} uncovered! (Hidden by ${foundHider.label})`
        : `${entry.emoji} ${entry.shortName} uncovered! (${ev.foundCount}/3 found)`,
      3000
    );
    window.setTimeout(() => {
      if (!sim || sim.getMatchPhase() === 'completed') return;
      const scenic = captureCanvasHighResSnapshot(canvas, () => sim?.render(), {
        maxWidth: 840,
        format: 'image/jpeg',
        quality: 0.9,
      });
      if (scenic) cachedScenicShotDataUrl = scenic;
    }, 1050);
    hudTipSeatIndex = ev.seatIndex;
    if (hudTipTimer !== null) window.clearTimeout(hudTipTimer);
    if (hudTipBtn) {
      hudTipBtn.textContent = `🎭 SNEAKIEST SPOT · ${entry.emoji} (+150)`;
      hudTipBtn.disabled = false;
      hudTipBtn.classList.remove('hidden');
      hudTipTimer = window.setTimeout(() => {
        hudTipTimer = null;
        hudTipSeatIndex = null;
        hudTipBtn.classList.add('hidden');
      }, 7000);
    }
  } else {
    hudTipBtn?.classList.add('hidden');
    showCallout(
      activeGroup.isCounterHunt
        ? `⚔️ COUNTER-HUNT COMPLETE! Caught ${foundHider.label}'s ${entry.emoji}!`
        : '🎉 ALL 3 ARTIFACTS FOUND! Logging squad score…',
      3200
    );
  }

  const snapPlacementHint = activeGroup.myPlacement
    ? {
        surfaceType: activeGroup.myPlacement.surfaceType,
        depthMeters: Math.round(Math.max(4, -activeGroup.myPlacement.y)),
        zoneHint: activeGroup.myPlacement.zoneHint,
      }
    : null;
  const snapFound = [...activeGroup.foundSeatIndices];
  const snapTipped = [...(activeGroup.tippedSeatIndices ?? [])];
  const snapTeammates = activeGroup.humanMembers.filter((u) => u !== playerState.username);
  const snapGroupId = activeGroup.groupId;
  const snapGroupName = activeGroup.groupName;
  const snapMySeat = activeGroup.mySeatIndex;

  if (!offlineMode) {
    try {
      const res = await fetch('/api/group/found', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trenchId: activeDive.trenchId,
          groupId: activeGroup.groupId,
          targetSeatIndex: ev.seatIndex,
          seekElapsedSec: ev.seekElapsedSec,
          sonarPingsUsed: ev.sonarPingsUsed,
          maxDepthMeters: ev.maxDepthMeters,
          ghostTrailPoints: ev.foundCount >= 3 ? sim?.getGhostTrailPoints() ?? [] : undefined,
        }),
      });
      if (res.ok) {
        const raw: unknown = await res.json();
        if (isRecordObj(raw) && raw.type === 'report-found') {
          const data = raw as ReportFoundResponse;
          activeGroup = data.activeGroup;
          playerState = data.player;
          honorsState = data.honors;
          trenchLeaderboard = data.trenchLeaderboard;
          cumulativeLeaderboard = data.cumulativeLeaderboard;
          if (data.weeklyLeaderboard) weeklyLeaderboard = data.weeklyLeaderboard;
          openGroups = data.openGroups;
          if (data.bounties) trenchBounties = data.bounties;
          if (data.closestRivals) closestRivals = data.closestRivals;
          if (data.huntInvites) huntInvites = data.huntInvites;
          if (data.counterHunts) counterHunts = data.counterHunts;
          syncIncomingInviteBadge();

          if (data.completedMatch && data.breakdown) {
            latestDebriefMeta = {
              groupId: activeGroup.groupId,
              groupName: activeGroup.groupName,
              mySeatIndex: activeGroup.mySeatIndex,
              teammates: activeGroup.humanMembers.filter((u) => u !== playerState.username),
              seekTimeSec: ev.seekElapsedSec,
              sonarPingsUsed: ev.sonarPingsUsed,
              breakdown: data.breakdown,
              placementHint: activeGroup.myPlacement
                ? {
                    surfaceType: activeGroup.myPlacement.surfaceType,
                    depthMeters: Math.round(Math.max(4, -activeGroup.myPlacement.y)),
                    zoneHint: activeGroup.myPlacement.zoneHint,
                  }
                : snapPlacementHint,
              foundSeatIndices: [...activeGroup.foundSeatIndices],
              tippedSeatIndices: [...(activeGroup.tippedSeatIndices ?? [])],
            };
            finishAndShowDebrief({
              breakdown: data.breakdown,
              shareText: data.shareText ?? '',
              seekTimeSec: ev.seekElapsedSec,
              isNewTrenchBest: data.isNewTrenchBest,
              isNewTrenchCrown: data.isNewTrenchCrown,
              newlyEarnedHonors: data.newlyEarnedHonors,
              ...(data.isCounterHunt ? { isCounterHunt: true } : {}),
              ...(typeof data.counterHuntBonusPts === 'number'
                ? { counterHuntBonusPts: data.counterHuntBonusPts }
                : {}),
              ...(data.caughtRivalUsernames ? { caughtRivalUsernames: data.caughtRivalUsernames } : {}),
            });
          } else {
            sim?.syncIncomingTargets(activeGroup.targetPlacements, activeGroup.foundSeatIndices);
          }
          return;
        }
      }
    } catch {
      // Offline fallback below
    }
  }

  if (ev.foundCount >= 3) {
    const craft = activeGroup.myPlacement?.craftScore ?? 700;
    const localBreakdown = calculateGroupScore({
      mySeatIndex: activeGroup.mySeatIndex,
      foundCount: 3,
      seekTimeSec: ev.seekElapsedSec,
      sonarPingsUsed: ev.sonarPingsUsed,
      hideCraftScore: craft,
      hideDefenseScore: activeGroup.hideDefenseScore,
      completedAll: true,
    });
    latestDebriefMeta = {
      groupId: snapGroupId,
      groupName: snapGroupName,
      mySeatIndex: snapMySeat,
      teammates: snapTeammates,
      seekTimeSec: ev.seekElapsedSec,
      sonarPingsUsed: ev.sonarPingsUsed,
      breakdown: localBreakdown,
      placementHint: snapPlacementHint,
      foundSeatIndices: snapFound,
      tippedSeatIndices: snapTipped,
    };
    const shareText = buildGroupShareText({
      dive: activeDive,
      groupName: snapGroupName,
      mySeatIndex: snapMySeat,
      teammates: snapTeammates,
      seekTimeSec: ev.seekElapsedSec,
      sonarPingsUsed: ev.sonarPingsUsed,
      breakdown: localBreakdown,
      placementHint: snapPlacementHint,
      customQuip: customQuipText,
    });
    playerState.groupsCompletedInTrench += 1;
    playerState.groupsCompletedToday += 1;
    playerState.cumulativeTodayScore += localBreakdown.totalScore;
    playerState.trenchBestScore = Math.max(
      playerState.trenchBestScore ?? 0,
      localBreakdown.totalScore
    );
    finishAndShowDebrief({
      breakdown: localBreakdown,
      shareText,
      seekTimeSec: ev.seekElapsedSec,
      isNewTrenchBest: true,
      isNewTrenchCrown: false,
      newlyEarnedHonors: [],
    });
  }
}

function finishAndShowDebrief(params: {
  breakdown: GroupScoreBreakdown;
  shareText: string;
  seekTimeSec: number;
  isNewTrenchBest: boolean;
  isNewTrenchCrown: boolean;
  newlyEarnedHonors: RedditHonorId[];
  isCounterHunt?: boolean;
  counterHuntBonusPts?: number;
  caughtRivalUsernames?: string[];
}): void {
  const {
    breakdown,
    shareText,
    seekTimeSec,
    isNewTrenchBest,
    isNewTrenchCrown,
    newlyEarnedHonors,
    isCounterHunt,
    counterHuntBonusPts,
    caughtRivalUsernames,
  } = params;
  const finishedGroup = activeGroup;
  latestShareText = shareText;
  latestShareGroupId = finishedGroup?.groupId ?? null;
  pendingChallengeAfterHide = null;
  unsubscribeGroupChannel();
  activeGroup = null;
  syncIncomingInviteBadge();

  if (journeyActive) {
    journeyActive = false;
    const jId = telemetry.getActiveJourneyId();
    if (jId) {
      void telemetry
        .endJourney({ complete: true, game: { win: true, score: breakdown.totalScore } })
        .catch(() => {});
    }
  }

  if (document.pointerLockElement === canvas) {
    document.exitPointerLock?.();
  }

  if (debriefMedal) {
    debriefMedal.textContent = breakdown.rank;
    debriefMedal.className = `medal-badge rank-${breakdown.rank}`;
  }
  if (debriefModeTag) {
    debriefModeTag.textContent = isCounterHunt
      ? `⚔️ COUNTER-HUNT · ${finishedGroup?.groupName.toUpperCase() ?? 'SQUAD'}`
      : `${finishedGroup?.groupName.toUpperCase() ?? 'SQUAD'} · TRENCH #${activeDive.trenchNumber}`;
  }
  if (debriefTitle) {
    debriefTitle.textContent = isCounterHunt
      ? '⚔️ RIVAL COUNTER-HUNT COMPLETE!'
      : 'ALL 3 SQUAD ARTIFACTS UNCOVERED!';
  }
  if (debriefScore) {
    debriefScore.textContent = breakdown.totalScore.toLocaleString();
  }
  if (debriefBestTag) {
    debriefBestTag.classList.toggle('hidden', !isNewTrenchBest && !isNewTrenchCrown);
    debriefBestTag.textContent = isNewTrenchCrown ? '👑 TRENCH #1 CROWN!' : 'NEW TRENCH BEST!';
  }
  if (debriefTip) {
    if (isCounterHunt) {
      const names =
        caughtRivalUsernames && caughtRivalUsernames.length > 0
          ? caughtRivalUsernames.map((u) => `u/${u}`).join(' & ')
          : 'your squadmates';
      const bonusNote = counterHuntBonusPts ? ` (+${counterHuntBonusPts} Counter-Hunt Bonus)` : '';
      debriefTip.textContent = `You hunted ${names}'s real hiding spots${bonusNote} and boosted their live Defense score!`;
    } else {
      const hasOpenSeats = (finishedGroup?.openSeatsCount ?? 0) > 0;
      debriefTip.textContent = hasOpenSeats
        ? 'Your hidden relic is live! Tap 🤝 CHALLENGE RIVALS below so your 3 closest rivals hunt YOUR spot — when they hide back, you unlock a ⚔️ Counter-Hunt for theirs!'
        : 'Your hidden relic stays live in that squad for this 4-hour trench — whenever rivals hunt it, your Live Defense points climb automatically!';
    }
  }

  // Show live Counter-Hunt alert banner right on the End Screen if any friend hid back!
  const nextCounterHunt = getActionableCounterHunts()[0] ?? null;
  if (debriefCounterHuntBanner && debriefCounterHuntText && debriefCounterHuntBtn) {
    if (nextCounterHunt && nextCounterHunt.newHiders[0]) {
      const names = nextCounterHunt.newHiders.map((h) => `u/${h.username}`).join(' & ');
      debriefCounterHuntText.textContent = `⚔️ ${names} hid back in ${nextCounterHunt.groupName}!`;
      debriefCounterHuntBtn.onclick = () => {
        void handleStartCounterHunt(nextCounterHunt.groupId);
      };
      debriefCounterHuntBanner.classList.remove('hidden');
    } else {
      debriefCounterHuntBanner.classList.add('hidden');
    }
  }

  if (debriefBadges) {
    debriefBadges.innerHTML = '';
    for (const badge of breakdown.styleBadges) {
      const span = document.createElement('span');
      span.className = 'style-badge';
      span.textContent = badge;
      debriefBadges.appendChild(span);
    }
  }
  renderPassportInto(debriefPassportRow);

  if (dSeek) dSeek.textContent = breakdown.seekTotalScore.toLocaleString();
  if (dCraft) dCraft.textContent = breakdown.hideCraftScore.toLocaleString();
  if (dDefense) dDefense.textContent = `+${breakdown.hideDefenseScore.toLocaleString()}`;
  if (dTime) dTime.textContent = `${seekTimeSec.toFixed(1)}s`;

  if (debriefCodex && finishedGroup) {
    debriefCodex.innerHTML = '';
    const foundSet = new Set(finishedGroup.foundSeatIndices);
    for (let s = 0; s < GROUP_MAX_PLAYERS; s++) {
      const entry = getArtifactForSeat(s);
      const isMine = s === finishedGroup.mySeatIndex;
      const done = isMine || foundSet.has(s);
      const hider = isMine ? null : getTargetHiderForSeat(finishedGroup, s);
      const whoLabel = isMine
        ? 'Hidden by You'
        : hider && hider.isHuman
          ? `${hider.label} ✓`
          : 'Found ✓';
      const item = document.createElement('div');
      item.className = `codex-item ${done ? 'found' : ''}`;
      item.innerHTML = `<span>${entry.emoji}</span><span class="codex-name">${entry.shortName} · ${whoLabel}</span>`;
      debriefCodex.appendChild(item);
    }
  }

  const bestHonorToShow =
    newlyEarnedHonors[0] ??
    honorsState.earnedHonors.find((h) => h !== honorsState.equippedHonor) ??
    honorsState.earnedHonors[0] ??
    null;
  displayHonorId = bestHonorToShow;

  if (honorBanner && honorText && honorClaimBtn) {
    if (bestHonorToShow) {
      const def = getHonorDef(bestHonorToShow);
      honorBanner.classList.remove('hidden');
      const eq = honorsState.equippedHonor === bestHonorToShow;
      honorText.textContent = eq ? `Equipped Flair: ${def.flairText}` : `Honor Unlocked: ${def.flairText}`;
      honorClaimBtn.textContent = eq ? 'EQUIPPED ✓' : 'EQUIP FLAIR';
      honorClaimBtn.disabled = eq;
    } else {
      honorBanner.classList.add('hidden');
    }
  }

  if (crownAlertBtn) {
    crownAlertBtn.textContent = honorsState.notificationsOptedIn ? '🔔 ON ✓' : '🔔 ALERTS';
  }
  if (commentBtn) commentBtn.textContent = '💬 POST';
  if (copyBtn) copyBtn.textContent = '📋 COPY';
  if (debriefInviteRivalsBtn) {
    const rivalsCount = getEffectiveClosestRivals().length;
    debriefInviteRivalsBtn.disabled = false;
    debriefInviteRivalsBtn.textContent =
      rivalsCount > 0 ? `🤝 CHALLENGE ${rivalsCount} RIVAL${rivalsCount === 1 ? '' : 'S'}` : '🤝 CHALLENGE RIVALS';
  }

  debriefViewTab = 'summary';
  syncDebriefViewTabs();
  renderClosestRivalsInto(debriefRivalsChips);
  renderDebriefTipRow();
  syncSocialComposerUI();
  renderDebriefBoard();
  closeAllOverlays(debriefOverlay);
  debriefOverlay?.classList.remove('hidden');
  syncTopHudActiveState();

  const metaSnapshot = latestDebriefMeta;
  const myArt = getArtifactForSeat(metaSnapshot?.mySeatIndex ?? finishedGroup?.mySeatIndex ?? 0);
  const postcardMeta = {
    trenchName: activeDive.trenchName,
    trenchNumber: activeDive.trenchNumber,
    groupName: metaSnapshot?.groupName ?? finishedGroup?.groupName ?? 'Squad',
    rank: breakdown.rank,
    totalScore: breakdown.totalScore,
    seekTimeSec,
    sonarPingsUsed: metaSnapshot?.sonarPingsUsed ?? finishedGroup?.sonarPingsUsed ?? 0,
    artifactEmoji: myArt.emoji,
    artifactName: myArt.shortName,
    depthMeters:
      metaSnapshot?.placementHint?.depthMeters ??
      (finishedGroup?.myPlacement
        ? Math.round(Math.max(4, -finishedGroup.myPlacement.y))
        : 22),
    surfaceType:
      metaSnapshot?.placementHint?.surfaceType ??
      finishedGroup?.myPlacement?.surfaceType ??
      'coral',
    hasFlashlight: lastKnownFlashlightFound,
    badges: breakdown.styleBadges,
    modifierBadge: activeDive.modifier.badge,
    streakDays: playerState.currentStreakDays ?? 0,
    sectorPoint: finishedGroup?.myPlacement
      ? { x: finishedGroup.myPlacement.x, z: finishedGroup.myPlacement.z }
      : null,
  };

  if (!cachedPostcardDataUrl && !postcardPromise) {
    const startBackdropCapture = async (): Promise<string | null> => {
      let backdrop = cachedScenicShotDataUrl ?? cachedClueImageDataUrl;
      if (!backdrop) {
        await new Promise<void>((r) => window.setTimeout(r, 1050));
        backdrop = captureCanvasHighResSnapshot(canvas, () => sim?.render(), {
          maxWidth: 840,
          format: 'image/jpeg',
          quality: 0.9,
        });
      }
      const card = await buildDivePostcardImage({
        backdropDataUrl: backdrop,
        glCanvas: canvas,
        renderNow: () => sim?.render(),
        meta: postcardMeta,
      });
      postcardPromise = null;
      if (card) {
        cachedPostcardDataUrl = card;
        syncSocialComposerUI();
      }
      return card;
    };
    postcardPromise = startBackdropCapture();
  }
}

function regenerateLatestShareText(): void {
  if (!latestDebriefMeta) return;
  latestShareText = buildGroupShareText({
    dive: activeDive,
    groupName: latestDebriefMeta.groupName,
    mySeatIndex: latestDebriefMeta.mySeatIndex,
    teammates: latestDebriefMeta.teammates,
    seekTimeSec: latestDebriefMeta.seekTimeSec,
    sonarPingsUsed: latestDebriefMeta.sonarPingsUsed,
    breakdown: latestDebriefMeta.breakdown,
    placementHint: latestDebriefMeta.placementHint,
    customQuip: customQuipText,
  });
}

function syncSocialComposerUI(): void {
  if (squadQuipInput && squadQuipInput.value !== customQuipText) {
    squadQuipInput.value = customQuipText;
  }
  if (debriefQuipInput && debriefQuipInput.value !== customQuipText) {
    debriefQuipInput.value = customQuipText;
  }

  if (squadMediaPreview) {
    if (cachedClueImageDataUrl) {
      squadMediaPreview.src = cachedClueImageDataUrl;
      squadMediaPreview.classList.remove('hidden');
    } else {
      squadMediaPreview.removeAttribute('src');
      squadMediaPreview.classList.add('hidden');
    }
  }
  const debriefImg = cachedPostcardDataUrl ?? cachedScenicShotDataUrl ?? cachedClueImageDataUrl;
  if (debriefMediaPreview) {
    if (debriefImg) {
      debriefMediaPreview.src = debriefImg;
      debriefMediaPreview.classList.remove('hidden');
    } else {
      debriefMediaPreview.removeAttribute('src');
      debriefMediaPreview.classList.add('hidden');
    }
  }
  regenerateLatestShareText();
}

function bindQuipInput(inputEl: HTMLInputElement | null): void {
  inputEl?.addEventListener('input', () => {
    customQuipText = inputEl.value.slice(0, 120);
    syncSocialComposerUI();
  });
}

function renderDebriefTipRow(): void {
  if (!debriefTipWrap || !debriefTipRow || !latestDebriefMeta) {
    debriefTipWrap?.classList.add('hidden');
    return;
  }
  const opponents = latestDebriefMeta.foundSeatIndices.filter(
    (s) => s !== latestDebriefMeta?.mySeatIndex
  );
  if (opponents.length === 0) {
    debriefTipWrap.classList.add('hidden');
    return;
  }
  debriefTipWrap.classList.remove('hidden');
  debriefTipRow.innerHTML = '';
  const tippedSet = new Set(latestDebriefMeta.tippedSeatIndices);
  for (const seatIdx of opponents) {
    const relic = getArtifactForSeat(seatIdx);
    const already = tippedSet.has(seatIdx);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tip-chip-btn ${already ? 'done' : ''}`;
    btn.textContent = already
      ? `🎭 ${relic.emoji} ${relic.shortName} Tipped ✓`
      : `🎭 ${relic.emoji} Tip ${relic.shortName} (+150)`;
    btn.disabled = already;
    btn.addEventListener('click', () => {
      if (!latestDebriefMeta) return;
      void handleRateHideSpot(latestDebriefMeta.groupId, seatIdx, btn);
    });
    debriefTipRow.appendChild(btn);
  }
}

async function handleRateHideSpot(
  groupId: string,
  targetSeatIndex: number,
  btnEl?: HTMLButtonElement | null
): Promise<void> {
  if (btnEl) btnEl.disabled = true;
  if (!offlineMode) {
    try {
      const res = await fetch('/api/group/rate-hide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trenchId: activeDive.trenchId,
          groupId,
          targetSeatIndex,
        }),
      });
      if (res.ok) {
        const raw: unknown = await res.json();
        if (isRecordObj(raw) && raw.type === 'rate-hide') {
          const typed = raw as RateHideResponse;
          if (typed.activeGroup && activeGroup?.groupId === groupId) {
            activeGroup = typed.activeGroup;
          }
          if (latestDebriefMeta?.groupId === groupId && !latestDebriefMeta.tippedSeatIndices.includes(targetSeatIndex)) {
            latestDebriefMeta.tippedSeatIndices.push(targetSeatIndex);
          }
          renderDebriefTipRow();
          showToast(typed.message);
          return;
        }
      }
    } catch {
      // Fallback below
    }
  }

  if (activeGroup && activeGroup.groupId === groupId && !activeGroup.tippedSeatIndices.includes(targetSeatIndex)) {
    activeGroup.tippedSeatIndices.push(targetSeatIndex);
  }
  if (latestDebriefMeta && latestDebriefMeta.groupId === groupId && !latestDebriefMeta.tippedSeatIndices.includes(targetSeatIndex)) {
    latestDebriefMeta.tippedSeatIndices.push(targetSeatIndex);
  }
  renderDebriefTipRow();
  showToast('🎭 +150 Sneakiest Spot honor awarded!');
}

async function handleDropBottle(): Promise<void> {
  if (!activeGroup || !sim || !bottleInput) return;
  const text = bottleInput.value.replace(/\s+/g, ' ').trim().slice(0, 120);
  if (text.length < 2) {
    showToast('Type a quick note (2+ chars) for your 3D bottle!');
    return;
  }
  const pos = sim.getDiverPosition();
  if (bottleDropBtn) bottleDropBtn.textContent = 'DROPPING…';

  if (!offlineMode) {
    try {
      const res = await fetch('/api/group/bottle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trenchId: activeDive.trenchId,
          groupId: activeGroup.groupId,
          x: pos.x,
          y: pos.y,
          z: pos.z,
          text,
        }),
      });
      const raw: unknown = await res.json();
      if (isRecordObj(raw) && raw.type === 'drop-bottle') {
        const typed = raw as DropBottleResponse;
        if (typed.ok && typed.activeGroup) {
          activeGroup = typed.activeGroup;
          sim.syncMessageBottles(activeGroup.bottles ?? []);
          bottleInput.value = '';
        }
        showToast(typed.message);
        if (bottleDropBtn) bottleDropBtn.textContent = '🍾 DROP BOTTLE';
        return;
      }
    } catch {
      // Offline fallback below
    }
  }

  const offlineBottle: BottleMessage = {
    id: `${activeGroup.groupId}-b${activeGroup.mySeatIndex}`,
    seatIndex: activeGroup.mySeatIndex,
    author: playerState.username,
    x: pos.x,
    y: pos.y,
    z: pos.z,
    text,
    createdAtMs: Date.now(),
  };
  const next = [...(activeGroup.bottles ?? []).filter((b) => b.seatIndex !== activeGroup!.mySeatIndex), offlineBottle];
  activeGroup.bottles = next;
  sim.syncMessageBottles(next);
  bottleInput.value = '';
  if (bottleDropBtn) bottleDropBtn.textContent = '🍾 DROP BOTTLE';
  showToast('🍾 Message bottle set adrift right here!');
}

function renderDebriefBoard(): void {
  debriefTabTrench?.classList.toggle('active', activeBoardTab === 'trench');
  debriefTabCumul?.classList.toggle('active', activeBoardTab === 'cumulative');
  debriefTabWeekly?.classList.toggle('active', activeBoardTab === 'weekly');

  if (boardTitle) {
    boardTitle.textContent =
      activeBoardTab === 'trench'
        ? `4H TRENCH BEST (${activeDive.trenchName.toUpperCase()})`
        : activeBoardTab === 'cumulative'
          ? `TODAY'S CUMULATIVE SCORE`
          : `THIS WEEK'S TOP DIVERS`;
  }
  if (boardRank) {
    boardRank.textContent =
      activeBoardTab === 'trench'
        ? playerState.trenchRank
          ? `Your Trench Rank: #${playerState.trenchRank}`
          : `Daily Total: ${playerState.cumulativeTodayScore.toLocaleString()} pts`
        : activeBoardTab === 'cumulative'
          ? `Daily Total: ${playerState.cumulativeTodayScore.toLocaleString()} pts (${playerState.groupsCompletedToday} squads)`
          : `All-Time Total: ${playerState.allTimeScore.toLocaleString()} pts`;
  }

  renderBoardListInto(
    boardList,
    activeBoardTab === 'trench'
      ? trenchLeaderboard
      : activeBoardTab === 'cumulative'
        ? cumulativeLeaderboard
        : weeklyLeaderboard
  );
}

async function openSquadOverlay(): Promise<void> {
  if (!squadOverlay) return;
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock?.();
  }

  if (squadModalTitle) {
    squadModalTitle.textContent = activeGroup ? activeGroup.groupName : 'NO ACTIVE SQUAD';
  }

  if (squadMetaBox) {
    if (activeGroup) {
      const myRelic = getArtifactForSeat(activeGroup.mySeatIndex);
      const rosterNames = activeGroup.humanMembers.map((u) => `u/${u}`).join(', ');
      const openNote =
        activeGroup.openSeatsCount > 0
          ? `${activeGroup.openSeatsCount} diver seat${activeGroup.openSeatsCount === 1 ? '' : 's'} still open for joining Redditors during this 4h trench.`
          : 'All 4 seats filled by Redditors!';
      squadMetaBox.innerHTML = `
        <div><strong>Active Redditors (${activeGroup.humanMembers.length}/4):</strong> ${rosterNames}</div>
        <div><strong>Your Hidden Relic:</strong> ${myRelic.emoji} ${myRelic.shortName} (${activeGroup.myPlacement ? `Craft ${activeGroup.myPlacement.craftScore} + Defense ${activeGroup.hideDefenseScore}` : 'Not hidden yet'})</div>
        <div>${openNote}</div>
      `;
    } else {
      squadMetaBox.textContent = 'Pick an open squad from the Lobby to view your teammates.';
    }
  }

  if (threadCommentsList) {
    threadCommentsList.innerHTML = '<div class="thread-comment-card">Loading live squad comments…</div>';
  }
  if (squadPostBtn) {
    squadPostBtn.textContent = '💬 POST TO SQUAD';
  }
  syncSocialComposerUI();
  closeAllOverlays(squadOverlay);
  squadOverlay.classList.remove('hidden');
  syncTopHudActiveState();

  let threadScope: 'squad' | 'post' = activeGroup ? 'squad' : 'post';
  let rootAuthor: string | null = null;
  if (!offlineMode) {
    try {
      const qs = activeGroup ? `?groupId=${encodeURIComponent(activeGroup.groupId)}` : '';
      const res = await fetch(`/api/thread-comments${qs}`);
      if (res.ok) {
        const raw: unknown = await res.json();
        if (isRecordObj(raw) && raw.type === 'thread-comments') {
          const typed = raw as ThreadCommentsResponse;
          threadComments = typed.comments;
          threadScope = typed.scope;
          rootAuthor = typed.rootAuthor ?? null;
        }
      }
    } catch {
      // Non-fatal
    }
  }

  if (threadScopeLabel) {
    threadScopeLabel.textContent =
      threadScope === 'squad'
        ? rootAuthor
          ? `LIVE SQUAD THREAD (ROOT: u/${rootAuthor})`
          : 'LIVE SQUAD THREAD · BE FIRST TO POST'
        : 'DAILY POST THREAD CALLOUTS';
  }

  if (threadCommentsList) {
    threadCommentsList.innerHTML = '';
    if (threadComments.length === 0) {
      threadCommentsList.innerHTML =
        '<div class="thread-comment-card">No comments in this squad thread yet — post a teaser or blurred clue to start the chain!</div>';
    } else {
      for (const cm of threadComments) {
        const card = document.createElement('div');
        card.className = `thread-comment-card${cm.isSquadReply ? ' reply' : ''}`;
        const auth = document.createElement('div');
        auth.className = 'thread-comment-author';
        auth.textContent = cm.isSquadReply ? `↳ u/${cm.author}` : `u/${cm.author}`;
        const body = document.createElement('div');
        body.textContent = cm.body;
        card.append(auth, body);
        threadCommentsList.appendChild(card);
      }
    }
  }
}

async function postShareToReddit(
  textToPost: string,
  buttonEl: HTMLElement | null,
  groupId: string | null,
  preferPostcard = false
): Promise<void> {
  if (!textToPost) return;
  const idleLabel = buttonEl?.textContent?.trim() || 'POST TO THREAD';
  if (buttonEl) buttonEl.textContent = 'POSTING…';

  if (preferPostcard && !cachedPostcardDataUrl && postcardPromise) {
    await postcardPromise;
  }
  if (!cachedClueImageDataUrl) {
    cachedClueImageDataUrl = captureCanvasHighResSnapshot(canvas, () => sim?.render(), {
      maxWidth: 800,
      format: 'image/jpeg',
      quality: 0.9,
    });
  }

  let mediaDataUrl: string | null = null;
  let isSpoilerClue = false;
  if (preferPostcard && cachedPostcardDataUrl) {
    mediaDataUrl = cachedPostcardDataUrl;
    isSpoilerClue = false;
  } else if (cachedClueImageDataUrl ?? cachedScenicShotDataUrl) {
    mediaDataUrl = cachedClueImageDataUrl ?? cachedScenicShotDataUrl;
    isSpoilerClue = !preferPostcard;
  }
  const mediaKind: 'image' | null = mediaDataUrl ? 'image' : null;

  try {
    const res = await fetch('/api/share-comment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trenchId: activeDive.trenchId,
        groupId,
        shareText: textToPost,
        mediaDataUrl,
        mediaKind,
        blurSpoiler: isSpoilerClue,
        caption: isSpoilerClue
          ? 'Spoiler view near where I hid — tap to peek!'
          : mediaDataUrl
            ? `${activeDive.trenchName} · Dive Expedition Postcard`
            : null,
      }),
    });
    const raw: unknown = await res.json();
    if (isRecordObj(raw) && raw.type === 'share-comment') {
      const typed = raw as ShareCommentResponse;
      showToast(typed.message);
      if (buttonEl) {
        buttonEl.textContent = typed.ok
          ? typed.isReply
            ? 'REPLIED ✓'
            : 'POSTED ✓'
          : idleLabel;
      }
      if (typed.ok && squadOverlay && !squadOverlay.classList.contains('hidden')) {
        window.setTimeout(() => {
          void openSquadOverlay();
        }, 500);
      }
      return;
    }
  } catch {
    showToast('Could not post comment right now.');
  }
  if (buttonEl) buttonEl.textContent = idleLabel;
}

function updateHudFromSim(t: DiveHudTelemetry): void {
  lastKnownFlashlightFound = t.hasFlashlight;
  if (t.matchPhase === 'seek' && t.diveTimeSec >= 7 && !cachedScenicShotDataUrl) {
    const scenic = captureCanvasHighResSnapshot(canvas, () => sim?.render(), {
      maxWidth: 840,
      format: 'image/jpeg',
      quality: 0.9,
    });
    if (scenic) cachedScenicShotDataUrl = scenic;
  }
  if (t.hasStartedMoving) {
    controlsToast?.classList.add('hidden');
  }
  if (hudDepth) hudDepth.textContent = `⚓ ${t.depthMeters}m`;
  if (hudTime) hudTime.textContent = `${t.diveTimeSec.toFixed(1)}s`;
  if (hudTrenchClock) hudTrenchClock.textContent = formatTrenchRemaining(activeDive.endMs);

  if (compassHeadingEl) {
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
    const card = dirs[Math.round(t.headingDeg / 45) % 8] ?? 'N';
    const degTxt = String(t.headingDeg).padStart(3, '0');
    compassHeadingEl.textContent = `${card} ${degTxt}°`;
  }
  if (compassLandmarksEl) {
    const sortedLm = [...t.compassLandmarks]
      .sort((a, b) => Math.abs(a.relativeBearingDeg) - Math.abs(b.relativeBearingDeg))
      .slice(0, window.innerWidth <= 700 ? 2 : 3);
    const nextHtml = sortedLm
      .map((lm) => {
        const arr =
          Math.abs(lm.relativeBearingDeg) < 22 ? '▲' : lm.relativeBearingDeg > 0 ? '▶' : '◀';
        return `<span class="compass-lm-chip">${arr}${lm.emoji} ${lm.label} ${lm.distanceMeters}m</span>`;
      })
      .join('');
    if (compassLandmarksEl.dataset.prev !== nextHtml) {
      compassLandmarksEl.dataset.prev = nextHtml;
      compassLandmarksEl.innerHTML = nextHtml;
    }
  }

  if (hudLightPill) {
    hudLightPill.classList.remove('pill-cyan', 'pill-shadows', 'pill-dusk', 'pill-night');
    if (t.lightPhase === 'sunlit') {
      hudLightPill.textContent = '☀️ SUNLIT';
      hudLightPill.classList.add('pill-cyan');
    } else if (t.lightPhase === 'shadows') {
      hudLightPill.textContent = '⛅ SHADOWS';
      hudLightPill.classList.add('pill-shadows');
    } else if (t.lightPhase === 'dusk') {
      hudLightPill.textContent = '🌆 DUSK';
      hudLightPill.classList.add('pill-dusk');
    } else {
      hudLightPill.textContent = '🌙 NIGHT';
      hudLightPill.classList.add('pill-night');
    }
  }

  if (t.lightPhase !== lastNotifiedLightPhase) {
    lastNotifiedLightPhase = t.lightPhase;
    if (t.lightPhase === 'shadows') {
      showCallout('⛅ Shifting shadow rays sweep across the canyon!');
    } else if (t.lightPhase === 'dusk') {
      showCallout(
        t.hasFlashlight
          ? '🌆 Dusk falls — press L or tap TORCH for dark coves!'
          : '🌆 Dusk falls — search shadowy ledges for the Dive Flashlight!'
      );
    } else if (t.lightPhase === 'night') {
      showCallout(
        t.hasFlashlight
          ? '🌙 Ocean Night — bioluminescent pearls & shrimp awaken! Torch [L] ready.'
          : '🌙 Ocean Night — follow bioluminescent shrimp & kelp pearls to find the Dive Torch!'
      );
    }
  }

  const myEntry = ARTIFACT_CATALOG[t.myArtifactKind];
  const isCompactPhone = window.innerWidth <= 700;

  if (torchBtn) {
    if (!t.hasFlashlight) {
      torchBtn.classList.add('locked');
      torchBtn.classList.remove('active');
      torchBtn.textContent = '🔦';
      torchBtn.title =
        t.flashlightDistMeters !== null && t.flashlightDistMeters <= 36
          ? 'Dive Flashlight nearby — tap to ping Sonar'
          : 'Find hidden Dive Flashlight — tap to ping Sonar';
    } else {
      torchBtn.classList.remove('locked');
      torchBtn.classList.toggle('active', t.torchOn);
      torchBtn.textContent = '🔦';
      torchBtn.title = t.torchOn ? 'Dive Flashlight ON (L)' : 'Dive Flashlight OFF (L)';
    }
  }

  if (hudTorchSlot) {
    const isDarkPhase = t.lightPhase === 'dusk' || t.lightPhase === 'night' || t.lightPhase === 'shadows';
    hudTorchSlot.classList.toggle('needs-find', !t.hasFlashlight);
    hudTorchSlot.classList.toggle('urgent', !t.hasFlashlight && isDarkPhase);
    hudTorchSlot.classList.toggle('found', t.hasFlashlight);
    hudTorchSlot.classList.toggle('torch-on', t.hasFlashlight && t.torchOn);
    hudTorchSlot.title = !t.hasFlashlight
      ? isDarkPhase
        ? 'Find Dive Flashlight now — night is coming! Tap to ping Sonar'
        : 'Find hidden Dive Flashlight before night! Tap to ping Sonar'
      : t.torchOn
        ? 'Dive Flashlight ON (tap or press L)'
        : 'Dive Flashlight OFF (tap or press L)';
  }

  if (missionStep && missionSub) {
    const isChallengePrep = Boolean(
      t.matchPhase === 'hide' &&
        pendingChallengeAfterHide &&
        activeGroup &&
        pendingChallengeAfterHide.groupId === activeGroup.groupId
    );
    const isCounterHuntActive = Boolean(t.matchPhase === 'seek' && activeGroup?.isCounterHunt);
    missionBanner?.classList.toggle('challenge-prep', isChallengePrep);
    missionBanner?.classList.toggle('counter-hunt-active', isCounterHuntActive);

    if (t.matchPhase === 'hide') {
      missionStep.textContent = isChallengePrep
        ? `📍 HIDE ${myEntry.shortName.toUpperCase()} ${myEntry.emoji} → CHALLENGE POSTS!`
        : `STEP 1 · HIDE YOUR ${myEntry.shortName.toUpperCase()} ${myEntry.emoji}`;
      missionSub.textContent = t.canHideAtAim
        ? isChallengePrep
          ? `Tap/Click to lock your hide (~${t.aimCraftScorePreview} craft) & challenge rivals!`
          : `Tap/Click surface to hide (~${t.aimCraftScorePreview} craft pts)`
        : t.hideBlockedReason ?? 'Aim at a seabed, rock, wreck, or coral surface.';
    } else if (t.matchPhase === 'seek') {
      if (isCounterHuntActive && activeGroup) {
        const chSeats = activeGroup.counterHuntSeats ?? [];
        const remainingSeats = chSeats.filter((idx) => !t.foundSeatIndices.includes(idx));
        const caught = Math.max(0, chSeats.length - remainingSeats.length);
        missionStep.textContent = `⚔️ COUNTER-HUNT · ${caught}/${chSeats.length} NEW RIVAL HIDE${chSeats.length === 1 ? '' : 'S'}`;
        const nextNames = remainingSeats
          .map((idx) => {
            const art = getArtifactForSeat(idx);
            const h = getTargetHiderForSeat(activeGroup, idx);
            return `${h.label}'s ${art.emoji}`;
          })
          .join(', ');
        missionSub.textContent = nextNames
          ? `Find ${nextNames}!`
          : 'Tap 📡 Sonar · Track the newly hidden rival relic!';
      } else {
        missionStep.textContent = `STEP 2 · FIND 3 SQUAD ARTIFACTS (${t.foundSeatIndices.length}/3)`;
        missionSub.textContent = isCompactPhone
          ? 'Tap 📡 · Listen for clicks · Tap shapes'
          : 'Press F for Sonar (every 60s), listen for faint clicks nearby, and click each shape to collect.';
      }
    } else {
      missionStep.textContent = 'EXPEDITION COMPLETE';
      missionSub.textContent = 'All opposing artifacts uncovered!';
    }
  }

  if (sonarBtn) {
    const canPingTorchInHide = t.matchPhase === 'hide' && !t.hasFlashlight;
    const sonarUnlocked = t.matchPhase === 'seek' || canPingTorchInHide;
    sonarBtn.classList.toggle('locked', !sonarUnlocked);
    if (!sonarUnlocked) {
      sonarBtn.classList.remove('compact-num');
      sonarBtn.textContent = '📡';
      sonarBtn.title = 'Sonar unlocks during Seek phase (F)';
    } else if (t.sonarCooldownSecRemaining > 0) {
      const secTxt = String(t.sonarCooldownSecRemaining).padStart(2, '0');
      sonarBtn.classList.add('compact-num');
      sonarBtn.textContent = `${secTxt}s`;
      sonarBtn.title = `Sonar recharging (${secTxt}s)`;
    } else if (canPingTorchInHide) {
      sonarBtn.classList.remove('compact-num');
      sonarBtn.textContent = '📡';
      sonarBtn.title = 'Ping Sonar for hidden Dive Flashlight (F)';
    } else {
      sonarBtn.classList.remove('compact-num');
      sonarBtn.textContent = '📡';
      sonarBtn.title = 'Sonar Ping Ready (F)';
    }
  }

  if (hydrophonePill) {
    const showClue =
      (t.matchPhase === 'seek' || (t.matchPhase === 'hide' && !t.hasFlashlight)) &&
      !t.sonarActive &&
      t.hydrophoneNear;
    hydrophonePill.classList.toggle('hidden', !showClue);
    if (showClue) {
      hydrophonePill.textContent =
        t.hydrophoneKind === 'torch'
          ? '🔦 DIVE TORCH BEACON NEARBY'
          : '〰️ FAINT HYDROPHONE CLICK NEARBY';
    }
  }

  // Reticle prompt: Hide preview, Collect within <= 14m, or Grab Flashlight
  const isHot = t.canHideAtAim || t.canCollectAtAim || t.canCollectFlashlightAtAim;
  crosshairEl?.classList.toggle('hot', isHot);

  if (reticlePromptEl) {
    reticlePromptEl.classList.toggle(
      'collect-ready',
      t.canCollectAtAim || t.canCollectFlashlightAtAim
    );
    if (t.canCollectFlashlightAtAim) {
      reticlePromptEl.textContent = isCompactPhone ? 'Tap Grab Torch' : 'Grab Flashlight';
      reticlePromptEl.classList.remove('hidden');
    } else if (t.canHideAtAim) {
      reticlePromptEl.textContent = isCompactPhone
        ? `Tap to Hide ${myEntry.shortName}`
        : `Click to Hide ${myEntry.shortName}`;
      reticlePromptEl.classList.remove('hidden');
    } else if (t.canCollectAtAim) {
      reticlePromptEl.textContent = isCompactPhone ? 'Tap Collect' : 'Collect';
      reticlePromptEl.classList.remove('hidden');
    } else {
      reticlePromptEl.classList.add('hidden');
    }
  }

  if (actionBtn) {
    if (t.canCollectFlashlightAtAim) {
      actionBtn.textContent = '🔦 TORCH';
      actionBtn.classList.remove('hidden');
    } else if (t.canHideAtAim) {
      actionBtn.textContent = '📍 HIDE';
      actionBtn.classList.remove('hidden');
    } else if (t.canCollectAtAim) {
      actionBtn.textContent = '🖐️ GRAB';
      actionBtn.classList.remove('hidden');
    } else {
      actionBtn.classList.add('hidden');
    }
  }

  if (sonarStrip) {
    if ((t.matchPhase === 'seek' || t.matchPhase === 'hide') && t.sonarTargets.length > 0) {
      sonarStrip.innerHTML = '';
      sonarStrip.classList.remove('hidden');
      for (const target of t.sonarTargets) {
        const pip = document.createElement('span');
        pip.className = 'sonar-pip';
        const arrow =
          Math.abs(target.relativeBearingDeg) < 22
            ? '▲'
            : target.relativeBearingDeg > 0
              ? '▶'
              : '◀';
        const elev =
          target.verticalDeltaMeters > 4
            ? '↑'
            : target.verticalDeltaMeters < -4
              ? '↓'
              : '';
        pip.textContent = `${arrow}${elev} ${target.emoji} ${target.distanceMeters}m`;
        sonarStrip.appendChild(pip);
      }
    } else {
      sonarStrip.classList.add('hidden');
    }
  }

  if (bottleToast) {
    if (t.nearbyBottle) {
      bottleToast.textContent = `🍾 u/${t.nearbyBottle.author} left a bottle: "${t.nearbyBottle.text}"`;
      bottleToast.classList.remove('hidden');
    } else {
      bottleToast.classList.add('hidden');
    }
  }
}

// Input Listeners
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
    return;
  }
  const code = e.code;
  if (code === 'KeyM') {
    handleToggleSound();
    return;
  }
  if (code === 'KeyB') {
    handleToggleMusic();
    return;
  }
  if (isAnyModalOpen()) {
    if (
      (code === 'Enter' || code === 'Space' || code === 'Escape') &&
      loadingOverlay &&
      !loadingOverlay.classList.contains('hidden') &&
      insightsReady
    ) {
      e.preventDefault();
      dismissDiveInsights();
    } else if (code === 'Escape' && worldLoaded) {
      closeAllOverlays();
    }
    return;
  }
  if (
    insightsReady &&
    !insightsDismissed &&
    (code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space' ||
      code === 'KeyE' ||
      code === 'KeyQ' ||
      code === 'KeyC')
  ) {
    dismissDiveInsights();
  }
  keys.add(code);
  if (code === 'KeyF') {
    pendingSonar = true;
  }
  if (code === 'KeyL') {
    pendingTorch = true;
  }
  if (code === 'Enter') {
    sim?.tryPrimaryAction(0, 0);
  }
  if (
    code === 'Space' ||
    code === 'ArrowUp' ||
    code === 'ArrowDown' ||
    code === 'ArrowLeft' ||
    code === 'ArrowRight'
  ) {
    e.preventDefault();
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

canvas.addEventListener('pointerdown', (e) => {
  audio.unlockFromGesture();
  if (!sim || sim.getMatchPhase() === 'completed' || isAnyModalOpen()) return;
  downLookPt = { x: e.clientX, y: e.clientY };
  if (e.pointerType === 'mouse') {
    mouseDragging = true;
    lastLookPt = { x: e.clientX, y: e.clientY };
  } else if (activeLookId === null) {
    activeLookId = e.pointerId;
    lastLookPt = { x: e.clientX, y: e.clientY };
  }
});

window.addEventListener('pointermove', (e) => {
  if (!sim || sim.getMatchPhase() === 'completed') return;

  if (document.pointerLockElement === canvas) {
    sim.applyLookDelta(e.movementX, e.movementY, 0.0024);
    sim.setPointerAimNdc(0, 0);
    return;
  }

  const ndcX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
  const ndcY = -(e.clientY / Math.max(1, window.innerHeight)) * 2 + 1;
  sim.setPointerAimNdc(ndcX, ndcY);

  if (e.pointerType === 'mouse' && mouseDragging) {
    const dx = e.clientX - lastLookPt.x;
    const dy = e.clientY - lastLookPt.y;
    lastLookPt = { x: e.clientX, y: e.clientY };
    sim.applyLookDelta(dx, dy, 0.0036);
    totalLookDragPx += Math.hypot(dx, dy);
    if (insightsReady && !insightsDismissed && totalLookDragPx > 14) {
      dismissDiveInsights();
    }
    if (totalLookDragPx > 45) {
      swipeLookCue?.classList.add('learned');
    }
  } else if (e.pointerId === activeLookId) {
    const dx = e.clientX - lastLookPt.x;
    const dy = e.clientY - lastLookPt.y;
    lastLookPt = { x: e.clientX, y: e.clientY };
    sim.applyLookDelta(dx, dy, 0.0044);
    totalLookDragPx += Math.hypot(dx, dy);
    if (insightsReady && !insightsDismissed && totalLookDragPx > 14) {
      dismissDiveInsights();
    }
    if (totalLookDragPx > 45) {
      swipeLookCue?.classList.add('learned');
    }
  }
});

window.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'mouse') mouseDragging = false;
  if (e.pointerId === activeLookId) activeLookId = null;

  if (!sim || sim.getMatchPhase() === 'completed' || isAnyModalOpen()) return;
  if (insightsReady && !insightsDismissed) return;
  if (document.pointerLockElement === canvas) {
    if (e.target === canvas) {
      sim.tryPrimaryAction(0, 0);
    }
    return;
  }

  const moveDist = Math.hypot(e.clientX - downLookPt.x, e.clientY - downLookPt.y);
  const tapTol = e.pointerType === 'mouse' ? 6 : 18;
  if (moveDist < tapTol && e.target === canvas) {
    const ndcX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ndcY = -(e.clientY / Math.max(1, window.innerHeight)) * 2 + 1;
    sim.tryPrimaryAction(ndcX, ndcY);
  }
});

canvas.addEventListener('dblclick', () => {
  if (sim && sim.getMatchPhase() !== 'completed' && document.pointerLockElement !== canvas) {
    try {
      void canvas.requestPointerLock?.();
    } catch {
      // Optional pointer lock inside nested iframe
    }
  }
});

// Left Move Thumbstick (+ Auto-Boost on outer rim) & Right Vertical-Only UP/DOWN Dial
stickZone?.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  audio.unlockFromGesture();
  if (insightsReady && !insightsDismissed) dismissDiveInsights();
  activeStickId = e.pointerId;
  const rect = stickZone.getBoundingClientRect();
  stickCenter = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 };
});

vertStickZone?.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  audio.unlockFromGesture();
  if (insightsReady && !insightsDismissed) dismissDiveInsights();
  activeVertStickId = e.pointerId;
  const rect = vertStickZone.getBoundingClientRect();
  vertStickCenter = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 };
});

window.addEventListener('pointermove', (e) => {
  if (e.pointerId === activeStickId) {
    const rect = stickZone?.getBoundingClientRect();
    const maxR = Math.max(36, (rect?.width ?? 120) * 0.4);
    const dx = e.clientX - stickCenter.x;
    const dy = e.clientY - stickCenter.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, dist);
    const angle = Math.atan2(dy, dx);
    const nx = dist > 3 ? (Math.cos(angle) * clamped) / maxR : 0;
    const nz = dist > 3 ? (-Math.sin(angle) * clamped) / maxR : 0;
    stickX = nx;
    stickZ = nz;
    // Wide outer auto-boost deadband: normal sliding inside the full ring stays smooth;
    // only dragging well past the outer edge (~1.48x radius) activates turbo boost.
    stickAutoBoost = dist >= maxR * 1.48;
    stickZone?.classList.toggle('boosting', stickAutoBoost);
    if (stickNub) {
      stickNub.style.transform = `translate(calc(-50% + ${(nx * maxR).toFixed(1)}px), calc(-50% + ${(-nz * maxR).toFixed(1)}px))`;
    }
  } else if (e.pointerId === activeVertStickId) {
    const rect = vertStickZone?.getBoundingClientRect();
    const maxY = Math.max(26, (rect?.height ?? 116) * 0.34);
    const dy = e.clientY - vertStickCenter.y;
    const clampedY = Math.max(-maxY, Math.min(maxY, dy));
    const ny = Math.abs(dy) > 2 ? -clampedY / maxY : 0;
    vertStickY = ny;
    if (vertStickNub) {
      vertStickNub.style.transform = `translate(-50%, calc(-50% + ${(-ny * maxY).toFixed(1)}px))`;
    }
  }
});

const releaseVirtualSticks = (pointerId: number): void => {
  if (pointerId === activeStickId) {
    activeStickId = null;
    stickX = 0;
    stickZ = 0;
    stickAutoBoost = false;
    stickZone?.classList.remove('boosting');
    if (stickNub) stickNub.style.transform = 'translate(-50%, -50%)';
  }
  if (pointerId === activeVertStickId) {
    activeVertStickId = null;
    vertStickY = 0;
    if (vertStickNub) vertStickNub.style.transform = 'translate(-50%, -50%)';
  }
};

window.addEventListener('pointerup', (e) => {
  releaseVirtualSticks(e.pointerId);
});

window.addEventListener('pointercancel', (e) => {
  if (e.pointerType === 'mouse') mouseDragging = false;
  if (e.pointerId === activeLookId) activeLookId = null;
  releaseVirtualSticks(e.pointerId);
});

const bindHoldBtn = (el: HTMLElement | null, setter: (down: boolean) => void): void => {
  if (!el) return;
  el.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    audio.unlockFromGesture();
    el.classList.add('active');
    setter(true);
  });
  const release = (): void => {
    el.classList.remove('active');
    setter(false);
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('pointerleave', release);
};

bindHoldBtn(boostBtn, (d) => {
  touchBoost = d;
});

reticlePromptEl?.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  audio.unlockFromGesture();
});

reticlePromptEl?.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlockFromGesture();
  sim?.tryPrimaryAction(0, 0);
});

actionBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlockFromGesture();
  sim?.tryPrimaryAction(0, 0);
});

torchBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlockFromGesture();
  if (sim?.getMatchPhase() !== 'completed') {
    if (torchBtn.classList.contains('locked')) {
      pendingSonar = true;
      showCallout('🔦 Pinging Sonar for the hidden Dive Flashlight!');
    } else {
      pendingTorch = true;
    }
  }
});

hudTorchSlot?.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlockFromGesture();
  if (sim?.getMatchPhase() !== 'completed') {
    if (!lastKnownFlashlightFound) {
      pendingSonar = true;
      showCallout('🔦 Find the Dive Torch before night falls — pinging Sonar!');
    } else {
      pendingTorch = true;
    }
  }
});

sonarBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlockFromGesture();
  pendingSonar = true;
});

muteBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  handleToggleSound();
});

musicBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  handleToggleMusic();
});

splashMuteBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  handleToggleSound();
});

splashMusicBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  handleToggleMusic();
});

splashWeeklyHighlight?.addEventListener('click', (e) => {
  e.stopPropagation();
  splashRivalsTab = splashRivalsTab === 'day' ? 'week' : 'day';
  renderSplashRivalsStrip();
});

squadBtn?.addEventListener('click', () => {
  if (!worldLoaded) return;
  if (squadOverlay && !squadOverlay.classList.contains('hidden')) {
    closeAllOverlays();
  } else {
    void openSquadOverlay();
  }
});

squadCloseBtn?.addEventListener('click', () => {
  closeAllOverlays();
});

squadDiveBtn?.addEventListener('click', () => {
  audio.unlockFromGesture();
  closeAllOverlays();
});

lobbyBtn?.addEventListener('click', () => {
  if (!worldLoaded) return;
  if (lobbyOverlay && !lobbyOverlay.classList.contains('hidden')) {
    closeAllOverlays();
  } else {
    const hasUrgentChallenge =
      getActionableCounterHunts().length > 0 || getActionableDirectInvites().length > 0;
    renderLobbyOverlay(hasUrgentChallenge ? 'invites' : activeGroup ? undefined : 'squads');
  }
});

lobbyCloseBtn?.addEventListener('click', () => {
  closeAllOverlays();
});

lobbyDiveBtn?.addEventListener('click', () => {
  audio.unlockFromGesture();
  if (activeGroup) {
    closeAllOverlays();
    return;
  }
  ensureOfflineOpenGroups();
  if (openGroups.length > 0) {
    void handleJoinGroup(openGroups[0]!.groupId);
  } else {
    closeAllOverlays();
  }
});

lobbyViewSquads?.addEventListener('click', () => {
  lobbyViewTab = 'squads';
  syncLobbyViewTabs();
});

lobbyViewInvites?.addEventListener('click', () => {
  lobbyViewTab = 'invites';
  renderLobbyInvitesSection();
  syncLobbyViewTabs();
  void refreshLobbyLiveFromServer(false);
});

huntInvitesRefreshBtn?.addEventListener('click', () => {
  void refreshLobbyLiveFromServer(true);
});

lobbyViewRanks?.addEventListener('click', () => {
  lobbyViewTab = 'ranks';
  syncLobbyViewTabs();
});

debriefViewSummary?.addEventListener('click', () => {
  debriefViewTab = 'summary';
  syncDebriefViewTabs();
});

debriefViewRanks?.addEventListener('click', () => {
  debriefViewTab = 'ranks';
  renderClosestRivalsInto(debriefRivalsChips);
  renderDebriefBoard();
  syncDebriefViewTabs();
});

huntInviteSendBtn?.addEventListener('click', () => {
  void handleCreateHuntInvite(undefined, huntInviteSendBtn);
});

debriefInviteRivalsBtn?.addEventListener('click', () => {
  void handleCreateHuntInvite(customQuipText, debriefInviteRivalsBtn, latestDebriefMeta?.groupId ?? null);
});

helpBtn?.addEventListener('click', () => {
  if (!worldLoaded) return;
  if (loadingOverlay && !loadingOverlay.classList.contains('hidden')) {
    dismissDiveInsights();
  } else {
    openDiveGuideOverlay();
  }
});

// Tap dark modal backdrop outside any card to return cleanly to the reef
loadingOverlay?.addEventListener('click', (e) => {
  if (e.target === loadingOverlay && insightsReady) {
    dismissDiveInsights();
  }
});
lobbyOverlay?.addEventListener('click', (e) => {
  if (e.target === lobbyOverlay && worldLoaded) {
    closeAllOverlays();
  }
});
squadOverlay?.addEventListener('click', (e) => {
  if (e.target === squadOverlay && worldLoaded) {
    closeAllOverlays();
  }
});

insightsReadyBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  dismissDiveInsights();
});

lobbyTabTrench?.addEventListener('click', () => {
  activeBoardTab = 'trench';
  renderLobbyOverlay(undefined, true);
});

lobbyTabCumul?.addEventListener('click', () => {
  activeBoardTab = 'cumulative';
  renderLobbyOverlay(undefined, true);
});

lobbyTabWeekly?.addEventListener('click', () => {
  activeBoardTab = 'weekly';
  renderLobbyOverlay(undefined, true);
});

debriefTabTrench?.addEventListener('click', () => {
  activeBoardTab = 'trench';
  renderDebriefBoard();
});

debriefTabCumul?.addEventListener('click', () => {
  activeBoardTab = 'cumulative';
  renderDebriefBoard();
});

debriefTabWeekly?.addEventListener('click', () => {
  activeBoardTab = 'weekly';
  renderDebriefBoard();
});

splashTabDay?.addEventListener('click', () => {
  splashRivalsTab = 'day';
  renderSplashRivalsStrip();
});

splashTabWeek?.addEventListener('click', () => {
  splashRivalsTab = 'week';
  renderSplashRivalsStrip();
});

nextGroupBtn?.addEventListener('click', () => {
  audio.unlockFromGesture();
  ensureOfflineOpenGroups();
  renderLobbyOverlay('squads');
});

bindQuipInput(squadQuipInput);
bindQuipInput(debriefQuipInput);

bottleDropBtn?.addEventListener('click', () => {
  void handleDropBottle();
});

hudTipBtn?.addEventListener('click', () => {
  if (!activeGroup || hudTipSeatIndex === null) return;
  const targetSeat = hudTipSeatIndex;
  hudTipBtn.classList.add('hidden');
  hudTipSeatIndex = null;
  if (hudTipTimer !== null) {
    window.clearTimeout(hudTipTimer);
    hudTipTimer = null;
  }
  void handleRateHideSpot(activeGroup.groupId, targetSeat, hudTipBtn);
});

squadPostBtn?.addEventListener('click', () => {
  if (!activeGroup) return;
  const mates = activeGroup.humanMembers.filter((u) => u !== playerState.username);
  const msg = buildMidDiveShareText({
    dive: activeDive,
    groupName: activeGroup.groupName,
    mySeatIndex: activeGroup.mySeatIndex,
    teammates: mates,
    placementHint: activeGroup.myPlacement
      ? {
          surfaceType: activeGroup.myPlacement.surfaceType,
          depthMeters: Math.round(Math.max(4, -activeGroup.myPlacement.y)),
          zoneHint: activeGroup.myPlacement.zoneHint,
        }
      : null,
    customQuip: customQuipText,
  });
  void postShareToReddit(msg, squadPostBtn, activeGroup.groupId, false);
});

commentBtn?.addEventListener('click', () => {
  regenerateLatestShareText();
  void postShareToReddit(latestShareText, commentBtn, latestShareGroupId, true);
});

honorClaimBtn?.addEventListener('click', async () => {
  if (!displayHonorId) return;
  try {
    const res = await fetch('/api/equip-flair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ honorId: displayHonorId }),
    });
    const raw: unknown = await res.json();
    if (isRecordObj(raw) && raw.type === 'equip-flair') {
      const typed = raw as EquipFlairResponse;
      honorsState = typed.honors;
      showToast(typed.message);
      if (typed.ok) {
        honorClaimBtn.textContent = 'EQUIPPED ✓';
        honorClaimBtn.disabled = true;
      }
    }
  } catch {
    showToast('Unable to sync Reddit flair right now.');
  }
});

crownAlertBtn?.addEventListener('click', async () => {
  try {
    const res = await fetch('/api/optin-notifications', { method: 'POST' });
    const raw: unknown = await res.json();
    if (isRecordObj(raw) && raw.type === 'optin-notifications') {
      const typed = raw as OptInNotificationsResponse;
      honorsState.notificationsOptedIn = typed.optedIn;
      crownAlertBtn.textContent = typed.optedIn ? '🔔 ON ✓' : '🔔 ALERTS';
      showToast(typed.message);
    }
  } catch {
    showToast('Notification opt-in unavailable here.');
  }
});

copyBtn?.addEventListener('click', async () => {
  if (!latestShareText) return;
  try {
    await navigator.clipboard.writeText(latestShareText);
    copyBtn.textContent = 'COPIED ✓';
    showToast('Squad log copied to clipboard!');
  } catch {
    showToast('Copy unavailable in this browser.');
  }
});

function readSwimInput(): SwimInput {
  let moveX = stickX;
  let moveZ = stickZ;
  let moveY = vertStickY;

  if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) moveZ += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) moveZ -= 1;
  if (keys.has('Space') || keys.has('KeyE')) moveY += 1;
  if (keys.has('KeyQ') || keys.has('KeyC')) moveY -= 1;

  const boost = touchBoost || stickAutoBoost || keys.has('ShiftLeft') || keys.has('ShiftRight');
  const sonarPressed = pendingSonar;
  pendingSonar = false;
  const torchPressed = pendingTorch;
  pendingTorch = false;

  return {
    moveX: Math.max(-1, Math.min(1, moveX)),
    moveZ: Math.max(-1, Math.min(1, moveZ)),
    moveY: Math.max(-1, Math.min(1, moveY)),
    boost,
    sonarPressed,
    torchPressed,
  };
}

async function buildWorldSim(
  onProgress?: (pct: number, stage: string) => void
): Promise<void> {
  if (sim) {
    sim.dispose();
  }
  const { createOceanEngineAsync } = await (prefetchedWorldBootModule ?? import('./worldBoot'));
  engine = await createOceanEngineAsync({
    canvas,
    ...(sharedWebGlRenderer ? { renderer: sharedWebGlRenderer } : {}),
    dive: activeDive,
    audio,
    ...(onProgress ? { onProgress } : {}),
    callbacks: {
      onHidePlaced: (submission) => {
        void handleHidePlaced(submission);
      },
      onSonarPinged: (pingsUsed) => {
        void handleSonarUsed(pingsUsed);
      },
      onFlashlightFound: () => {
        showCallout('🔦 Dive Flashlight Found! Press [L] or tap TORCH to switch beam.');
      },
      onTargetCollected: (ev) => {
        void handleTargetCollected(ev);
      },
    },
  });
  sharedWebGlRenderer = engine.renderer;
  sim = engine.sim;

  if (activeGroup) {
    startMatchFromActiveGroup(true);
  } else {
    ensureOfflineOpenGroups();
    const topCounterHunt = getActionableCounterHunts()[0];
    const directInvite = getActionableDirectInvites()[0];
    if (topCounterHunt) {
      await handleStartCounterHunt(topCounterHunt.groupId);
    } else if (directInvite) {
      await handleAcceptHuntInvite(directInvite.inviteId);
    }
    if (!activeGroup && openGroups.length > 0) {
      await handleJoinGroup(openGroups[0]!.groupId);
    }
    if (!activeGroup) {
      renderLobbyOverlay();
    }
  }
}

lobbySearchInput?.addEventListener('input', () => {
  lobbySearchQuery = lobbySearchInput.value;
  renderLobbyOverlay(undefined, true);
});

async function initGame(): Promise<void> {
  if (gameBootStarted) return;
  gameBootStarted = true;
  document.body.classList.add('world-loading');
  audio.ensureInit();
  renderInsightsArtifacts(null);

  const yieldPaint = (): Promise<void> =>
    new Promise((resolve) => {
      let done = false;
      const finish = (): void => {
        if (done) return;
        done = true;
        resolve();
      };
      const fb = window.setTimeout(finish, 48);
      requestAnimationFrame(() => {
        window.clearTimeout(fb);
        window.setTimeout(finish, 0);
      });
    });

  try {
    setLoadingProgress(8, 'Checking 4-hour trench & open squads…');
    // Let the bubble curtain paint cleanly before kicking off network + 3D world build
    await yieldPaint();
    await fetchTrenchInit(true);
    renderSnooAvatarInto(plungeDiverAvatar, honorsState.snoovatarUrl, playerState.username);

    if (loadingBiomePill) {
      loadingBiomePill.textContent = activeDive.title.toUpperCase();
    }
    setLoadingProgress(15, 'Sculpting 3D coral canyon…');
    await yieldPaint();

    await buildWorldSim((pct, stage) => setLoadingProgress(pct, stage));
    renderInsightsArtifacts(activeGroup?.myArtifactKind ?? null);
    setLoadingProgress(95, 'Hiding relics & calibrating sonar…');
    await yieldPaint();

    if (sim) {
      sim.render();
    }
    await yieldPaint();
    setLoadingProgress(100, 'Reef ready — tap Dive in Reef to swim!');
  } catch (err) {
    console.error('Ocean initialization failed:', err);
    setLoadingProgress(100, 'Ready — tap Dive in Reef to swim!');
    showToast('Graphics context reset — tap Lobby to retry if needed.');
  }

  // Part the Dive-Splash Bubble Curtain organically upward to reveal the live 3D coral canyon behind the unified Dive Guide card!
  worldLoaded = true;
  document.body.classList.remove('world-loading');
  insightsReady = true;
  insightsDismissed = false;
  bubbleCurtain.clear(1.05);
  if (loadingOverlay && !loadingOverlay.classList.contains('hidden')) {
    loadingOverlay.classList.add('insights-ready');
    if (insightsReadyBtn) {
      insightsReadyBtn.disabled = false;
      insightsReadyBtn.classList.remove('loading-pending');
      insightsReadyBtn.textContent = '🌊 DIVE IN REEF →';
    }
    syncTopHudActiveState();
  }

  void telemetry.appReady().catch(() => {});

  let lastTime = performance.now();
  function animate(now: number): void {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    if (!sim || activeWebViewMode === 'inline' || document.hidden) return;
    const modalOpen = isAnyModalOpen();
    const input: SwimInput = modalOpen
      ? {
          moveX: 0,
          moveZ: 0,
          moveY: 0,
          boost: false,
          sonarPressed: false,
          torchPressed: false,
        }
      : readSwimInput();
    const useCenterReticle =
      document.pointerLockElement === canvas || Boolean(engine?.isMobile);
    const hud = sim.step(dt, input, useCenterReticle);
    updateHudFromSim(hud);
    sim.render();
  }
  requestAnimationFrame(animate);
}

function enterExpandedView(): void {
  activeWebViewMode = 'expanded';
  stopSplashDiorama();
  inlineSplash?.classList.add('hidden');
  audio.setInlinePaused(false);
  if (!gameBootStarted) {
    // Seamlessly continue or fade IN fine underwater bubbles behind the rock-steady Insights card
    if (bubbleCurtain.isActive()) {
      bubbleCurtain.setLayer('behind-insights');
    } else {
      bubbleCurtain.plunge('behind-insights', 0.34);
    }
    renderSnooAvatarInto(plungeDiverAvatar, honorsState.snoovatarUrl, playerState.username);
    renderInsightsArtifacts(null);
    if (loadingOverlay) {
      loadingOverlay.style.opacity = '1';
      loadingOverlay.classList.remove('hidden', 'insights-ready');
      if (insightsReadyBtn) {
        insightsReadyBtn.disabled = true;
        insightsReadyBtn.classList.add('loading-pending');
        insightsReadyBtn.textContent = '⏳ LOADING REEF…';
      }
    }
    void initGame();
  } else if (activeGroup) {
    bubbleCurtain.clear(0.7);
    startMatchFromActiveGroup(false);
  } else {
    bubbleCurtain.clear(0.7);
    const topCounterHunt = getActionableCounterHunts()[0];
    const directInvite = getActionableDirectInvites()[0];
    if (topCounterHunt) {
      void handleStartCounterHunt(topCounterHunt.groupId);
    } else if (directInvite) {
      void handleAcceptHuntInvite(directInvite.inviteId);
    } else if (openGroups.length > 0) {
      void handleJoinGroup(openGroups[0]!.groupId);
    } else {
      renderLobbyOverlay();
    }
  }
}

function handleWebViewModeChange(mode: 'inline' | 'expanded'): void {
  activeWebViewMode = mode;
  if (mode === 'inline') {
    audio.setInlinePaused(true);
    loadingOverlay?.classList.add('hidden');
    inlineSplash?.classList.remove('hidden');
    startSplashDiorama();
  } else {
    enterExpandedView();
  }
}

try {
  addWebViewModeListener(handleWebViewModeChange);
} catch {
  // Ignore listener registration outside Devvit host
}

window.addEventListener('focus', () => {
  const mode = (() => {
    try {
      return getWebViewMode();
    } catch {
      return activeWebViewMode;
    }
  })();
  if (mode !== activeWebViewMode) {
    handleWebViewModeChange(mode);
  }
});

function launchFromSplash(e: MouseEvent): void {
  audio.unlockFromGesture();
  // Smoothly fade IN fine underwater bubbles over the live 3D welcome reef into the dive transition!
  pauseSplashLoopOnly();
  bubbleCurtain.plunge('top', 0.34);
  let expandedRequested = false;
  try {
    requestExpandedMode(e, 'game');
    expandedRequested = true;
  } catch {
    // Allow local dev launch outside Devvit iframe
  }
  if (!expandedRequested) {
    // Let the smooth bubble fade-in complete gracefully before swapping into expanded mode locally
    window.setTimeout(() => {
      enterExpandedView();
    }, 320);
  } else {
    // Allow Devvit host time to mount expanded view before falling back locally
    window.setTimeout(() => {
      if (activeWebViewMode === 'inline' && !document.hidden) {
        enterExpandedView();
      }
    }, 900);
  }
}

splashStartBtn?.addEventListener('click', launchFromSplash);
splashCalloutCard?.addEventListener('click', launchFromSplash);

if (activeWebViewMode === 'inline') {
  loadingOverlay?.classList.add('hidden');
  inlineSplash?.classList.remove('hidden');
  ensureOfflineOpenGroups();
  renderSplashIdentityAndHooks({
    dive: activeDive,
    player: playerState,
    snoovatarUrl: honorsState.snoovatarUrl,
    trenchBoard: trenchLeaderboard,
    dailyBoard: cumulativeLeaderboard,
    weekBoard: weeklyLeaderboard,
    bounties: trenchBounties,
    groups: openGroups,
  });
  startSplashDiorama();
  void fetchTrenchInit();
} else {
  bubbleCurtain.plunge('behind-insights', 0.34);
  renderSnooAvatarInto(plungeDiverAvatar, honorsState.snoovatarUrl, playerState.username);
  loadingOverlay?.classList.remove('hidden');
  audio.ensureInit();
  void initGame();
}
