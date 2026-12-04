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
  FinishDiveResponse,
  GetBanterInboxResponse,
  HuntInviteSummary,
  LeaderboardEntry,
  OpenGroupSummary,
  OptInNotificationsResponse,
  PostRehideTauntResponse,
  RankedRivalPeer,
  RateHideResponse,
  RelicBanterThread,
  ReportFoundResponse,
  RevealedRelicHider,
  SafetySettings,
  SendBanterReplyResponse,
  ShareCommentResponse,
  StartBanterHuntResponse,
  StartCounterHuntResponse,
  StartNewDiveResponse,
  SubmitHideResponse,
  SyncSeekResponse,
  ThreadCommentsResponse,
  ThreadSquadComment,
  TrenchBountySpot,
  TrenchInitResponse,
  UpdateSafetyResponse,
  UpdateTeaseResponse,
} from '../shared/api';
import { selectClosestRankedRivals } from '../shared/huntMatching';
import { PLAYFUL_BANTER_PRESETS, sanitizeAndScreenUserText } from '../shared/textSafety';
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
const challengeBanner = document.getElementById('challenge-banner');
const challengeBannerText = document.getElementById('challenge-banner-text');
const rawChallengeSkipBtn = document.getElementById('challenge-skip-btn');
const challengeSkipBtn =
  rawChallengeSkipBtn instanceof HTMLButtonElement ? rawChallengeSkipBtn : null;
const missionBanner = document.getElementById('mission-banner');
const missionStep = document.getElementById('mission-step');
const missionSub = document.getElementById('mission-sub');
const sonarStrip = document.getElementById('sonar-strip');
const hydrophonePill = document.getElementById('hydrophone-pill');
const hiderRevealToast = document.getElementById('hider-reveal-toast');
const hiderRevealText = document.getElementById('hider-reveal-text');
const hiderRevealReplyBtn = document.getElementById('hider-reveal-reply-btn');
const hiderRevealBlockBtn = document.getElementById('hider-reveal-block-btn');
const calloutEl = document.getElementById('callout');
const bottleToast = document.getElementById('bottle-toast');
const bottleToastText = document.getElementById('bottle-toast-text');
const bottleToastBanterBtn = document.getElementById('bottle-toast-banter-btn');
const bottleToastBlockBtn = document.getElementById('bottle-toast-block-btn');
const rawHudTipBtn = document.getElementById('hud-tip-btn');
const hudTipBtn = rawHudTipBtn instanceof HTMLButtonElement ? rawHudTipBtn : null;
const rawFinishHideBtn = document.getElementById('finish-hide-btn');
const finishHideBtn = rawFinishHideBtn instanceof HTMLButtonElement ? rawFinishHideBtn : null;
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

// Lobby elements (2 clean tabs: Challenges & Leaderboards — zero squad picker)
const lobbyOverlay = document.getElementById('lobby-overlay');
const lobbyTrenchKicker = document.getElementById('lobby-trench-kicker');
const lobbyTitle = document.getElementById('lobby-title');
const lobbyCountdown = document.getElementById('lobby-countdown');
const lobbyViewInvites = document.getElementById('lobby-view-invites');
const lobbyViewRanks = document.getElementById('lobby-view-ranks');
const lobbyPaneInvites = document.getElementById('lobby-pane-invites');
const lobbyPaneRanks = document.getElementById('lobby-pane-ranks');
const lobbyPassportBar = document.getElementById('lobby-passport-bar');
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

// Banter, Reveals, Bottles & Safety modal elements
const squadOverlay = document.getElementById('squad-overlay');
const squadModalTitle = document.getElementById('squad-modal-title');
const squadCloseBtn = document.getElementById('squad-close-btn');
const squadDiveBtn = document.getElementById('squad-dive-btn');
const msgTabReveals = document.getElementById('msg-tab-reveals');
const msgTabBottles = document.getElementById('msg-tab-bottles');
const msgTabSafety = document.getElementById('msg-tab-safety');
const msgPaneReveals = document.getElementById('msg-pane-reveals');
const msgPaneBottles = document.getElementById('msg-pane-bottles');
const msgPaneSafety = document.getElementById('msg-pane-safety');
const rawBanterRefreshBtn = document.getElementById('banter-refresh-btn');
const banterRefreshBtn =
  rawBanterRefreshBtn instanceof HTMLButtonElement ? rawBanterRefreshBtn : null;
const banterThreadsList = document.getElementById('banter-threads-list');
const rawQuietModeBtn = document.getElementById('quiet-mode-btn');
const quietModeBtn = rawQuietModeBtn instanceof HTMLButtonElement ? rawQuietModeBtn : null;
const blockedUsersList = document.getElementById('blocked-users-list');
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
const debriefBanterPresets = document.getElementById('debrief-banter-presets');
const rawDebriefQuip = document.getElementById('debrief-quip-input');
const debriefQuipInput = rawDebriefQuip instanceof HTMLInputElement ? rawDebriefQuip : null;
const rawSaveTeaseBtn = document.getElementById('save-tease-btn');
const saveTeaseBtn = rawSaveTeaseBtn instanceof HTMLButtonElement ? rawSaveTeaseBtn : null;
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
let banterThreads: RelicBanterThread[] = [];
let safetySettings: SafetySettings = { quietMode: false, blockedUsers: [] };
let msgModalTab: 'reveals' | 'bottles' | 'safety' = 'reveals';
let lastRevealedToastUsername: string | null = null;
let lastBottleToastAuthor: string | null = null;
let pendingChallengeAfterHide: { groupId: string; note: string } | null = null;
let lobbyViewTab: 'invites' | 'ranks' = 'invites';
let debriefViewTab: 'summary' | 'ranks' = 'summary';
let lastLobbyRefreshMs = 0;
let lobbyRefreshInFlight = false;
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
  hiddenSeatIndices: number[];
  revealedHiders: RevealedRelicHider[];
  tippedSeatIndices: number[];
} | null = null;
let hudTipSeatIndex: number | null = null;
let hudTipTimer: number | null = null;
let hiderRevealTimer: number | null = null;
let finishingDiveInFlight = false;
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

function showHiderRevealToast(hider: RevealedRelicHider): void {
  if (!hiderRevealToast || safetySettings.quietMode) return;
  const art = ARTIFACT_CATALOG[hider.kind];
  const olderTag = hider.isFromEarlierWindow ? ' · from an earlier dive' : '';
  const teasePart = hider.teaseNote
    ? ` 💬 "${hider.teaseNote}"`
    : ` (${hider.depthMeters}m · ${hider.zoneHint}${olderTag})`;
  lastRevealedToastUsername = hider.username;
  const msg = `🎯 FOUND u/${hider.username}'s ${art.emoji} ${art.shortName}!${teasePart}`;
  if (hiderRevealText) {
    hiderRevealText.textContent = msg;
  } else {
    hiderRevealToast.textContent = msg;
  }
  hiderRevealToast.classList.remove('hidden');
  if (hiderRevealTimer !== null) {
    window.clearTimeout(hiderRevealTimer);
  }
  hiderRevealTimer = window.setTimeout(() => {
    hiderRevealTimer = null;
    hiderRevealToast.classList.add('hidden');
  }, 8500);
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
  if (safetySettings.quietMode) return [];
  return counterHunts.filter(
    (ch) =>
      ch.newHiders.length > 0 &&
      !(activeGroup?.isCounterHunt && activeGroup.groupId === ch.groupId)
  );
}

function getActionableBanterNudges(): RelicBanterThread[] {
  if (safetySettings.quietMode) return [];
  return banterThreads.filter(
    (t) =>
      t.canHuntNewSpot &&
      t.banterId !== activeGroup?.nudgeBanterId
  );
}

function syncIncomingInviteBadge(): void {
  const chCount = getActionableCounterHunts().length;
  const directCount = safetySettings.quietMode ? 0 : getActionableDirectInvites().length;
  const anyOpenCount = safetySettings.quietMode ? 0 : getActionableOpenInvites().length;
  const nudgeCount = getActionableBanterNudges().length;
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
        icoEl.textContent = '⚔️';
        lblEl.textContent = directCount > 1 ? `CHAL (${directCount})` : 'CHALLENGE!';
      } else {
        icoEl.textContent = '🏆';
        lblEl.textContent = 'RANKS';
      }
    }
    lobbyBtn.title =
      chCount > 0
        ? `${chCount} Counter-Hunt${chCount === 1 ? '' : 's'} ready — rivals re-hid your relic!`
        : directCount > 0
          ? `${directCount} live Rival Challenge${directCount === 1 ? '' : 's'} waiting for you!`
          : anyOpenCount > 0
            ? `${anyOpenCount} Live Challenge${anyOpenCount === 1 ? '' : 's'} & Leaderboards`
            : 'Challenges & Leaderboards';
  }
  if (lobbyViewInvites) {
    const badgeCount = chCount + (directCount > 0 ? directCount : anyOpenCount);
    lobbyViewInvites.textContent =
      badgeCount > 0 ? `⚔️ CHALLENGES (${badgeCount})` : '⚔️ CHALLENGES';
  }
  if (squadBtn) {
    squadBtn.classList.toggle('has-invite', nudgeCount > 0 && !safetySettings.quietMode);
    const icoEl = squadBtn.querySelector('.hud-tile-ico');
    const lblEl = squadBtn.querySelector('.hud-tile-lbl');
    if (icoEl && lblEl) {
      if (safetySettings.quietMode) {
        icoEl.textContent = '🧘';
        lblEl.textContent = 'QUIET';
      } else if (nudgeCount > 0) {
        icoEl.textContent = '😈';
        lblEl.textContent = `REVEAL (${nudgeCount})`;
      } else {
        icoEl.textContent = '💬';
        lblEl.textContent = 'BANTER';
      }
    }
    squadBtn.title = safetySettings.quietMode
      ? 'Quiet Reef ON (Solo / No Nudges) — tap to adjust safety settings'
      : nudgeCount > 0
        ? `${nudgeCount} rival${nudgeCount === 1 ? '' : 's'} re-hid your relic — tap to banter or hunt back!`
        : 'Hider Reveals, Playful Banter, 3D Bottles & Safety';
  }
  if (msgTabReveals) {
    const cnt = banterThreads.length;
    msgTabReveals.textContent = cnt > 0 ? `🎯 REVEALS (${cnt})` : '🎯 REVEALS';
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
  banterThreads = raw.banterThreads ?? [];
  safetySettings = raw.safety ?? { quietMode: false, blockedUsers: [] };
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
      '<span class="rival-peer-rank">RIVAL MATCHING</span><span class="rival-peer-score">More divers are joining this reef — you can still post an open challenge!</span>';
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
  lobbyViewInvites?.classList.toggle('active', lobbyViewTab === 'invites');
  lobbyViewRanks?.classList.toggle('active', lobbyViewTab === 'ranks');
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

  // 1. Living Counter-Hunts (when someone found & re-hid your relic!)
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
        const rivalNames = Array.from(new Set(ch.newHiders.map((nh) => `u/${nh.username}`))).join(' & ');
        title.textContent = `⚔️ ${rivalNames} re-hid ${cnt > 1 ? `${cnt} relics` : 'your relic'}!`;

        const sub = document.createElement('div');
        sub.className = 'invite-sub';
        const hiderDesc = ch.newHiders
          .map((nh) => {
            const art = ARTIFACT_CATALOG[nh.kind];
            return `${art.emoji} ${art.shortName} (~${nh.depthMeters}m)`;
          })
          .join(' · ');
        sub.textContent = `${hiderDesc} — hunt them back!`;

        meta.append(title, sub);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'counterhunt-btn';
        btn.textContent = cnt > 1 ? `⚔️ HUNT ${cnt} NEW` : '⚔️ HUNT BACK';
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

  // 2. Crystal-clear Challenge CTA label (Find 4 -> Re-Hide -> Challenge!)
  if (huntInviteSendBtn) {
    const peersCount = getEffectiveClosestRivals().length;
    const hasReadyHide = Boolean(
      (activeGroup &&
        ((activeGroup.hiddenSeatIndices?.length ?? 0) > 0 || activeGroup.myPlacement !== null)) ||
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
      'No active rival challenges right now — find the 4 relics, hide yours somewhere sneaky, and dare your 3 closest rivals above!';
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
    const taggedTxt =
      inv.invitedUsernames.length > 0
        ? `Dared: ${inv.invitedUsernames.map((u) => `u/${u}`).join(', ')}`
        : 'Open reef challenge';
    sub.textContent = inv.note ? `"${inv.note}" · ${taggedTxt}` : taggedTxt;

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

    const alreadyHuntingThisHost = Boolean(
      activeGroup?.challengeHostUsername &&
        activeGroup.challengeHostUsername.toLowerCase() === inv.inviterUsername.toLowerCase()
    );

    if (alreadyHuntingThisHost) {
      actionBtnEl.textContent = '▶ RESUME HUNT';
      actionBtnEl.addEventListener('click', () => {
        closeAllOverlays();
      });
    } else if (inv.isMine) {
      actionBtnEl.textContent = '✓ LIVE';
      actionBtnEl.addEventListener('click', () => {
        if (activeGroup && activeGroup.groupId === inv.groupId) {
          closeAllOverlays();
        } else {
          showToast('Your hidden relic stays live until a diver finds it — you’ll get alerted when they do!');
        }
      });
    } else if (inv.status === 'open' || inv.status === 'full' || inv.status === 'joined') {
      actionBtnEl.textContent = '⚔️ ACCEPT & HUNT';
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
  playerRank: number | null;
  playerBest: number | null;
}): string[] {
  const { username, dailyLeader, weeklyLeader, topBounty, playerRank, playerBest } = params;
  const tag = username && username !== 'diver' ? `u/${username}` : 'Diver';
  const lines: string[] = [];

  if (dailyLeader && dailyLeader.username !== username) {
    if (playerRank && playerRank > 1 && playerBest !== null) {
      const gap = Math.max(1, dailyLeader.score - playerBest);
      lines.push(`${tag}, ${gap.toLocaleString()} pts off #1 — beat u/${dailyLeader.username} 🔥`);
    }
    lines.push(`${tag}, u/${dailyLeader.username} bet you miss their hidden relic 👀`);
  } else if (dailyLeader && dailyLeader.username === username) {
    lines.push(`👑 ${tag} holds #1 — re-hide a relic they’ll never crack!`);
  }

  if (topBounty && topBounty.hiderUsername !== username) {
    const art = ARTIFACT_CATALOG[topBounty.kind];
    lines.push(`🚨 Nobody found u/${topBounty.hiderUsername}'s ${art.emoji} yet — crack it! 💀`);
  }

  if (weeklyLeader && weeklyLeader.username !== username) {
    lines.push(`${tag}, steal Weekly #1 from u/${weeklyLeader.username} 🏆`);
  }

  lines.push(`${tag}, find all 4 hidden relics · re-hide yours & tease the reef 👀`);
  lines.push(`${tag}, bet you swim right past the plane wreck stash ✈️💀`);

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
}): void {
  const { dive, player, snoovatarUrl, trenchBoard, dailyBoard, weekBoard, bounties } =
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

  splashCalloutLines = buildPersonalizedRagebaitHooks({
    username: player.username,
    dailyLeader,
    weeklyLeader,
    topBounty,
    playerRank: player.trenchRank,
    playerBest: player.trenchBestScore,
  });
  const topBanterNudge = getActionableBanterNudges()[0] ?? null;
  const topCounterHunt = getActionableCounterHunts()[0] ?? null;
  const directSplashInvite = safetySettings.quietMode ? null : (getActionableDirectInvites()[0] ?? null);
  const openSplashInvite =
    directSplashInvite ?? (safetySettings.quietMode ? null : (getActionableOpenInvites()[0] ?? null));
  if (safetySettings.quietMode) {
    splashCalloutLines = [
      '🧘 Quiet Reef ON — explore, find & hide relics in total peace!',
      ...splashCalloutLines,
    ];
  } else if (topBanterNudge) {
    const art = ARTIFACT_CATALOG[topBanterNudge.relicKind];
    const tauntSnippet = topBanterNudge.finderTaunt ? ` "${topBanterNudge.finderTaunt}"` : '';
    splashCalloutLines.unshift(
      `😈 u/${topBanterNudge.finderUsername} cracked your ${art.emoji} & re-hid it!${tauntSnippet}`
    );
  } else if (topCounterHunt && topCounterHunt.newHiders[0]) {
    const firstHider = topCounterHunt.newHiders[0];
    splashCalloutLines.unshift(
      `⚔️ u/${firstHider.username} re-hid your relic — hunt them back!`
    );
  } else if (directSplashInvite) {
    splashCalloutLines.unshift(
      `⚔️ u/${directSplashInvite.inviterUsername} challenged you to find their hidden relic!`
    );
  } else if (openSplashInvite) {
    splashCalloutLines.unshift(
      `⚔️ u/${openSplashInvite.inviterUsername} hid a relic & dared the reef to find it!`
    );
  }
  splashCalloutIdx = 0;
  if (splashCalloutText && splashCalloutLines[0]) {
    splashCalloutText.textContent = splashCalloutLines[0];
  }

  // 4. Explicit Leaderboard (Today / Weekly) + Weekly Highlight bar
  renderSplashRivalsStrip();

  // 5. Crisp Start CTA label (respects Quiet Reef Mode, prioritizes Banter Nudges & Counter-Hunts!)
  if (splashStartLabel) {
    if (safetySettings.quietMode) {
      splashStartLabel.textContent = '🧘 ENTER QUIET REEF';
    } else if (topBanterNudge) {
      const art = ARTIFACT_CATALOG[topBanterNudge.relicKind];
      const fName =
        topBanterNudge.finderUsername.length <= 11
          ? `u/${topBanterNudge.finderUsername}`
          : 'RIVAL';
      splashStartLabel.textContent = `😈 HUNT ${fName}'S ${art.emoji}`;
    } else if (topCounterHunt && topCounterHunt.newHiders[0]) {
      const hName =
        topCounterHunt.newHiders[0].username.length <= 12
          ? `u/${topCounterHunt.newHiders[0].username}`
          : 'RIVAL';
      splashStartLabel.textContent = `⚔️ HUNT ${hName} BACK`;
    } else if (directSplashInvite) {
      const hostShort =
        directSplashInvite.inviterUsername.length <= 13
          ? `u/${directSplashInvite.inviterUsername}`
          : 'RIVAL';
      splashStartLabel.textContent = `⚔️ HUNT ${hostShort}'S REEF`;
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
        banterThreads = typed.banterThreads ?? banterThreads;
        if (typed.safety) safetySettings = typed.safety;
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
          showToast('Challenges & leaderboards refreshed!');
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
    if (hudSquadPill) hudSquadPill.textContent = '🌊 REEF HUNT';
    challengeBanner?.classList.add('hidden');
    return;
  }
  if (hudSquadPill) {
    if (safetySettings.quietMode || activeGroup.isQuietDive) {
      hudSquadPill.textContent = '🧘 QUIET REEF';
    } else if (activeGroup.nudgeBanterId && activeGroup.challengeHostUsername) {
      hudSquadPill.textContent = `😈 NUDGE · u/${activeGroup.challengeHostUsername}`;
    } else if (activeGroup.challengeHostUsername) {
      hudSquadPill.textContent = `⚔️ VS u/${activeGroup.challengeHostUsername}`;
    } else if (activeGroup.isCounterHunt) {
      hudSquadPill.textContent = '⚔️ COUNTER-HUNT';
    } else {
      hudSquadPill.textContent = '🌊 REEF HUNT';
    }
  }

  if (challengeBanner) {
    const showNudge =
      !safetySettings.quietMode &&
      !activeGroup.isQuietDive &&
      Boolean(activeGroup.challengeHostUsername || activeGroup.isCounterHunt);
    if (showNudge) {
      let bannerMsg: string;
      if (activeGroup.nudgeBanterId && activeGroup.challengeHostUsername) {
        const artTag = activeGroup.nudgeRelicKind
          ? ` (${ARTIFACT_CATALOG[activeGroup.nudgeRelicKind].emoji})`
          : '';
        const notePart = activeGroup.challengeNote ? ` · "${activeGroup.challengeNote}"` : '';
        bannerMsg = `😈 NUDGE FROM u/${activeGroup.challengeHostUsername}${artTag}${notePart}`;
      } else if (activeGroup.challengeHostUsername) {
        const notePart = activeGroup.challengeNote ? ` · "${activeGroup.challengeNote}"` : '';
        bannerMsg = `⚔️ CHALLENGE FROM u/${activeGroup.challengeHostUsername}${notePart}`;
      } else {
        bannerMsg = `⚔️ COUNTER-HUNT · TRACK DOWN YOUR RIVAL'S NEW HIDE!`;
      }
      if (challengeBannerText) {
        challengeBannerText.textContent = bannerMsg;
      } else {
        challengeBanner.textContent = bannerMsg;
      }
      challengeBanner.classList.remove('hidden');
    } else {
      challengeBanner.classList.add('hidden');
    }
  }

  const foundSet = new Set(activeGroup.foundSeatIndices);
  const hiddenSet = new Set(activeGroup.hiddenSeatIndices ?? []);
  const mySeat = activeGroup.mySeatIndex;
  const inHideStep = activeGroup.phase === 'hide';

  for (const slot of relicSlots) {
    const kind = slot.dataset.relic as ArtifactKind | undefined;
    if (!kind) continue;
    const entry = ARTIFACT_CATALOG[kind];
    if (inHideStep) {
      const isSelected = entry.seatIndex === mySeat;
      const isRehidden = hiddenSet.has(entry.seatIndex);
      slot.classList.toggle('mine', isSelected);
      slot.classList.toggle('found', isRehidden);
      slot.style.cursor = 'pointer';
      slot.title = isRehidden
        ? `${entry.shortName} (Re-Hidden ✓ — tap to move)`
        : isSelected
          ? `HIDING NOW: ${entry.shortName}`
          : `Tap to hold & hide ${entry.shortName}`;
    } else {
      const isCollected = foundSet.has(entry.seatIndex);
      slot.classList.toggle('mine', false);
      slot.classList.toggle('found', isCollected);
      slot.style.cursor = 'default';
      slot.title = isCollected
        ? `${entry.shortName} (Found ✓)`
        : `${entry.shortName} (Hidden in reef)`;
    }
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
    txt.textContent = `#${entry.rank} u/${entry.username} (${entry.groupsCompleted} dives)`;
    left.appendChild(txt);

    const right = document.createElement('span');
    right.className = 'podium-score';
    right.textContent = `${entry.medal} · ${entry.score.toLocaleString()}`;
    row.append(left, right);
    container.appendChild(row);
  }
}

function renderLobbyOverlay(
  preferredTab?: 'invites' | 'ranks',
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
    lobbyTrenchKicker.textContent = `TIDEVAULT · ${activeDive.trenchName.toUpperCase()} · ${activeDive.modifier.badge}`;
  }
  if (lobbyCountdown) {
    lobbyCountdown.textContent = `${formatTrenchRemaining(activeDive.endMs)} left`;
  }
  if (lobbyTitle) {
    lobbyTitle.textContent = activeGroup?.challengeHostUsername
      ? `⚔️ CHALLENGE FROM u/${activeGroup.challengeHostUsername}`
      : 'CHALLENGES & RANKS';
  }
  if (lobbyDiveBtn) {
    lobbyDiveBtn.textContent = activeGroup ? '🌊 RESUME DIVE →' : '🌊 DIVE IN REEF →';
  }

  renderPassportInto(lobbyPassportBar);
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

async function handleStartNewDive(forceQuiet = false): Promise<ActiveGroupSession | null> {
  audio.unlockFromGesture();
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock?.();
  }
  pendingChallengeAfterHide = null;

  if (!offlineMode) {
    try {
      const res = await fetch('/api/dive/new', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forceQuiet }),
      });
      const raw: unknown = await res.json();
      if (isRecordObj(raw) && raw.type === 'start-new-dive') {
        const data = raw as StartNewDiveResponse;
        if (data.ok && data.activeGroup) {
          activeGroup = data.activeGroup;
          closestRivals = data.closestRivals;
          huntInvites = data.huntInvites;
          counterHunts = data.counterHunts;
          syncIncomingInviteBadge();
          startMatchFromActiveGroup(true);
          return activeGroup;
        }
      }
    } catch {
      // Fall through to local offline Seek-4 reef
    }
  }

  // Offline local Seek-4 fallback (all 4 sneaky tucked-away default hiding spots!)
  const seq = offlineGroupSeq++;
  const gId = `${activeDive.trenchId}-local-d${seq}`;
  const gName = generateGroupName(seq, activeDive.seed);
  const placements = generateBotPlacementsForGroup(activeDive, activeDive.seed ^ (seq * 2654435761));
  activeGroup = {
    trenchId: activeDive.trenchId,
    groupId: gId,
    groupName: gName,
    mySeatIndex: 0,
    myArtifactKind: getArtifactForSeat(0).id,
    phase: 'seek',
    humanMembers: [playerState.username],
    openSeatsCount: 3,
    myPlacement: null,
    myHiddenPlacements: [],
    hiddenSeatIndices: [],
    totalTargets: GROUP_MAX_PLAYERS,
    targetPlacements: placements,
    revealedHiders: [],
    foundSeatIndices: [],
    tippedSeatIndices: [],
    bottles: [],
    ...(forceQuiet || safetySettings.quietMode ? { isQuietDive: true } : {}),
    seekStartedAtMs: Date.now(),
    sonarPingsUsed: 0,
    hideDefenseScore: 0,
    seekTotalScore: 0,
    totalScore: 0,
  };
  startMatchFromActiveGroup(true);
  return activeGroup;
}

async function handleFinishDive(): Promise<void> {
  if (!activeGroup || finishingDiveInFlight) return;
  const hiddenCount = activeGroup.hiddenSeatIndices?.length ?? (activeGroup.myPlacement ? 1 : 0);
  if (hiddenCount === 0) {
    showCallout('📍 Hide at least 1 relic somewhere sneaky before finishing!', 3200);
    return;
  }
  finishingDiveInFlight = true;
  if (finishHideBtn) {
    finishHideBtn.disabled = true;
    finishHideBtn.textContent = 'FINISHING…';
  }

  const snapGroup = activeGroup;
  const primaryHide = snapGroup.myHiddenPlacements?.[0] ?? snapGroup.myPlacement;
  const snapPlacementHint = primaryHide
    ? {
        surfaceType: primaryHide.surfaceType,
        depthMeters: Math.round(Math.max(4, -primaryHide.y)),
        zoneHint: primaryHide.zoneHint,
      }
    : null;
  const snapSeekSec = Math.max(1, sim?.getSeekElapsedSec() ?? 45);
  const snapPings = snapGroup.sonarPingsUsed;
  const snapFound = [...snapGroup.foundSeatIndices];
  const snapHidden = [...(snapGroup.hiddenSeatIndices ?? [snapGroup.mySeatIndex])];
  const snapRevealed = [...(snapGroup.revealedHiders ?? [])];
  const snapTipped = [...(snapGroup.tippedSeatIndices ?? [])];

  if (!offlineMode) {
    try {
      const res = await fetch('/api/group/finish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trenchId: activeDive.trenchId,
          groupId: snapGroup.groupId,
          teaseNote: customQuipText || null,
        }),
      });
      if (res.ok) {
        const raw: unknown = await res.json();
        if (isRecordObj(raw) && raw.type === 'finish-dive') {
          const data = raw as FinishDiveResponse;
          playerState = data.player;
          honorsState = data.honors;
          trenchLeaderboard = data.trenchLeaderboard;
          cumulativeLeaderboard = data.cumulativeLeaderboard;
          if (data.weeklyLeaderboard) weeklyLeaderboard = data.weeklyLeaderboard;
          closestRivals = data.closestRivals;
          huntInvites = data.huntInvites;
          counterHunts = data.counterHunts;
          if (data.banterThreads) banterThreads = data.banterThreads;
          sim?.markMatchCompleted();
          const crackedNames = data.crackedHiders.map((h) => h.username);
          latestDebriefMeta = {
            groupId: snapGroup.groupId,
            groupName: snapGroup.groupName,
            mySeatIndex: snapHidden[0] ?? snapGroup.mySeatIndex,
            teammates: crackedNames,
            seekTimeSec: snapSeekSec,
            sonarPingsUsed: snapPings,
            breakdown: data.breakdown,
            placementHint: snapPlacementHint,
            foundSeatIndices: snapFound,
            hiddenSeatIndices: snapHidden,
            revealedHiders: data.crackedHiders,
            tippedSeatIndices: snapTipped,
          };
          finishingDiveInFlight = false;
          finishAndShowDebrief({
            breakdown: data.breakdown,
            shareText: data.shareText,
            seekTimeSec: snapSeekSec,
            isNewTrenchBest: data.isNewTrenchBest,
            isNewTrenchCrown: data.isNewTrenchCrown,
            newlyEarnedHonors: data.newlyEarnedHonors,
            crackedHiders: data.crackedHiders,
          });
          return;
        }
      }
    } catch {
      // Offline fallback below
    }
  }

  // Offline completion fallback
  const bestCraft = Math.max(
    ...(snapGroup.myHiddenPlacements ?? []).map((p) => p.craftScore),
    snapGroup.myPlacement?.craftScore ?? 750
  );
  const localBreakdown = calculateGroupScore({
    mySeatIndex: snapHidden[0] ?? snapGroup.mySeatIndex,
    foundCount: GROUP_MAX_PLAYERS,
    targetCount: GROUP_MAX_PLAYERS,
    seekTimeSec: snapSeekSec,
    sonarPingsUsed: snapPings,
    hideCraftScore: bestCraft,
    hideDefenseScore: snapGroup.hideDefenseScore,
    completedAll: true,
    modifierBonus: activeDive.modifier.completionBonusPts,
  });
  sim?.markMatchCompleted();
  latestDebriefMeta = {
    groupId: snapGroup.groupId,
    groupName: snapGroup.groupName,
    mySeatIndex: snapHidden[0] ?? snapGroup.mySeatIndex,
    teammates: snapRevealed.map((h) => h.username),
    seekTimeSec: snapSeekSec,
    sonarPingsUsed: snapPings,
    breakdown: localBreakdown,
    placementHint: snapPlacementHint,
    foundSeatIndices: snapFound,
    hiddenSeatIndices: snapHidden,
    revealedHiders: snapRevealed,
    tippedSeatIndices: snapTipped,
  };
  const shareText = buildGroupShareText({
    dive: activeDive,
    groupName: snapGroup.groupName,
    mySeatIndex: snapHidden[0] ?? snapGroup.mySeatIndex,
    teammates: snapRevealed.map((h) => h.username),
    seekTimeSec: snapSeekSec,
    sonarPingsUsed: snapPings,
    breakdown: localBreakdown,
    placementHint: snapPlacementHint,
    customQuip: customQuipText,
  });
  playerState.groupsCompletedInTrench += 1;
  playerState.groupsCompletedToday += 1;
  playerState.cumulativeTodayScore += localBreakdown.totalScore;
  playerState.trenchBestScore = Math.max(playerState.trenchBestScore ?? 0, localBreakdown.totalScore);
  finishingDiveInFlight = false;
  finishAndShowDebrief({
    breakdown: localBreakdown,
    shareText,
    seekTimeSec: snapSeekSec,
    isNewTrenchBest: true,
    isNewTrenchCrown: false,
    newlyEarnedHonors: [],
    crackedHiders: snapRevealed,
  });
}

async function handleSaveRelicTease(noteOverride?: string, showFeedback = true): Promise<void> {
  const screened = sanitizeAndScreenUserText(noteOverride ?? customQuipText, 120);
  if (!screened.ok) {
    if (showFeedback) showToast(screened.reason ?? 'Keep banter playful & reef-friendly!');
    return;
  }
  const note = screened.text;
  if (!note) {
    if (showFeedback) showToast('Type a playful taunt (or tap a banter chip above) first!');
    return;
  }
  const targetGroupId = latestShareGroupId ?? latestDebriefMeta?.groupId ?? activeGroup?.groupId ?? '';
  if (!targetGroupId) return;

  const hasCrackedRivals = Boolean((latestDebriefMeta?.revealedHiders?.length ?? 0) > 0);
  const idleLabel = hasCrackedRivals ? '😈 TAUNT' : '😈 SAVE';

  if (saveTeaseBtn && showFeedback) {
    saveTeaseBtn.disabled = true;
    saveTeaseBtn.textContent = '…';
  }
  if (!offlineMode) {
    try {
      if (hasCrackedRivals) {
        const res = await fetch('/api/banter/taunt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            trenchId: activeDive.trenchId,
            groupId: targetGroupId,
            text: note,
            postToReddit: true,
          }),
        });
        const raw: unknown = await res.json();
        if (isRecordObj(raw) && raw.type === 'rehide-taunt') {
          const data = raw as PostRehideTauntResponse;
          if (data.banterThreads) banterThreads = data.banterThreads;
          syncIncomingInviteBadge();
          if (showFeedback) {
            showToast(data.message);
            if (saveTeaseBtn) {
              saveTeaseBtn.textContent = data.ok ? 'SENT ✓' : idleLabel;
              saveTeaseBtn.disabled = false;
            }
          }
          return;
        }
      } else {
        const res = await fetch('/api/relic/tease', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            trenchId: activeDive.trenchId,
            groupId: targetGroupId,
            teaseNote: note,
          }),
        });
        const raw: unknown = await res.json();
        if (isRecordObj(raw) && raw.type === 'update-tease') {
          const data = raw as UpdateTeaseResponse;
          if (showFeedback) {
            showToast(data.message);
            if (saveTeaseBtn) {
              saveTeaseBtn.textContent = data.ok ? 'SAVED ✓' : idleLabel;
              saveTeaseBtn.disabled = false;
            }
          }
          return;
        }
      }
    } catch {
      // Non-fatal
    }
  }
  if (showFeedback) {
    showToast('😈 Playful taunt attached to your hidden relic & found-spot bottle!');
    if (saveTeaseBtn) {
      saveTeaseBtn.textContent = 'SENT ✓';
      saveTeaseBtn.disabled = false;
    }
  }
}

async function handleSendBanterReply(
  banterId: string,
  text: string,
  triggerBtn?: HTMLButtonElement | null
): Promise<boolean> {
  const screened = sanitizeAndScreenUserText(text, 160);
  if (!screened.ok) {
    showToast(screened.reason ?? 'Keep banter playful & reef-friendly!');
    return false;
  }
  if (screened.text.length < 2) {
    showToast('Type a quick playful reply (2+ chars)!');
    return false;
  }
  const idleLbl = triggerBtn?.textContent ?? '💬 REPLY';
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = '…';
  }
  if (!offlineMode) {
    try {
      const res = await fetch('/api/banter/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ banterId, text: screened.text, postToReddit: true }),
      });
      const raw: unknown = await res.json();
      if (isRecordObj(raw) && raw.type === 'banter-reply') {
        const data = raw as SendBanterReplyResponse;
        if (data.banterThreads) banterThreads = data.banterThreads;
        syncIncomingInviteBadge();
        renderBanterInbox();
        showToast(data.message);
        if (triggerBtn) {
          triggerBtn.disabled = false;
          triggerBtn.textContent = idleLbl;
        }
        return data.ok;
      }
    } catch {
      showToast('Could not send banter reply right now.');
    }
  } else {
    const target = banterThreads.find((t) => t.banterId === banterId);
    if (target) {
      target.replies.push({
        id: `local-${Date.now()}`,
        author: playerState.username,
        text: screened.text,
        createdAtMs: Date.now(),
      });
      renderBanterInbox();
      showToast('💬 Reply sent (offline preview)!');
    }
  }
  if (triggerBtn) {
    triggerBtn.disabled = false;
    triggerBtn.textContent = idleLbl;
  }
  return false;
}

async function handleStartBanterHunt(banterId: string): Promise<void> {
  audio.unlockFromGesture();
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock?.();
  }
  pendingChallengeAfterHide = null;
  if (!offlineMode) {
    try {
      const res = await fetch('/api/banter/hunt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ banterId }),
      });
      const raw: unknown = await res.json();
      if (isRecordObj(raw) && raw.type === 'start-banter-hunt') {
        const data = raw as StartBanterHuntResponse;
        if (data.banterThreads) banterThreads = data.banterThreads;
        showToast(data.message);
        if (data.ok && data.activeGroup) {
          activeGroup = data.activeGroup;
          syncIncomingInviteBadge();
          startMatchFromActiveGroup(true);
          return;
        }
        syncIncomingInviteBadge();
        renderBanterInbox();
        return;
      }
    } catch {
      showToast('Could not launch hunt right now.');
    }
    return;
  }
  await handleStartNewDive();
}

async function handleUpdateSafety(params: {
  action: 'set_quiet' | 'block_user' | 'unblock_user';
  quietMode?: boolean;
  username?: string;
}): Promise<void> {
  if (!offlineMode) {
    try {
      const res = await fetch('/api/safety/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const raw: unknown = await res.json();
      if (isRecordObj(raw) && raw.type === 'safety-update') {
        const data = raw as UpdateSafetyResponse;
        safetySettings = data.safety;
        showToast(data.message);
      }
    } catch {
      showToast('Could not save safety setting right now.');
      return;
    }
  } else {
    if (params.action === 'set_quiet') {
      safetySettings.quietMode = Boolean(params.quietMode);
      showToast(
        safetySettings.quietMode
          ? '🧘 Quiet Reef ON — roaming in total peace!'
          : '🌊 Quiet Reef OFF — banter & challenges back on!'
      );
    } else if (params.action === 'block_user' && params.username) {
      const clean = params.username.replace(/^u\//i, '').trim();
      if (clean && !safetySettings.blockedUsers.includes(clean)) {
        safetySettings.blockedUsers = [...safetySettings.blockedUsers, clean];
      }
      showToast(`🚫 Blocked u/${clean}.`);
    } else if (params.action === 'unblock_user' && params.username) {
      const lower = params.username.toLowerCase();
      safetySettings.blockedUsers = safetySettings.blockedUsers.filter(
        (u) => u.toLowerCase() !== lower
      );
      showToast(`✓ Unblocked u/${params.username}.`);
    }
  }

  // Immediately enforce updated safety state in the live 3D reef & UI!
  const blockedLower = new Set(safetySettings.blockedUsers.map((u) => u.toLowerCase()));
  banterThreads = safetySettings.quietMode
    ? []
    : banterThreads.filter(
        (t) =>
          !blockedLower.has(t.originalHider.toLowerCase()) &&
          !blockedLower.has(t.finderUsername.toLowerCase())
      );
  huntInvites = safetySettings.quietMode
    ? []
    : huntInvites.filter((inv) => !blockedLower.has(inv.inviterUsername.toLowerCase()));
  counterHunts = safetySettings.quietMode
    ? []
    : counterHunts.filter(
        (ch) => !ch.newHiders.every((nh) => blockedLower.has(nh.username.toLowerCase()))
      );

  if (safetySettings.quietMode) {
    hiderRevealToast?.classList.add('hidden');
    bottleToast?.classList.add('hidden');
    challengeBanner?.classList.add('hidden');
    if (activeGroup) {
      activeGroup.isQuietDive = true;
      activeGroup.bottles = [];
      sim?.syncMessageBottles([]);
      sim?.syncGhostTrails([]);
    }
  } else if (params.action === 'block_user' && activeGroup) {
    activeGroup.bottles = (activeGroup.bottles ?? []).filter(
      (b) =>
        !blockedLower.has(b.author.toLowerCase()) &&
        !(b.originalHider && blockedLower.has(b.originalHider.toLowerCase()))
    );
    sim?.syncMessageBottles(activeGroup.bottles);
    if (
      lastRevealedToastUsername &&
      blockedLower.has(lastRevealedToastUsername.toLowerCase())
    ) {
      hiderRevealToast?.classList.add('hidden');
    }
    if (lastBottleToastAuthor && blockedLower.has(lastBottleToastAuthor.toLowerCase())) {
      bottleToast?.classList.add('hidden');
    }
  }

  syncIncomingInviteBadge();
  syncSquadHeaderUI();
  renderSafetyPane();
  renderBanterInbox();
}

async function refreshBanterInbox(manual = false): Promise<void> {
  if (offlineMode) {
    renderBanterInbox();
    renderSafetyPane();
    return;
  }
  if (manual && banterRefreshBtn) {
    banterRefreshBtn.disabled = true;
    banterRefreshBtn.textContent = '…';
  }
  try {
    const res = await fetch('/api/banter/inbox');
    if (res.ok) {
      const raw: unknown = await res.json();
      if (isRecordObj(raw) && raw.type === 'banter-inbox') {
        const data = raw as GetBanterInboxResponse;
        banterThreads = data.banterThreads;
        safetySettings = data.safety;
        syncIncomingInviteBadge();
        syncSquadHeaderUI();
        renderBanterInbox();
        renderSafetyPane();
        if (manual) showToast('Synced reveals & Reddit comment replies!');
      }
    }
  } catch {
    if (manual) showToast('Could not sync reveals right now.');
  } finally {
    if (banterRefreshBtn) {
      banterRefreshBtn.disabled = false;
      banterRefreshBtn.textContent = '🔄 SYNC';
    }
  }
}

function syncMsgModalTabs(): void {
  msgTabReveals?.classList.toggle('active', msgModalTab === 'reveals');
  msgTabBottles?.classList.toggle('active', msgModalTab === 'bottles');
  msgTabSafety?.classList.toggle('active', msgModalTab === 'safety');
  msgPaneReveals?.classList.toggle('hidden', msgModalTab !== 'reveals');
  msgPaneBottles?.classList.toggle('hidden', msgModalTab !== 'bottles');
  msgPaneSafety?.classList.toggle('hidden', msgModalTab !== 'safety');
  const scrollBody = squadOverlay?.querySelector<HTMLElement>('.panel-scroll-body');
  if (scrollBody) scrollBody.scrollTop = 0;
}

function renderSafetyPane(): void {
  if (quietModeBtn) {
    quietModeBtn.classList.toggle('is-on', safetySettings.quietMode);
    quietModeBtn.textContent = safetySettings.quietMode ? '🧘 ON' : 'OFF';
  }
  if (!blockedUsersList) return;
  blockedUsersList.innerHTML = '';
  if (safetySettings.blockedUsers.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'banter-hint-note';
    empty.textContent =
      'No blocked divers. Tap 🚫 next to any diver’s name or bottle anytime to mute them permanently.';
    blockedUsersList.appendChild(empty);
    return;
  }
  for (const blockedName of safetySettings.blockedUsers) {
    const row = document.createElement('div');
    row.className = 'blocked-user-row';
    const lbl = document.createElement('span');
    lbl.textContent = `u/${blockedName}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mini-btn';
    btn.textContent = '✓ UNBLOCK';
    btn.addEventListener('click', () => {
      void handleUpdateSafety({ action: 'unblock_user', username: blockedName });
    });
    row.append(lbl, btn);
    blockedUsersList.appendChild(row);
  }
}

function renderBanterInbox(): void {
  if (!banterThreadsList) return;
  banterThreadsList.innerHTML = '';

  if (safetySettings.quietMode) {
    const quietMsg = document.createElement('div');
    quietMsg.className = 'banter-hint-note';
    quietMsg.textContent =
      '🧘 Quiet Reef Mode is ON — player reveals & banter are paused so you can roam in peace. Open 🛡️ SAFETY to turn it off anytime.';
    banterThreadsList.appendChild(quietMsg);
    return;
  }

  if (banterThreads.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'banter-hint-note';
    empty.textContent =
      'No hider reveals yet! Find another diver’s hidden relic & re-hide it to kick off playful banter here and in the Reddit comments.';
    banterThreadsList.appendChild(empty);
    return;
  }

  const meLower = playerState.username.toLowerCase();
  for (const thread of banterThreads) {
    const art = ARTIFACT_CATALOG[thread.relicKind];
    const iAmOriginalHider = thread.originalHider.toLowerCase() === meLower;
    const otherUser = iAmOriginalHider ? thread.finderUsername : thread.originalHider;

    const card = document.createElement('div');
    card.className = `banter-card${thread.canHuntNewSpot ? ' nudge-for-me' : ''}`;

    const head = document.createElement('div');
    head.className = 'banter-card-head';

    const metaWrap = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'banter-card-title';
    title.textContent = iAmOriginalHider
      ? `😈 u/${thread.finderUsername} found your ${art.emoji} ${art.shortName}!`
      : `🎯 You found u/${thread.originalHider}'s ${art.emoji} ${art.shortName}!`;

    const sub = document.createElement('div');
    sub.className = 'banter-card-sub';
    const foundSpotTxt = `Bottle stays at ${thread.foundAt.zoneHint} (~${thread.foundAt.depthMeters}m)`;
    const movedTxt = thread.newHideSpot
      ? ` · Re-hid ~${thread.newHideSpot.depthMeters}m (${thread.newHideSpot.craftScore} craft)`
      : ' · Ready to re-hide!';
    sub.textContent = `${foundSpotTxt}${movedTxt}`;
    metaWrap.append(title, sub);

    const blockBtn = document.createElement('button');
    blockBtn.type = 'button';
    blockBtn.className = 'toast-block-btn';
    blockBtn.title = `Mute & block u/${otherUser}`;
    blockBtn.textContent = '🚫';
    blockBtn.addEventListener('click', () => {
      void handleUpdateSafety({ action: 'block_user', username: otherUser });
    });

    head.append(metaWrap, blockBtn);
    card.appendChild(head);

    if (thread.finderTaunt) {
      const quote = document.createElement('div');
      quote.className = 'banter-taunt-quote';
      quote.textContent = `u/${thread.finderUsername}: "${thread.finderTaunt}"`;
      card.appendChild(quote);
    } else if (thread.originalTease) {
      const quote = document.createElement('div');
      quote.className = 'banter-taunt-quote';
      quote.textContent = `u/${thread.originalHider}: "${thread.originalTease}"`;
      card.appendChild(quote);
    }

    if (thread.replies.length > 0) {
      const repliesBox = document.createElement('div');
      repliesBox.className = 'banter-replies-box';
      for (const rep of thread.replies.slice(-5)) {
        const row = document.createElement('div');
        row.className = 'banter-reply-row';
        const authorStrong = document.createElement('strong');
        authorStrong.textContent = `u/${rep.author}: `;
        const bodySpan = document.createElement('span');
        bodySpan.textContent = rep.text;
        row.append(authorStrong, bodySpan);
        if (rep.fromReddit) {
          const src = document.createElement('span');
          src.className = 'banter-reply-src';
          src.textContent = '(Reddit)';
          row.appendChild(src);
        }
        repliesBox.appendChild(row);
      }
      card.appendChild(repliesBox);
    }

    const replyForm = document.createElement('div');
    replyForm.className = 'banter-reply-form';
    const replyInput = document.createElement('input');
    replyInput.type = 'text';
    replyInput.maxLength = 160;
    replyInput.className = 'social-input';
    replyInput.placeholder = `Reply to u/${otherUser} (syncs to Reddit comments)…`;
    const replyBtn = document.createElement('button');
    replyBtn.type = 'button';
    replyBtn.className = 'mini-btn';
    replyBtn.textContent = '💬 REPLY';
    replyBtn.addEventListener('click', () => {
      void (async () => {
        const ok = await handleSendBanterReply(thread.banterId, replyInput.value, replyBtn);
        if (ok) replyInput.value = '';
      })();
    });
    replyForm.append(replyInput, replyBtn);
    card.appendChild(replyForm);

    const actionsRow = document.createElement('div');
    actionsRow.className = 'banter-card-actions';

    const quickRow = document.createElement('div');
    quickRow.className = 'banter-presets-row';
    quickRow.style.marginBottom = '0';
    for (const preset of PLAYFUL_BANTER_PRESETS.slice(0, 3)) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'banter-preset-chip';
      chip.textContent = preset.label;
      chip.addEventListener('click', () => {
        replyInput.value = preset.text;
        replyInput.focus();
      });
      quickRow.appendChild(chip);
    }
    actionsRow.appendChild(quickRow);

    if (thread.canHuntNewSpot) {
      const huntBtn = document.createElement('button');
      huntBtn.type = 'button';
      huntBtn.className = 'counterhunt-btn';
      huntBtn.textContent = `⚔️ HUNT u/${thread.finderUsername}'S SPOT`;
      huntBtn.addEventListener('click', () => {
        void handleStartBanterHunt(thread.banterId);
      });
      actionsRow.appendChild(huntBtn);
    }

    card.appendChild(actionsRow);
    banterThreadsList.appendChild(card);
  }
}

function renderDebriefBanterPresets(): void {
  if (!debriefBanterPresets) return;
  debriefBanterPresets.innerHTML = '';
  for (const preset of PLAYFUL_BANTER_PRESETS.slice(0, 4)) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'banter-preset-chip';
    chip.textContent = preset.label;
    chip.addEventListener('click', () => {
      customQuipText = preset.text;
      syncSocialComposerUI();
    });
    debriefBanterPresets.appendChild(chip);
  }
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
  const screenedNote = sanitizeAndScreenUserText(rawNote, 100);
  if (!screenedNote.ok) {
    showToast(screenedNote.reason ?? 'Keep banter playful & reef-friendly!');
    return;
  }
  const note = screenedNote.text;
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
        if (data.requiresHideFirst) {
          showToast(data.message);
          if (data.activeGroup) {
            pendingChallengeAfterHide = {
              groupId: data.activeGroup.groupId,
              note,
            };
            const sameGroup = activeGroup?.groupId === data.activeGroup.groupId;
            activeGroup = data.activeGroup;
            startMatchFromActiveGroup(!sameGroup);
          } else if (activeGroup) {
            pendingChallengeAfterHide = {
              groupId: activeGroup.groupId,
              note,
            };
            closeAllOverlays();
          } else {
            const started = await handleStartNewDive();
            if (started) {
              pendingChallengeAfterHide = {
                groupId: started.groupId,
                note,
              };
            }
          }
          showCallout(
            '📍 Find all 4 relics & hide yours first — your Rival Challenge posts automatically the instant you hide!',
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
            `⚔️ Challenge posted! You'll get alerted the instant a rival cracks or re-hides your relic!`,
            4800
          );
        } else if (data.ok) {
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
    await handleStartNewDive();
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
      hostHasHidden: Boolean(activeGroup.myPlacement || (activeGroup.hiddenSeatIndices?.length ?? 0) > 0),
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
            showCallout('⚡ Launched a fresh rematch hunt against your rival!', 4400);
          } else if (data.rankShifted) {
            showCallout('⚔️ Ranks shifted since challenge, but your challenge was honored!', 4200);
          }
          return;
        }
        syncIncomingInviteBadge();
        if (data.message.toLowerCase().includes('new 4-hour trench') || data.message.toLowerCase().includes('older 4-hour')) {
          cachedInit = null;
          await fetchTrenchInit(true);
          renderLobbyOverlay('invites', true);
          return;
        }
        renderLobbyOverlay('invites', true);
        return;
      }
    } catch {
      showToast('Could not accept challenge online right now.');
    }
    return;
  }

  // Offline fallback
  const inv = huntInvites.find((i) => i.inviteId === inviteId);
  await handleStartNewDive();
  if (inv && activeGroup) {
    activeGroup.challengeHostUsername = inv.inviterUsername;
    activeGroup.challengeNote = inv.note;
    syncSquadHeaderUI();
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
  const inHideStep = activeGroup?.phase === 'hide';
  const hiddenSet = new Set(activeGroup?.hiddenSeatIndices ?? []);
  const foundSet = new Set(activeGroup?.foundSeatIndices ?? []);

  for (const kind of ARTIFACT_SLOTS) {
    const def = ARTIFACT_CATALOG[kind];
    const isMine = inHideStep && myKind !== null && kind === myKind;
    const isHiddenNow = inHideStep && hiddenSet.has(def.seatIndex);
    const isFoundNow = !inHideStep && foundSet.has(def.seatIndex);
    const tag = inHideStep
      ? isHiddenNow
        ? 'HIDDEN ✓'
        : isMine
          ? 'RE-HIDE'
          : 'RE-HIDE'
      : isFoundNow
        ? 'FOUND ✓'
        : 'FIND';
    const chip = document.createElement('div');
    chip.className = `insight-art-chip ${isMine ? 'is-mine' : ''}`;
    chip.innerHTML = `
      <span class="insight-art-tag">${tag}</span>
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
    if (activeGroup?.challengeHostUsername) {
      loadingBiomePill.textContent = `⚔️ CHALLENGE FROM u/${activeGroup.challengeHostUsername}`;
    } else if (activeGroup) {
      const targetTotal = activeGroup.totalTargets ?? GROUP_MAX_PLAYERS;
      const rem = Math.max(0, targetTotal - activeGroup.foundSeatIndices.length);
      loadingBiomePill.textContent =
        activeGroup.phase === 'hide'
          ? `${activeDive.title.toUpperCase()} · STEP 2: RE-HIDE & RAGEBAIT`
          : `${activeDive.title.toUpperCase()} · STEP 1: FIND ${rem} RELIC${rem === 1 ? '' : 'S'}`;
    } else {
      loadingBiomePill.textContent = activeDive.title.toUpperCase();
    }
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
  hiderRevealToast?.classList.add('hidden');
  finishHideBtn?.classList.add('hidden');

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
  const isSeekFirst = !activeGroup.isCounterHunt;
  const totalTargets =
    activeGroup.totalTargets ??
    (activeGroup.isCounterHunt
      ? (activeGroup.counterHuntSeats?.length ?? activeGroup.targetPlacements.length)
      : Math.max(1, activeGroup.targetPlacements.length));

  sim.configureSession({
    phase: activeGroup.phase === 'hide' ? 'hide' : 'seek',
    mySeatIndex: activeGroup.mySeatIndex,
    myPlacement: activeGroup.myPlacement,
    myHiddenPlacements: activeGroup.myHiddenPlacements ?? [],
    hiddenSeatIndices: activeGroup.hiddenSeatIndices ?? [],
    targetPlacements: activeGroup.targetPlacements,
    foundSeatIndices: activeGroup.foundSeatIndices,
    totalTargets,
    seekFirstMode: isSeekFirst,
    sonarPingsUsed: activeGroup.sonarPingsUsed,
    resetPosition,
  });
  sim.syncMessageBottles(activeGroup.bottles ?? []);
  sim.syncGhostTrails(activeGroup.ghostTrails ?? []);

  syncSquadHeaderUI();
  subscribeGroupChannel(activeGroup.groupId);

  triggerMissionFlash(5600);

  if (activeGroup.challengeHostUsername) {
    showCallout(
      `⚔️ CHALLENGE FROM u/${activeGroup.challengeHostUsername}: Find all 4 relics (including theirs), then re-hide & ragebait!`,
      5400
    );
  } else if (activeGroup.isCounterHunt) {
    showCallout(
      `⚔️ COUNTER-HUNT: Track down your rival's newly re-hidden relic (+350 bonus)!`,
      5200
    );
  } else if (activeGroup.phase === 'hide') {
    const entry = getArtifactForSeat(activeGroup.mySeatIndex);
    showCallout(
      `STEP 2 · RE-HIDE: Tuck ${entry.emoji} ${entry.shortName} somewhere sneaky, then drop your ragebait!`,
      4800
    );
  } else {
    showCallout(
      `STEP 1 · ${activeDive.modifier.badge}: Find all 4 hidden relics across wrecks, plane, + wings & cliff ledges!`,
      4800
    );
  }

  if (!journeyActive) {
    journeyActive = true;
    void telemetry.startJourney().catch(() => {});
  }
}

async function handleHidePlaced(submission: PendingHideSubmission): Promise<void> {
  if (!activeGroup) return;
  const placedSeat = submission.seatIndex;
  const entry = getArtifactForSeat(placedSeat);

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

  const snapSeekSec = Math.max(1, sim?.getSeekElapsedSec() ?? 45);
  const snapPings = activeGroup.sonarPingsUsed;
  const snapFound = [...activeGroup.foundSeatIndices];
  const snapTipped = [...(activeGroup.tippedSeatIndices ?? [])];
  const snapGroupId = activeGroup.groupId;
  const snapGroupName = activeGroup.groupName;

  if (!offlineMode) {
    try {
      const res = await fetch('/api/group/hide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trenchId: activeDive.trenchId,
          groupId: activeGroup.groupId,
          seatIndex: placedSeat,
          teaseNote: customQuipText || null,
          placement: {
            x: submission.x,
            y: submission.y,
            z: submission.z,
            nx: submission.nx,
            ny: submission.ny,
            nz: submission.nz,
            yaw: submission.yaw,
            surfaceType: submission.surfaceType,
          },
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
          if (data.honors) honorsState = data.honors;
          if (data.openGroups) openGroups = data.openGroups;
          if (data.closestRivals) closestRivals = data.closestRivals;
          if (data.huntInvites) huntInvites = data.huntInvites;
          if (data.counterHunts) counterHunts = data.counterHunts;

          if (data.completedMatch && data.breakdown) {
            sim?.markMatchCompleted();
            const hiddenSeats = activeGroup.hiddenSeatIndices ?? [placedSeat];
            const primaryHide = activeGroup.myHiddenPlacements?.[0] ?? activeGroup.myPlacement;
            const crackedHiders = data.crackedHiders ?? activeGroup.revealedHiders ?? [];
            latestDebriefMeta = {
              groupId: snapGroupId,
              groupName: snapGroupName,
              mySeatIndex: placedSeat,
              teammates: crackedHiders.map((h) => h.username),
              seekTimeSec: snapSeekSec,
              sonarPingsUsed: snapPings,
              breakdown: data.breakdown,
              placementHint: primaryHide
                ? {
                    surfaceType: primaryHide.surfaceType,
                    depthMeters: Math.round(Math.max(4, -primaryHide.y)),
                    zoneHint: primaryHide.zoneHint,
                  }
                : null,
              foundSeatIndices: snapFound,
              hiddenSeatIndices: hiddenSeats,
              revealedHiders: crackedHiders,
              tippedSeatIndices: snapTipped,
            };
            finishAndShowDebrief({
              breakdown: data.breakdown,
              shareText: data.shareText ?? '',
              seekTimeSec: snapSeekSec,
              isNewTrenchBest: Boolean(data.isNewTrenchBest),
              isNewTrenchCrown: Boolean(data.isNewTrenchCrown),
              newlyEarnedHonors: data.newlyEarnedHonors ?? [],
              crackedHiders,
            });
            return;
          }

          // Advance hand to next unhidden relic so player can hide more OR click FINISH & RAGEBAIT!
          const hiddenSeats = activeGroup.hiddenSeatIndices ?? [placedSeat];
          const nextUnhidden = [0, 1, 2, 3].find((i) => !hiddenSeats.includes(i));
          if (nextUnhidden !== undefined) {
            activeGroup.mySeatIndex = nextUnhidden;
            activeGroup.myArtifactKind = getArtifactForSeat(nextUnhidden).id;
            sim?.setActiveHideSeat(nextUnhidden);
          }
          syncSquadHeaderUI();
          triggerMissionFlash(5200);

          const placedObj =
            activeGroup.myHiddenPlacements?.find((p) => p.seatIndex === placedSeat) ??
            activeGroup.myPlacement;
          const craftPts = placedObj?.craftScore ?? 0;

          if (pendingChallengeAfterHide && pendingChallengeAfterHide.groupId === activeGroup.groupId) {
            const queuedNote = pendingChallengeAfterHide.note;
            pendingChallengeAfterHide = null;
            showCallout(
              `${entry.emoji} ${entry.shortName} hidden (+${craftPts} craft)! Posting your Rival Challenge now…`,
              4400
            );
            void handleCreateHuntInvite(queuedNote, null, activeGroup.groupId);
          } else {
            showCallout(
              `${entry.emoji} ${entry.shortName} hidden (+${craftPts} craft)! Tap ✅ FINISH & RAGEBAIT or hide another relic!`,
              4800
            );
          }
          return;
        }
      }
    } catch {
      // Fallback gracefully below
    }
  }

  // Offline local Re-Hide update
  const localCraft = computeHideCraftScore(
    { x: submission.x, y: submission.y, z: submission.z, ny: submission.ny, surfaceType: submission.surfaceType },
    activeDive
  );
  const placedObj: ArtifactPlacement = {
    seatIndex: placedSeat,
    kind: entry.id,
    x: submission.x,
    y: submission.y,
    z: submission.z,
    nx: submission.nx,
    ny: submission.ny,
    nz: submission.nz,
    yaw: submission.yaw,
    surfaceType: submission.surfaceType,
    craftScore: localCraft,
    zoneHint: 'Canyon Cover',
  };
  activeGroup.myPlacement = placedObj;
  const prevHidden = activeGroup.hiddenSeatIndices ?? [];
  const nextHidden = prevHidden.includes(placedSeat) ? prevHidden : [...prevHidden, placedSeat];
  activeGroup.hiddenSeatIndices = nextHidden;
  activeGroup.myHiddenPlacements = [
    ...(activeGroup.myHiddenPlacements ?? []).filter((p) => p.seatIndex !== placedSeat),
    placedObj,
  ];

  if (nextHidden.length >= GROUP_MAX_PLAYERS) {
    void handleFinishDive();
    return;
  }

  const nextUnhidden = [0, 1, 2, 3].find((i) => !nextHidden.includes(i));
  if (nextUnhidden !== undefined) {
    activeGroup.mySeatIndex = nextUnhidden;
    activeGroup.myArtifactKind = getArtifactForSeat(nextUnhidden).id;
    sim?.setActiveHideSeat(nextUnhidden);
  }
  syncSquadHeaderUI();
  triggerMissionFlash(5200);
  showCallout(
    `${entry.emoji} ${entry.shortName} hidden (+${localCraft} craft)! Tap ✅ FINISH & RAGEBAIT or hide another relic!`,
    4800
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
  const targetTotal = activeGroup.totalTargets ?? GROUP_MAX_PLAYERS;
  if (!activeGroup.foundSeatIndices.includes(ev.seatIndex)) {
    activeGroup.foundSeatIndices.push(ev.seatIndex);
  }
  syncSquadHeaderUI();

  if (ev.foundCount < targetTotal) {
    showCallout(
      `${entry.emoji} ${entry.shortName} found! (${ev.foundCount}/${targetTotal})`,
      2800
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
  } else {
    hudTipBtn?.classList.add('hidden');
    showCallout(
      activeGroup.isCounterHunt
        ? `⚔️ COUNTER-HUNT COMPLETE!`
        : '🎉 ALL 4 RELICS FOUND! STEP 2: Hide a relic somewhere sneaky & drop your ragebait!',
      4800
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
          ghostTrailPoints: ev.foundCount >= targetTotal ? sim?.getGhostTrailPoints() ?? [] : undefined,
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
          if (data.banterThreads) banterThreads = data.banterThreads;
          // Immediately place the lingering Found-Spot Reveal Bottle right where the relic was collected!
          sim?.syncMessageBottles(activeGroup.bottles ?? []);
          syncIncomingInviteBadge();

          // Reveal the real Redditor who hid this relic + their ragebait taunt right in the reef!
          if (data.revealedHider) {
            showHiderRevealToast(data.revealedHider);
            if (!data.readyToRehide && !data.completedMatch) {
              hudTipSeatIndex = ev.seatIndex;
              if (hudTipTimer !== null) window.clearTimeout(hudTipTimer);
              if (hudTipBtn) {
                hudTipBtn.textContent = `🎭 SNEAKY SPOT · u/${data.revealedHider.username} (+150)`;
                hudTipBtn.disabled = false;
                hudTipBtn.classList.remove('hidden');
                hudTipTimer = window.setTimeout(() => {
                  hudTipTimer = null;
                  hudTipSeatIndex = null;
                  hudTipBtn.classList.add('hidden');
                }, 7000);
              }
            }
          }

          if (data.readyToRehide) {
            // Transitioned smoothly from Step 1 (Find 4) -> Step 2 (Re-Hide & Ragebait)!
            sim?.setActiveHideSeat(activeGroup.mySeatIndex);
            syncSquadHeaderUI();
            triggerMissionFlash(6000);
            return;
          }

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
              hiddenSeatIndices: [...(activeGroup.hiddenSeatIndices ?? [])],
              revealedHiders: [...(activeGroup.revealedHiders ?? [])],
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

  // Offline transition: Finding all 4 enters Step 2 (Re-Hide & Ragebait)!
  if (ev.foundCount >= targetTotal && !activeGroup.isCounterHunt) {
    activeGroup.phase = 'hide';
    activeGroup.mySeatIndex = 0;
    activeGroup.myArtifactKind = getArtifactForSeat(0).id;
    activeGroup.hiddenSeatIndices = [];
    activeGroup.myHiddenPlacements = [];
    sim?.setActiveHideSeat(0);
    syncSquadHeaderUI();
    triggerMissionFlash(6000);
    return;
  }

  if (ev.foundCount >= targetTotal) {
    const craft = activeGroup.myPlacement?.craftScore ?? 700;
    const localBreakdown = calculateGroupScore({
      mySeatIndex: activeGroup.mySeatIndex,
      foundCount: targetTotal,
      targetCount: targetTotal,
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
      teammates: [],
      seekTimeSec: ev.seekElapsedSec,
      sonarPingsUsed: ev.sonarPingsUsed,
      breakdown: localBreakdown,
      placementHint: snapPlacementHint,
      foundSeatIndices: snapFound,
      hiddenSeatIndices: [],
      revealedHiders: [],
      tippedSeatIndices: snapTipped,
    };
    const shareText = buildGroupShareText({
      dive: activeDive,
      groupName: snapGroupName,
      mySeatIndex: snapMySeat,
      teammates: [],
      seekTimeSec: ev.seekElapsedSec,
      sonarPingsUsed: ev.sonarPingsUsed,
      breakdown: localBreakdown,
      placementHint: snapPlacementHint,
      customQuip: customQuipText,
    });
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
  crackedHiders?: RevealedRelicHider[];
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
    crackedHiders,
    isCounterHunt,
    counterHuntBonusPts,
    caughtRivalUsernames,
  } = params;
  const finishedGroup = activeGroup;
  const revealedList = crackedHiders ?? finishedGroup?.revealedHiders ?? latestDebriefMeta?.revealedHiders ?? [];
  const hiddenSeatList = finishedGroup?.hiddenSeatIndices ?? latestDebriefMeta?.hiddenSeatIndices ?? [];

  latestShareText = shareText;
  latestShareGroupId = finishedGroup?.groupId ?? latestDebriefMeta?.groupId ?? null;
  pendingChallengeAfterHide = null;
  finishHideBtn?.classList.add('hidden');
  hiderRevealToast?.classList.add('hidden');
  challengeBanner?.classList.add('hidden');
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
      ? `⚔️ COUNTER-HUNT · ${activeDive.trenchName.toUpperCase()}`
      : `${activeDive.trenchName.toUpperCase()} · LIVING REEF`;
  }
  if (debriefTitle) {
    debriefTitle.textContent = isCounterHunt
      ? '⚔️ RIVAL COUNTER-HUNT COMPLETE!'
      : 'ALL 4 RELICS FOUND & RE-HIDDEN!';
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
          : 'your rivals';
      const bonusNote = counterHuntBonusPts ? ` (+${counterHuntBonusPts} Counter-Hunt Bonus)` : '';
      debriefTip.textContent = `You hunted ${names}'s re-hidden relic${bonusNote}!`;
    } else if (revealedList.length > 0) {
      const crackedNames = Array.from(new Set(revealedList.map((h) => `u/${h.username}`))).join(', ');
      debriefTip.textContent = `🎯 You cracked ${crackedNames}! Drop a ragebait taunt below (attached right to your hidden relic) or tap ⚔️ CHALLENGE RIVALS!`;
    } else {
      debriefTip.textContent =
        'Your hidden relic stays live in the reef until someone cracks it — drop a ragebait taunt below or challenge your closest rivals!';
    }
  }

  // Show live Counter-Hunt alert banner right on the End Screen if any rival re-hid back!
  const nextCounterHunt = getActionableCounterHunts()[0] ?? null;
  if (debriefCounterHuntBanner && debriefCounterHuntText && debriefCounterHuntBtn) {
    if (nextCounterHunt && nextCounterHunt.newHiders[0]) {
      const names = Array.from(new Set(nextCounterHunt.newHiders.map((h) => `u/${h.username}`))).join(' & ');
      debriefCounterHuntText.textContent = `⚔️ ${names} re-hid your relic!`;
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

  if (debriefCodex) {
    debriefCodex.innerHTML = '';
    const foundSet = new Set(finishedGroup?.foundSeatIndices ?? latestDebriefMeta?.foundSeatIndices ?? [0, 1, 2, 3]);
    const hiddenSet = new Set(hiddenSeatList);
    for (let s = 0; s < GROUP_MAX_PLAYERS; s++) {
      const entry = getArtifactForSeat(s);
      const done = foundSet.has(s) || hiddenSet.has(s);
      const revealed = revealedList.find((h) => h.seatIndex === s);
      const rehid = hiddenSet.has(s);
      let whoLabel = 'Found ✓';
      if (revealed && rehid) {
        whoLabel = `u/${revealed.username} · Re-Hid ✓`;
      } else if (revealed) {
        whoLabel = `u/${revealed.username} ✓`;
      } else if (rehid) {
        whoLabel = 'Found · Re-Hid ✓';
      }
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
  if (saveTeaseBtn) {
    saveTeaseBtn.textContent = revealedList.length > 0 ? '😈 TAUNT' : '😈 SAVE';
    saveTeaseBtn.title =
      revealedList.length > 0
        ? 'Post playful taunt, anchor reveal bottle & notify the original hider'
        : 'Save playful taunt onto your hidden relic';
    saveTeaseBtn.disabled = false;
  }
  renderDebriefBanterPresets();
  if (commentBtn) commentBtn.textContent = '💬 POST';
  if (copyBtn) copyBtn.textContent = '📋 COPY';
  if (debriefInviteRivalsBtn) {
    const rivalsCount = getEffectiveClosestRivals().length;
    debriefInviteRivalsBtn.disabled = false;
    debriefInviteRivalsBtn.textContent =
      rivalsCount > 0 ? `⚔️ CHALLENGE ${rivalsCount} RIVAL${rivalsCount === 1 ? '' : 'S'}` : '⚔️ CHALLENGE RIVALS';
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
  const humanHiders = latestDebriefMeta.revealedHiders ?? [];
  if (humanHiders.length === 0) {
    debriefTipWrap.classList.add('hidden');
    return;
  }
  debriefTipWrap.classList.remove('hidden');
  debriefTipRow.innerHTML = '';
  const tippedSet = new Set(latestDebriefMeta.tippedSeatIndices);
  for (const hider of humanHiders) {
    const relic = getArtifactForSeat(hider.seatIndex);
    const already = tippedSet.has(hider.seatIndex);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tip-chip-btn ${already ? 'done' : ''}`;
    btn.textContent = already
      ? `🎭 ${relic.emoji} u/${hider.username} Tipped ✓`
      : `🎭 ${relic.emoji} Tip u/${hider.username} (+150)`;
    btn.disabled = already;
    btn.addEventListener('click', () => {
      if (!latestDebriefMeta) return;
      void handleRateHideSpot(latestDebriefMeta.groupId, hider.seatIndex, btn);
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
  const screened = sanitizeAndScreenUserText(bottleInput.value, 120);
  if (!screened.ok) {
    showToast(screened.reason ?? 'Keep bottle notes playful & reef-friendly!');
    return;
  }
  const text = screened.text;
  if (text.length < 2) {
    showToast('Type a quick playful note (2+ chars) for your 3D bottle!');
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
          ? `Daily Total: ${playerState.cumulativeTodayScore.toLocaleString()} pts (${playerState.groupsCompletedToday} dives)`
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

async function openSquadOverlay(
  preferredTab?: 'reveals' | 'bottles' | 'safety'
): Promise<void> {
  if (!squadOverlay) return;
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock?.();
  }
  if (preferredTab) {
    msgModalTab = preferredTab;
  } else if (safetySettings.quietMode) {
    msgModalTab = 'safety';
  }

  if (squadModalTitle) {
    squadModalTitle.textContent = activeGroup?.challengeHostUsername
      ? `⚔️ VS u/${activeGroup.challengeHostUsername}`
      : 'REEF BANTER & SAFETY';
  }

  if (squadMetaBox) {
    if (activeGroup) {
      const targetTotal = activeGroup.totalTargets ?? GROUP_MAX_PLAYERS;
      const foundCnt = activeGroup.foundSeatIndices.length;
      const hiddenCnt = activeGroup.hiddenSeatIndices?.length ?? 0;
      const statusLine =
        activeGroup.phase === 'seek'
          ? `<strong>Current Step:</strong> Step 1 · Find all ${targetTotal} hidden relics (${foundCnt}/${targetTotal} found)`
          : `<strong>Current Step:</strong> Step 2 · Re-Hide &amp; Banter (${hiddenCnt}/4 hidden)`;
      const challengeLine = activeGroup.challengeHostUsername
        ? `<div><strong>Active Nudge:</strong> 😈 Hunting u/${activeGroup.challengeHostUsername}'s hidden relic!</div>`
        : '';
      const cracked = activeGroup.revealedHiders ?? [];
      const crackedLine =
        cracked.length > 0
          ? `<div><strong>Cracked This Dive:</strong> ${cracked.map((h) => `u/${h.username}'s ${ARTIFACT_CATALOG[h.kind].emoji}`).join(', ')}</div>`
          : '';
      squadMetaBox.innerHTML = `${challengeLine}<div>${statusLine}</div>${crackedLine}<div>Drop a 3D bottle tease in the water or post playful banter to the Reddit thread!</div>`;
    } else {
      squadMetaBox.textContent = 'Dive into the reef to drop 3D message bottles and banter with other divers!';
    }
  }

  if (threadCommentsList) {
    threadCommentsList.innerHTML = '<div class="thread-comment-card">Loading live reef comments…</div>';
  }
  if (squadPostBtn) {
    squadPostBtn.textContent = '💬 POST TEASE';
  }
  renderBanterInbox();
  renderSafetyPane();
  syncMsgModalTabs();
  syncSocialComposerUI();
  closeAllOverlays(squadOverlay);
  squadOverlay.classList.remove('hidden');
  syncTopHudActiveState();
  void refreshBanterInbox(false);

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
          ? `LIVE REEF THREAD (u/${rootAuthor})`
          : 'LIVE REEF THREAD · DROP A TAUNT'
        : 'DAILY REEF CALLOUTS';
  }

  if (threadCommentsList) {
    threadCommentsList.innerHTML = '';
    if (threadComments.length === 0) {
      threadCommentsList.innerHTML =
        '<div class="thread-comment-card">No teases posted yet — drop a ragebait taunt or clue to start the chain!</div>';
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
  const screenedPost = sanitizeAndScreenUserText(textToPost, 500);
  if (!screenedPost.ok) {
    showToast(screenedPost.reason ?? 'Keep banter playful & reef-friendly!');
    return;
  }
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
      const hidCount = t.hiddenSeatIndices.length;
      missionStep.textContent = isChallengePrep
        ? `📍 RE-HIDE ${myEntry.shortName.toUpperCase()} ${myEntry.emoji} → CHALLENGE POSTS!`
        : `STEP 2 · RE-HIDE ${myEntry.shortName.toUpperCase()} ${myEntry.emoji} (${hidCount}/4)`;
      missionSub.textContent = t.canHideAtAim
        ? isChallengePrep
          ? `Tap/Click to lock your hide (~${t.aimCraftScorePreview} craft) & challenge rivals!`
          : `Tap/Click surface to hide (~${t.aimCraftScorePreview} craft) · tap relic icons above to switch!`
        : t.hideBlockedReason ?? 'Aim at rock, wreck, plane, or coral to hide (tap relics above to switch).';
    } else if (t.matchPhase === 'seek') {
      if (isCounterHuntActive && activeGroup) {
        const chSeats = activeGroup.counterHuntSeats ?? [];
        const remainingSeats = chSeats.filter((idx) => !t.foundSeatIndices.includes(idx));
        const caught = Math.max(0, chSeats.length - remainingSeats.length);
        missionStep.textContent = `⚔️ COUNTER-HUNT · ${caught}/${chSeats.length} NEW RIVAL HIDE${chSeats.length === 1 ? '' : 'S'}`;
        missionSub.textContent = 'Tap 📡 Sonar · Track down the newly re-hidden rival relic!';
      } else {
        missionStep.textContent = `STEP 1 · FIND ALL ${t.targetCount} RELICS (${t.foundSeatIndices.length}/${t.targetCount})`;
        missionSub.textContent = isCompactPhone
          ? 'Tap 📡 · Listen for clicks · Check wrecks & cliffs'
          : 'Search submarine, ship, plane, + wings & cliff ledges — F for Sonar, click shapes to collect!';
      }
    } else {
      missionStep.textContent = 'EXPEDITION COMPLETE';
      missionSub.textContent = 'All 4 relics found & re-hidden!';
    }
  }

  if (finishHideBtn) {
    const canFinish = t.matchPhase === 'hide' && t.hiddenSeatIndices.length >= 1;
    finishHideBtn.classList.toggle('hidden', !canFinish);
    if (canFinish && !finishingDiveInFlight) {
      finishHideBtn.disabled = false;
      finishHideBtn.textContent = `✅ FINISH & RAGEBAIT (${t.hiddenSeatIndices.length}/4) →`;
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
    if (t.nearbyBottle && !safetySettings.quietMode) {
      const b = t.nearbyBottle;
      const isReveal = b.kind === 'reveal_marker';
      const isMe = b.author.toLowerCase() === playerState.username.toLowerCase();
      lastBottleToastAuthor = b.author;
      const txt = isReveal
        ? `🎯 Spot Reveal (u/${b.author}): ${b.text}`
        : `🍾 u/${b.author} left a bottle: "${b.text}"`;
      if (bottleToastText) {
        if (bottleToastText.textContent !== txt) bottleToastText.textContent = txt;
      } else {
        bottleToast.textContent = txt;
      }
      bottleToastBanterBtn?.classList.toggle('hidden', !isReveal);
      bottleToastBlockBtn?.classList.toggle('hidden', isMe);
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
    void openSquadOverlay(safetySettings.quietMode ? 'safety' : 'reveals');
  }
});

msgTabReveals?.addEventListener('click', () => {
  msgModalTab = 'reveals';
  renderBanterInbox();
  syncMsgModalTabs();
  void refreshBanterInbox(false);
});

msgTabBottles?.addEventListener('click', () => {
  msgModalTab = 'bottles';
  syncMsgModalTabs();
});

msgTabSafety?.addEventListener('click', () => {
  msgModalTab = 'safety';
  renderSafetyPane();
  syncMsgModalTabs();
});

banterRefreshBtn?.addEventListener('click', () => {
  void refreshBanterInbox(true);
});

quietModeBtn?.addEventListener('click', () => {
  void handleUpdateSafety({ action: 'set_quiet', quietMode: !safetySettings.quietMode });
});

challengeSkipBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlockFromGesture();
  showToast('🧘 Skipped nudge — roaming freely in a calm reef!');
  void handleStartNewDive(true);
});

hiderRevealReplyBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  hiderRevealToast?.classList.add('hidden');
  void openSquadOverlay('reveals');
});

hiderRevealBlockBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (lastRevealedToastUsername) {
    void handleUpdateSafety({ action: 'block_user', username: lastRevealedToastUsername });
  }
});

bottleToastBanterBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  void openSquadOverlay('reveals');
});

bottleToastBlockBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (lastBottleToastAuthor) {
    void handleUpdateSafety({ action: 'block_user', username: lastBottleToastAuthor });
  }
});

squadCloseBtn?.addEventListener('click', () => {
  closeAllOverlays();
});

squadDiveBtn?.addEventListener('click', () => {
  audio.unlockFromGesture();
  closeAllOverlays();
});

for (const slot of relicSlots) {
  slot.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!activeGroup || !sim || sim.getMatchPhase() !== 'hide') return;
    const kind = slot.dataset.relic as ArtifactKind | undefined;
    if (!kind) return;
    const entry = ARTIFACT_CATALOG[kind];
    activeGroup.mySeatIndex = entry.seatIndex;
    activeGroup.myArtifactKind = entry.id;
    sim.setActiveHideSeat(entry.seatIndex);
    syncSquadHeaderUI();
    showCallout(`Holding ${entry.emoji} ${entry.shortName} — aim at any sneaky spot to hide it!`, 2400);
  });
}

finishHideBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlockFromGesture();
  void handleFinishDive();
});

saveTeaseBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  void handleSaveRelicTease();
});

lobbyBtn?.addEventListener('click', () => {
  if (!worldLoaded) return;
  if (lobbyOverlay && !lobbyOverlay.classList.contains('hidden')) {
    closeAllOverlays();
  } else {
    renderLobbyOverlay('invites');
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
  void handleStartNewDive();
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
  void handleStartNewDive();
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
  if (customQuipText.trim().length > 0) {
    void handleSaveRelicTease(customQuipText, false);
  }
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
    showToast('Dive log copied to clipboard!');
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
  } else if (safetySettings.quietMode) {
    await handleStartNewDive(true);
  } else {
    const topBanterNudge = getActionableBanterNudges()[0];
    const topCounterHunt = getActionableCounterHunts()[0];
    const directInvite = getActionableDirectInvites()[0];
    if (topBanterNudge) {
      await handleStartBanterHunt(topBanterNudge.banterId);
    } else if (topCounterHunt) {
      await handleStartCounterHunt(topCounterHunt.groupId);
    } else if (directInvite) {
      await handleAcceptHuntInvite(directInvite.inviteId);
    }
    if (!activeGroup) {
      await handleStartNewDive();
    }
  }
}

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
    setLoadingProgress(8, 'Syncing living reef & hidden relics…');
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
  } else if (safetySettings.quietMode) {
    bubbleCurtain.clear(0.7);
    void handleStartNewDive(true);
  } else {
    bubbleCurtain.clear(0.7);
    const topBanterNudge = getActionableBanterNudges()[0];
    const topCounterHunt = getActionableCounterHunts()[0];
    const directInvite = getActionableDirectInvites()[0];
    if (topBanterNudge) {
      void handleStartBanterHunt(topBanterNudge.banterId);
    } else if (topCounterHunt) {
      void handleStartCounterHunt(topCounterHunt.groupId);
    } else if (directInvite) {
      void handleAcceptHuntInvite(directInvite.inviteId);
    } else {
      void handleStartNewDive();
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
  renderSplashIdentityAndHooks({
    dive: activeDive,
    player: playerState,
    snoovatarUrl: honorsState.snoovatarUrl,
    trenchBoard: trenchLeaderboard,
    dailyBoard: cumulativeLeaderboard,
    weekBoard: weeklyLeaderboard,
    bounties: trenchBounties,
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
