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
  MAX_CAMO_PROPS_PER_RELIC,
  OCEAN_ZONES,
  buildDailyDive,
  computeHideCraftScore,
  generateBotPlacementsForGroup,
  generateGroupName,
  getArtifactForSeat,
  getTrenchSlotInfo,
  type ArtifactKind,
  type ArtifactPlacement,
  type CamoPropKind,
  type CamoPropPlacement,
  type DailyDiveSpec,
} from '../shared/dailyDive';
import {
  buildGroupShareText,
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
  ActiveGroupSession,
  BottleMessage,
  CounterHuntOpportunity,
  DiveMode,
  DiverTrenchStats,
  EquipFlairResponse,
  FinishDiveResponse,
  GetBanterInboxResponse,
  LeaderboardEntry,
  OptInNotificationsResponse,
  PostRehideTauntResponse,
  RateHideResponse,
  RelicBanterThread,
  ReportFoundResponse,
  RevealedRelicHider,
  SafetySettings,
  SaveCamoPropsResponse,
  SaveFoundBottleNoteResponse,
  SendBanterReplyResponse,
  ShareCommentResponse,
  StartBanterHuntResponse,
  StartCounterHuntResponse,
  StartNewDiveResponse,
  SubmitHideResponse,
  SyncSeekResponse,
  TrenchBountySpot,
  TrenchInitResponse,
  UpdateSafetyResponse,
  UpdateTeaseResponse,
} from '../shared/api';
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
const insightsCtaRow = document.getElementById('insights-cta-row');
const rawInsightsHuntPastBtn = document.getElementById('insights-hunt-past-btn');
const insightsHuntPastBtn =
  rawInsightsHuntPastBtn instanceof HTMLButtonElement ? rawInsightsHuntPastBtn : null;
const insightsPastMain = document.getElementById('insights-past-main');
const insightsPastSub = document.getElementById('insights-past-sub');
const rawInsightsDiveNewBtn = document.getElementById('insights-dive-new-btn');
const insightsDiveNewBtn =
  rawInsightsDiveNewBtn instanceof HTMLButtonElement ? rawInsightsDiveNewBtn : null;
const insightsNewMain = document.getElementById('insights-new-main');
const insightsNewSub = document.getElementById('insights-new-sub');
const swipeLookCue = document.getElementById('swipe-look-cue');
const relicDockHint = document.getElementById('relic-dock-hint');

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
const challengeBannerCloseBtn = document.getElementById('challenge-banner-close-btn');
const missionBanner = document.getElementById('mission-banner');
const missionStep = document.getElementById('mission-step');
const missionSub = document.getElementById('mission-sub');
const sonarStrip = document.getElementById('sonar-strip');
const hydrophonePill = document.getElementById('hydrophone-pill');
const hiderRevealToast = document.getElementById('hider-reveal-toast');
const hiderRevealText = document.getElementById('hider-reveal-text');
const hiderRevealReplyBtn = document.getElementById('hider-reveal-reply-btn');
const hiderRevealBlockBtn = document.getElementById('hider-reveal-block-btn');
const hiderRevealCloseBtn = document.getElementById('hider-reveal-close-btn');
const calloutEl = document.getElementById('callout');
const calloutTextEl = document.getElementById('callout-text');
const calloutCloseBtn = document.getElementById('callout-close-btn');
const bottleToast = document.getElementById('bottle-toast');
const bottleToastText = document.getElementById('bottle-toast-text');
const bottleToastBanterBtn = document.getElementById('bottle-toast-banter-btn');
const bottleToastBlockBtn = document.getElementById('bottle-toast-block-btn');
const bottleToastCloseBtn = document.getElementById('bottle-toast-close-btn');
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
const camoBtn = document.getElementById('camo-btn');
const torchBtn = document.getElementById('torch-btn');
const sonarBtn = document.getElementById('sonar-btn');
const boostBtn = document.getElementById('boost-btn');

// Pure Leaderboards modal elements (zero challenge/squad clutter)
const lobbyOverlay = document.getElementById('lobby-overlay');
const lobbyTrenchKicker = document.getElementById('lobby-trench-kicker');
const lobbyTitle = document.getElementById('lobby-title');
const lobbyCountdown = document.getElementById('lobby-countdown');
const lobbyPassportBar = document.getElementById('lobby-passport-bar');
const lobbyTabTrench = document.getElementById('lobby-tab-trench');
const lobbyTabCumul = document.getElementById('lobby-tab-cumul');
const lobbyTabWeekly = document.getElementById('lobby-tab-weekly');
const lobbyBoardList = document.getElementById('lobby-board-list');
const lobbyCloseBtn = document.getElementById('lobby-close-btn');
const lobbyDiveBtn = document.getElementById('lobby-dive-btn');

// Focused '?' Found-Spot Bottle Note Popup elements
const bottleNoteOverlay = document.getElementById('bottle-note-overlay');
const bottleNoteKicker = document.getElementById('bottle-note-kicker');
const bottleNoteTitle = document.getElementById('bottle-note-title');
const bottleNotePrev = document.getElementById('bottle-note-prev');
const bottleNotePresets = document.getElementById('bottle-note-presets');
const rawBottleNoteInput = document.getElementById('bottle-note-input');
const bottleNoteInput =
  rawBottleNoteInput instanceof HTMLInputElement ? rawBottleNoteInput : null;
const rawBottleNoteSendBtn = document.getElementById('bottle-note-send-btn');
const bottleNoteSendBtn =
  rawBottleNoteSendBtn instanceof HTMLButtonElement ? rawBottleNoteSendBtn : null;
const bottleNoteCloseBtn = document.getElementById('bottle-note-close-btn');
const bottleNoteBlockBtn = document.getElementById('bottle-note-block-btn');
const bottleNoteHint = document.getElementById('bottle-note-hint');

// Pure Nudges & Safety modal elements (2 clean tabs: Nudges + Safety)
const squadOverlay = document.getElementById('squad-overlay');
const squadModalTitle = document.getElementById('squad-modal-title');
const squadCloseBtn = document.getElementById('squad-close-btn');
const squadDiveBtn = document.getElementById('squad-dive-btn');
const msgTabReveals = document.getElementById('msg-tab-reveals');
const msgTabSafety = document.getElementById('msg-tab-safety');
const msgPaneReveals = document.getElementById('msg-pane-reveals');
const msgPaneSafety = document.getElementById('msg-pane-safety');
const rawBanterRefreshBtn = document.getElementById('banter-refresh-btn');
const banterRefreshBtn =
  rawBanterRefreshBtn instanceof HTMLButtonElement ? rawBanterRefreshBtn : null;
const banterThreadsList = document.getElementById('banter-threads-list');
const rawQuietModeBtn = document.getElementById('quiet-mode-btn');
const quietModeBtn = rawQuietModeBtn instanceof HTMLButtonElement ? rawQuietModeBtn : null;
const blockedUsersList = document.getElementById('blocked-users-list');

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
const debriefTabTrench = document.getElementById('debrief-tab-trench');
const debriefTabCumul = document.getElementById('debrief-tab-cumul');
const debriefTabWeekly = document.getElementById('debrief-tab-weekly');
const boardTitle = document.getElementById('board-title');
const boardRank = document.getElementById('board-rank');
const boardList = document.getElementById('board-list');
const rawDebriefHuntPastBtn = document.getElementById('debrief-hunt-past-btn');
const debriefHuntPastBtn =
  rawDebriefHuntPastBtn instanceof HTMLButtonElement ? rawDebriefHuntPastBtn : null;
const nextGroupBtn = document.getElementById('next-group-btn');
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
    muteBtn.classList.toggle('has-badge', soundMuted);
    muteBtn.title = soundMuted
      ? 'All Sound Muted — tap to unmute ocean & music (M)'
      : 'Mute All Sound & Music (M)';
    const icoEl = muteBtn.querySelector('.hud-tile-ico');
    const lblEl = muteBtn.querySelector('.hud-tile-lbl');
    if (icoEl && lblEl) {
      icoEl.textContent = soundIcon;
      lblEl.textContent = soundMuted ? '✕' : '';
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
    musicBtn.classList.toggle('has-badge', musicEffectiveOff);
    musicBtn.title = soundMuted
      ? 'Sound is muted — tap 🔊 (M) to hear ocean & music'
      : musicMuted
        ? 'Ocean Music Muted — tap to turn music on (B)'
        : 'Mute Ocean Music only (B)';
    const icoEl = musicBtn.querySelector('.hud-tile-ico');
    const lblEl = musicBtn.querySelector('.hud-tile-lbl');
    if (icoEl && lblEl) {
      icoEl.textContent = '🎵';
      lblEl.textContent = musicEffectiveOff ? '✕' : '';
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
let trenchBounties: TrenchBountySpot[] = [];
let counterHunts: CounterHuntOpportunity[] = [];
let banterThreads: RelicBanterThread[] = [];
let safetySettings: SafetySettings = { quietMode: false, blockedUsers: [] };
let msgModalTab: 'reveals' | 'safety' = 'reveals';
let lastRevealedToastUsername: string | null = null;
let lastRevealedToastSeatIndex: number | null = null;
let lastBottleToastRef: BottleMessage | null = null;
let activeBottlePopup: BottleMessage | null = null;
let lastSyncedArmedSeat: number | null = null;
let lastSyncedMatchPhase: string | null = null;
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

let gameBootStarted = false;
let worldLoaded = false;
let insightsReady = false;
let insightsDismissed = false;
let hasEnteredReefOnce = false;
let activeDiveMode: DiveMode = 'past';
let dismissedChallengeGroupId: string | null = null;
let dismissedBottleId: string | null = null;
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

// Local fallback sequence when testing standalone outside Devvit server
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
  if (calloutTextEl) {
    calloutTextEl.textContent = message;
  } else {
    calloutEl.textContent = message;
  }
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
  lastRevealedToastSeatIndex = hider.seatIndex;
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

function hasPastHidesOrNudges(): boolean {
  return Boolean(
    getActionableBanterNudges().length > 0 ||
      getActionableCounterHunts().length > 0 ||
      banterThreads.length > 0 ||
      playerState.allTimeScore > 0 ||
      playerState.groupsCompletedToday > 0 ||
      playerState.groupsCompletedInTrench > 0 ||
      playerState.trenchBestScore !== null
  );
}

function syncInsightsStartButtons(ready: boolean, loadingPct?: number): void {
  const buttons = [insightsHuntPastBtn, insightsDiveNewBtn];
  for (const btn of buttons) {
    if (!btn) continue;
    btn.disabled = !ready;
    btn.classList.toggle('loading-pending', !ready);
  }
  if (!ready) {
    const pctText =
      typeof loadingPct === 'number' && loadingPct > 0 && loadingPct < 100
        ? `⏳ LOADING REEF · ${Math.round(loadingPct)}%`
        : '⏳ LOADING REEF…';
    insightsCtaRow?.classList.add('single-cta');
    insightsHuntPastBtn?.classList.add('hidden');
    insightsDiveNewBtn?.classList.add('is-solo-primary');
    if (insightsNewMain) insightsNewMain.textContent = pctText;
    return;
  }

  const showDualModes = hasPastHidesOrNudges();
  if (!showDualModes) {
    // Brand-new player with zero past dives or nudges -> 1 clean, unmistakable button!
    insightsCtaRow?.classList.add('single-cta');
    insightsHuntPastBtn?.classList.add('hidden');
    insightsDiveNewBtn?.classList.add('is-solo-primary');
    if (insightsNewMain) {
      insightsNewMain.textContent = hasEnteredReefOnce
        ? '🌊 RESUME DIVE →'
        : '🌊 DIVE INTO THE REEF →';
    }
    if (insightsNewSub) {
      insightsNewSub.textContent = hasEnteredReefOnce
        ? 'Back to the coral canyon'
        : 'Find 4 hidden relics & stash yours';
    }
    return;
  }

  // Returning diver or diver with active nudges -> show BOTH clear modes side-by-side!
  insightsCtaRow?.classList.remove('single-cta');
  insightsHuntPastBtn?.classList.remove('hidden');
  insightsDiveNewBtn?.classList.remove('is-solo-primary');
  const pendingNudges = getActionableBanterNudges().length + getActionableCounterHunts().length;

  if (!hasEnteredReefOnce) {
    if (insightsPastMain) {
      insightsPastMain.textContent =
        pendingNudges > 0 ? `😈 HUNT RIVAL NUDGE (${pendingNudges})` : '⚔️ HUNT PAST HIDES';
    }
    if (insightsPastSub) {
      insightsPastSub.textContent =
        pendingNudges > 0 ? 'Reply & find their new hide' : 'Past players & nudges';
    }
    if (insightsNewMain) insightsNewMain.textContent = '🌊 DIVE NEW CREW';
    if (insightsNewSub) insightsNewSub.textContent = 'Fresh reef & new divers';
  } else if (activeDiveMode === 'new') {
    if (insightsPastMain) {
      insightsPastMain.textContent =
        pendingNudges > 0 ? `😈 HUNT RIVAL NUDGE (${pendingNudges})` : '⚔️ HUNT PAST HIDES';
    }
    if (insightsPastSub) insightsPastSub.textContent = 'Past players & nudges';
    if (insightsNewMain) insightsNewMain.textContent = '🌊 RESUME NEW CREW';
    if (insightsNewSub) insightsNewSub.textContent = 'Keep diving now';
  } else {
    if (insightsPastMain) insightsPastMain.textContent = '⚔️ RESUME PAST HUNT';
    if (insightsPastSub) insightsPastSub.textContent = 'Keep hunting now';
    if (insightsNewMain) insightsNewMain.textContent = '🌊 DIVE NEW CREW';
    if (insightsNewSub) insightsNewSub.textContent = 'Fresh reef & divers';
  }
}

function setLoadingProgress(pct: number, stage: string): void {
  if (loadingStage) loadingStage.textContent = stage;
  if (!insightsReady && pct > 0 && pct < 100) {
    syncInsightsStartButtons(false, pct);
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
  const nudgeCount = getActionableBanterNudges().length;
  if (lobbyBtn) {
    lobbyBtn.classList.remove('has-invite', 'has-badge');
    const icoEl = lobbyBtn.querySelector('.hud-tile-ico');
    const lblEl = lobbyBtn.querySelector('.hud-tile-lbl');
    if (icoEl && lblEl) {
      icoEl.textContent = '🏆';
      lblEl.textContent = '';
    }
    lobbyBtn.title = 'Leaderboards';
  }
  if (squadBtn) {
    const isRoamingOrQuiet = Boolean(safetySettings.quietMode || activeGroup?.isQuietDive);
    const showCountBadge = nudgeCount > 0 && !isRoamingOrQuiet;
    squadBtn.classList.toggle('has-invite', showCountBadge);
    squadBtn.classList.toggle('is-roam-resume', isRoamingOrQuiet);
    squadBtn.classList.toggle('has-badge', isRoamingOrQuiet || showCountBadge);
    const icoEl = squadBtn.querySelector('.hud-tile-ico');
    const lblEl = squadBtn.querySelector('.hud-tile-lbl');
    if (icoEl && lblEl) {
      if (isRoamingOrQuiet) {
        icoEl.textContent = '🧘';
        lblEl.textContent = '↺';
      } else if (showCountBadge) {
        icoEl.textContent = '😈';
        lblEl.textContent = String(nudgeCount);
      } else {
        icoEl.textContent = '💬';
        lblEl.textContent = '';
      }
    }
    squadBtn.title = isRoamingOrQuiet
      ? 'Roaming Free / Quiet Reef — tap to resume nudges & banter anytime!'
      : nudgeCount > 0
        ? `${nudgeCount} rival${nudgeCount === 1 ? '' : 's'} re-hid your relic — tap to banter or hunt back!`
        : 'Relic Nudges, Bottle Banter & Safety';
  }
  if (msgTabReveals) {
    const cnt = banterThreads.length;
    msgTabReveals.textContent = cnt > 0 ? `🎯 NUDGES (${cnt})` : '🎯 NUDGES';
  }
}

function applyInitResponse(raw: TrenchInitResponse): void {
  serverClockOffsetMs = raw.serverNowMs - Date.now();
  activeDive = raw.dive;
  bubbleCurtain.setBiome(activeDive.biome);
  playerState = raw.player;
  honorsState = raw.honors;
  activeGroup = raw.activeGroup;
  trenchBounties = raw.bounties ?? [];
  counterHunts = raw.counterHunts ?? [];
  banterThreads = raw.banterThreads ?? [];
  safetySettings = raw.safety ?? { quietMode: false, blockedUsers: [] };
  trenchLeaderboard = raw.trenchLeaderboard;
  cumulativeLeaderboard = raw.cumulativeLeaderboard;
  weeklyLeaderboard = raw.weeklyLeaderboard ?? [];
  syncIncomingInviteBadge();
}

function syncDebriefViewTabs(): void {
  debriefViewSummary?.classList.toggle('active', debriefViewTab === 'summary');
  debriefViewRanks?.classList.toggle('active', debriefViewTab === 'ranks');
  debriefPaneSummary?.classList.toggle('hidden', debriefViewTab !== 'summary');
  debriefPaneRanks?.classList.toggle('hidden', debriefViewTab !== 'ranks');
  const scrollBody = debriefOverlay?.querySelector<HTMLElement>('.panel-scroll-body');
  if (scrollBody) scrollBody.scrollTop = 0;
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
  if (safetySettings.quietMode) {
    splashCalloutLines = [
      '🧘 Quiet Reef ON — explore, find & hide relics in total peace!',
      ...splashCalloutLines,
    ];
  } else if (topBanterNudge) {
    const art = ARTIFACT_CATALOG[topBanterNudge.relicKind];
    const volleyTag =
      (topBanterNudge.volleyCount ?? 1) >= 2 ? `🔥 VOLLEY ×${topBanterNudge.volleyCount} · ` : '';
    const tauntSnippet = topBanterNudge.finderTaunt ? ` "${topBanterNudge.finderTaunt}"` : '';
    splashCalloutLines.unshift(
      `${volleyTag}😈 u/${topBanterNudge.finderUsername} cracked your ${art.emoji} & re-hid it!${tauntSnippet}`
    );
  } else if (topCounterHunt && topCounterHunt.newHiders[0]) {
    const firstHider = topCounterHunt.newHiders[0];
    splashCalloutLines.unshift(
      `⚔️ u/${firstHider.username} re-hid your relic — hunt them back!`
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
  return null;
}

async function refreshLobbyLiveFromServer(manual = false): Promise<void> {
  if (offlineMode || lobbyRefreshInFlight) return;
  const now = Date.now();
  if (!manual && now - lastLobbyRefreshMs < 2500) return;
  lobbyRefreshInFlight = true;
  lastLobbyRefreshMs = now;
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
        trenchBounties = typed.bounties ?? [];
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
          renderLobbyOverlay(true);
        }
        if (manual) {
          showToast('Leaderboards refreshed!');
        }
      }
    }
  } catch {
    if (manual) showToast('Could not refresh leaderboards right now.');
  } finally {
    lobbyRefreshInFlight = false;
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
    const isRoamingOrQuiet = Boolean(safetySettings.quietMode || activeGroup.isQuietDive);
    hudSquadPill.classList.toggle('is-quiet-resume', isRoamingOrQuiet);
    if (isRoamingOrQuiet) {
      hudSquadPill.textContent = '🧘 ROAMING · ↺ RESUME NUDGES';
      hudSquadPill.title = 'Tap here to turn nudges & banter back on!';
    } else if (activeGroup.nudgeBanterId && activeGroup.challengeHostUsername) {
      hudSquadPill.textContent = `😈 NUDGE · u/${activeGroup.challengeHostUsername}`;
      hudSquadPill.title = 'Tap to open Nudges & Banter';
    } else if (activeGroup.challengeHostUsername) {
      hudSquadPill.textContent = `⚔️ VS u/${activeGroup.challengeHostUsername}`;
      hudSquadPill.title = 'Tap to open Nudges & Banter';
    } else if (activeGroup.isCounterHunt) {
      hudSquadPill.textContent = '⚔️ COUNTER-HUNT';
      hudSquadPill.title = 'Tap to open Nudges & Banter';
    } else if (activeDiveMode === 'new') {
      hudSquadPill.textContent = '🌊 NEW CREW';
      hudSquadPill.title = 'Tap to open Nudges & Banter';
    } else {
      hudSquadPill.textContent = '🌊 REEF HUNT';
      hudSquadPill.title = 'Tap to open Nudges & Banter';
    }
  }
  syncIncomingInviteBadge();

  if (challengeBanner) {
    const dismissedThisGroup = dismissedChallengeGroupId === activeGroup.groupId;
    const showNudge =
      !dismissedThisGroup &&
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
  const inHideStep = activeGroup.phase === 'hide';
  const armedSeat = sim?.getArmedHideSeat() ?? null;
  let hasReadyToHide = false;

  for (const slot of relicSlots) {
    const kind = slot.dataset.relic as ArtifactKind | undefined;
    if (!kind) continue;
    const entry = ARTIFACT_CATALOG[kind];
    const isFound = foundSet.has(entry.seatIndex) || inHideStep;
    const isRehidden = hiddenSet.has(entry.seatIndex);
    const isArmed =
      (inHideStep && entry.seatIndex === activeGroup.mySeatIndex) ||
      armedSeat === entry.seatIndex;
    const isReadyToHide = isFound && !isRehidden && !isArmed;
    if (isReadyToHide) hasReadyToHide = true;

    slot.classList.toggle('armed', isArmed);
    slot.classList.toggle('ready-to-hide', isReadyToHide);
    slot.classList.toggle('rehidden', isRehidden && !isArmed);
    slot.classList.remove('mine', 'found');
    slot.style.cursor = isFound ? 'pointer' : 'default';

    if (isArmed) {
      slot.title = inHideStep
        ? `HIDING NOW: ${entry.shortName} — aim & tap to hide`
        : `PLACING ${entry.shortName} — aim & tap to hide (tap icon again to cancel)`;
    } else if (isRehidden) {
      slot.title = `${entry.shortName} re-hidden ✓ — tap to move`;
    } else if (isReadyToHide) {
      slot.title = `${entry.shortName} found! Tap to hide & raise challenge`;
    } else {
      slot.title = `${entry.shortName} — hidden in the reef`;
    }
  }

  if (relicDockHint) {
    if (armedSeat !== null || inHideStep) {
      const activeArt = getArtifactForSeat(armedSeat ?? activeGroup.mySeatIndex);
      relicDockHint.textContent = `PLACE ${activeArt.emoji}`;
      relicDockHint.classList.add('is-placing');
      relicDockHint.classList.remove('hidden');
    } else if (hasReadyToHide) {
      relicDockHint.textContent = 'TAP TO HIDE';
      relicDockHint.classList.remove('is-placing', 'hidden');
    } else {
      relicDockHint.classList.add('hidden');
    }
  }
}

function renderBoardListInto(
  container: HTMLElement | null,
  board: ReadonlyArray<LeaderboardEntry>,
  boardKind: 'trench' | 'cumulative' | 'weekly' = activeBoardTab
): void {
  if (!container) return;
  container.innerHTML = '';
  const meLower = playerState.username.toLowerCase();

  const appendRow = (
    entry: {
      rankLabel: string;
      username: string;
      divesText: string;
      rightText: string;
      snoovatarUrl?: string | null;
      isMe: boolean;
      isPinnedSelf?: boolean;
    }
  ): void => {
    const row = document.createElement('div');
    row.className = `board-row${entry.isMe ? ' me' : ''}${entry.isPinnedSelf ? ' is-my-pin' : ''}`;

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
    txt.className = 'board-user-text';
    txt.textContent = `${entry.rankLabel} u/${entry.username}${entry.divesText}`;
    left.appendChild(txt);

    const right = document.createElement('span');
    right.className = 'podium-score';
    right.textContent = entry.rightText;
    row.append(left, right);
    container.appendChild(row);
  };

  if (board.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'board-row';
    empty.textContent = 'No scores logged yet — be the first challenger!';
    container.appendChild(empty);
  } else {
    const top4 = board.slice(0, 4);
    for (const entry of top4) {
      appendRow({
        rankLabel: `#${entry.rank}`,
        username: entry.username,
        divesText: ` (${entry.groupsCompleted}d)`,
        rightText: `${entry.medal} · ${entry.score.toLocaleString()}`,
        snoovatarUrl: entry.snoovatarUrl ?? null,
        isMe: entry.username.toLowerCase() === meLower,
      });
    }
  }

  // Always show current player's own points right below Top 4 when they are outside Top 4
  const inTop4 = board.slice(0, 4).some((e) => e.username.toLowerCase() === meLower);
  if (!inTop4) {
    const meOnBoard = board.find((e) => e.username.toLowerCase() === meLower);
    if (meOnBoard) {
      appendRow({
        rankLabel: `#${meOnBoard.rank}`,
        username: meOnBoard.username,
        divesText: ` (${meOnBoard.groupsCompleted}d)`,
        rightText: `${meOnBoard.medal} · ${meOnBoard.score.toLocaleString()}`,
        snoovatarUrl: meOnBoard.snoovatarUrl ?? honorsState.snoovatarUrl ?? null,
        isMe: true,
        isPinnedSelf: true,
      });
    } else {
      const myScore =
        boardKind === 'trench'
          ? (playerState.trenchBestScore ?? 0)
          : boardKind === 'cumulative'
            ? playerState.cumulativeTodayScore
            : playerState.allTimeScore;
      const myRankLabel =
        boardKind === 'trench' && playerState.trenchRank
          ? `#${playerState.trenchRank}`
          : 'YOU';
      const myDives =
        boardKind === 'trench'
          ? playerState.groupsCompletedInTrench
          : playerState.groupsCompletedToday;
      appendRow({
        rankLabel: myRankLabel,
        username: playerState.username,
        divesText: myDives > 0 ? ` (${myDives}d)` : '',
        rightText: `${myScore.toLocaleString()} pts`,
        snoovatarUrl: honorsState.snoovatarUrl ?? null,
        isMe: true,
        isPinnedSelf: true,
      });
    }
  }
}

function renderLobbyOverlay(skipRefresh = false): void {
  if (!lobbyOverlay) return;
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
    lobbyTitle.textContent = '🏆 LEADERBOARDS';
  }
  if (lobbyDiveBtn) {
    lobbyDiveBtn.textContent = activeGroup ? '🌊 RESUME DIVE →' : '🌊 DIVE IN REEF →';
  }

  renderPassportInto(lobbyPassportBar);

  lobbyTabTrench?.classList.toggle('active', activeBoardTab === 'trench');
  lobbyTabCumul?.classList.toggle('active', activeBoardTab === 'cumulative');
  lobbyTabWeekly?.classList.toggle('active', activeBoardTab === 'weekly');
  renderBoardListInto(
    lobbyBoardList,
    activeBoardTab === 'trench'
      ? trenchLeaderboard
      : activeBoardTab === 'cumulative'
        ? cumulativeLeaderboard
        : weeklyLeaderboard,
    activeBoardTab
  );

  closeAllOverlays(lobbyOverlay);
  lobbyOverlay.classList.remove('hidden');
  syncTopHudActiveState();
}

async function handleStartNewDive(
  forceQuiet = false,
  diveMode: DiveMode = 'past'
): Promise<ActiveGroupSession | null> {
  audio.unlockFromGesture();
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock?.();
  }
  activeDiveMode = diveMode;
  dismissedChallengeGroupId = null;
  dismissedBottleId = null;

  if (!offlineMode) {
    try {
      const res = await fetch('/api/dive/new', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forceQuiet, diveMode }),
      });
      const raw: unknown = await res.json();
      if (isRecordObj(raw) && raw.type === 'start-new-dive') {
        const data = raw as StartNewDiveResponse;
        if (data.ok && data.activeGroup) {
          activeGroup = data.activeGroup;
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

function openBottleNotePopup(bottle: BottleMessage): void {
  if (!bottleNoteOverlay || safetySettings.quietMode) return;
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock?.();
  }
  activeBottlePopup = bottle;
  const art = getArtifactForSeat(bottle.seatIndex);
  const meLower = playerState.username.toLowerCase();
  const hasHumanHider = Boolean(
    bottle.originalHider && bottle.originalHider.toLowerCase() !== meLower
  );
  const alreadyRehidden = Boolean(
    bottle.challengeRaised || activeGroup?.hiddenSeatIndices?.includes(bottle.seatIndex)
  );

  if (bottleNoteKicker) {
    bottleNoteKicker.textContent = alreadyRehidden
      ? '🍾 FOUND-SPOT BOTTLE · CHALLENGE LIVE'
      : '🍾 ? FOUND-SPOT BOTTLE';
  }
  if (bottleNoteTitle) {
    bottleNoteTitle.textContent = hasHumanHider
      ? `🎯 u/${bottle.originalHider}'s ${art.emoji} ${art.shortName}`
      : `🍾 ${art.emoji} ${art.shortName} Found Spot`;
  }
  if (bottleNoteBlockBtn) {
    bottleNoteBlockBtn.classList.toggle('hidden', !hasHumanHider);
    bottleNoteBlockBtn.title = hasHumanHider
      ? `Mute & permanently block u/${bottle.originalHider}`
      : 'Mute & block diver';
  }
  if (bottleNotePrev) {
    if (hasHumanHider && bottle.originalTease) {
      bottleNotePrev.textContent = `u/${bottle.originalHider} left: "${bottle.originalTease}"`;
      bottleNotePrev.classList.remove('hidden');
    } else {
      bottleNotePrev.classList.add('hidden');
    }
  }
  if (bottleNotePresets) {
    bottleNotePresets.innerHTML = '';
    for (const preset of PLAYFUL_BANTER_PRESETS.slice(0, 4)) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'banter-preset-chip';
      chip.textContent = preset.label;
      chip.addEventListener('click', () => {
        if (bottleNoteInput) {
          bottleNoteInput.value = preset.text;
          bottleNoteInput.focus();
        }
      });
      bottleNotePresets.appendChild(chip);
    }
  }
  if (bottleNoteInput) {
    bottleNoteInput.value = bottle.needsMessage ? '' : bottle.text;
    bottleNoteInput.placeholder = hasHumanHider
      ? `Drop a playful taunt for u/${bottle.originalHider}…`
      : `Leave a playful note in this ${art.shortName} bottle…`;
  }
  if (bottleNoteSendBtn) {
    bottleNoteSendBtn.disabled = false;
    bottleNoteSendBtn.textContent = bottle.needsMessage ? '🍾 SEAL BOTTLE' : '🍾 UPDATE NOTE';
  }
  if (bottleNoteHint) {
    bottleNoteHint.textContent = alreadyRehidden
      ? `🔥 You already re-hid ${art.emoji} — saving seals the bottle & sends your taunt!`
      : `💡 Challenge nudge raises only after you re-hide ${art.emoji} somewhere new!`;
  }

  closeAllOverlays(bottleNoteOverlay);
  bottleNoteOverlay.classList.remove('hidden');
  syncTopHudActiveState();
  bottleNoteInput?.focus();
}

async function handleSaveFoundBottleNote(): Promise<void> {
  if (!activeBottlePopup || !activeGroup || !bottleNoteInput) return;
  const screened = sanitizeAndScreenUserText(bottleNoteInput.value, 140);
  if (!screened.ok) {
    showToast(screened.reason ?? 'Keep bottle notes playful & reef-friendly!');
    return;
  }
  if (screened.text.length < 2) {
    showToast('Write a quick playful note (2+ chars) or tap a chip above!');
    return;
  }
  const targetBottle = activeBottlePopup;
  const seatIdx = targetBottle.seatIndex;
  if (bottleNoteSendBtn) {
    bottleNoteSendBtn.disabled = true;
    bottleNoteSendBtn.textContent = 'SEALING…';
  }

  if (!offlineMode) {
    try {
      const res = await fetch('/api/bottle/found-note', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trenchId: activeDive.trenchId,
          groupId: activeGroup.groupId,
          seatIndex: seatIdx,
          text: screened.text,
          postToReddit: true,
        }),
      });
      const raw: unknown = await res.json();
      if (isRecordObj(raw) && raw.type === 'save-found-bottle-note') {
        const data = raw as SaveFoundBottleNoteResponse;
        if (data.ok && data.activeGroup) {
          activeGroup = data.activeGroup;
          if (data.banterThreads) banterThreads = data.banterThreads;
          sim?.syncMessageBottles(activeGroup.bottles ?? []);
          syncIncomingInviteBadge();
          closeAllOverlays();
          showToast(data.message);
          return;
        }
        showToast(data.message);
        if (bottleNoteSendBtn) {
          bottleNoteSendBtn.disabled = false;
          bottleNoteSendBtn.textContent = '🍾 SEAL BOTTLE';
        }
        return;
      }
    } catch {
      // Offline fallback below
    }
  }

  const updated: BottleMessage = {
    ...targetBottle,
    text: screened.text,
    needsMessage: false,
    createdAtMs: Date.now(),
  };
  const nextList = [
    ...(activeGroup.bottles ?? []).filter((b) => b.id !== targetBottle.id),
    updated,
  ];
  activeGroup.bottles = nextList;
  sim?.syncMessageBottles(nextList);
  closeAllOverlays();
  const rehid = activeGroup.hiddenSeatIndices?.includes(seatIdx);
  showToast(
    rehid
      ? '🍾 Bottle sealed & taunt live on your re-hidden relic!'
      : '🍾 Bottle sealed! Re-hide this relic anytime to raise the challenge!'
  );
}

async function handleStartBanterHunt(banterId: string): Promise<void> {
  audio.unlockFromGesture();
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock?.();
  }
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
  counterHunts = safetySettings.quietMode
    ? []
    : counterHunts.filter(
        (ch) => !ch.newHiders.every((nh) => blockedLower.has(nh.username.toLowerCase()))
      );

  if (safetySettings.quietMode) {
    hiderRevealToast?.classList.add('hidden');
    bottleToast?.classList.add('hidden');
    challengeBanner?.classList.add('hidden');
    if (bottleNoteOverlay && !bottleNoteOverlay.classList.contains('hidden')) {
      closeAllOverlays();
    }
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
    const toastPeer = lastBottleToastRef?.originalHider ?? lastBottleToastRef?.author ?? null;
    if (toastPeer && blockedLower.has(toastPeer.toLowerCase())) {
      bottleToast?.classList.add('hidden');
    }
    const popupPeer = activeBottlePopup?.originalHider ?? activeBottlePopup?.author ?? null;
    if (popupPeer && blockedLower.has(popupPeer.toLowerCase())) {
      closeAllOverlays();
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
  msgTabSafety?.classList.toggle('active', msgModalTab === 'safety');
  msgPaneReveals?.classList.toggle('hidden', msgModalTab !== 'reveals');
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

async function resumeLiveNudgesFromRoam(): Promise<void> {
  audio.unlockFromGesture();
  closeAllOverlays();
  if (safetySettings.quietMode) {
    await handleUpdateSafety({ action: 'set_quiet', quietMode: false });
  }
  if (!activeGroup || activeGroup.isQuietDive) {
    showToast('🔔 Nudges resumed — jumping back into past hides & banter!');
    await handleStartNewDive(false, 'past');
  } else {
    syncSquadHeaderUI();
    showToast('🔔 Nudges & banter are back on!');
  }
}

function renderBanterInbox(): void {
  if (!banterThreadsList) return;
  banterThreadsList.innerHTML = '';

  if (safetySettings.quietMode || activeGroup?.isQuietDive) {
    const quietMsg = document.createElement('div');
    quietMsg.className = 'banter-hint-note';
    quietMsg.textContent = safetySettings.quietMode
      ? '🧘 Quiet Reef Mode is ON — player reveals & banter are paused so you can roam in peace.'
      : '🧘 You are Roaming Free this dive — nudges & rival challenges are paused until you resume.';
    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'quiet-resume-inline-btn';
    resumeBtn.textContent = '🔔 RESUME NUDGES & PAST HIDES';
    resumeBtn.addEventListener('click', () => {
      void resumeLiveNudgesFromRoam();
    });
    quietMsg.appendChild(resumeBtn);
    banterThreadsList.appendChild(quietMsg);
    if (safetySettings.quietMode) return;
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
    const volleyPrefix =
      (thread.volleyCount ?? 1) >= 2 ? `🔥 VOLLEY ×${thread.volleyCount} · ` : '';
    title.textContent = iAmOriginalHider
      ? `${volleyPrefix}😈 u/${thread.finderUsername} found & re-hid your ${art.emoji} ${art.shortName}!`
      : `${volleyPrefix}🎯 You found u/${thread.originalHider}'s ${art.emoji} ${art.shortName}!`;

    const sub = document.createElement('div');
    sub.className = 'banter-card-sub';
    const foundSpotTxt = `Bottle stays at ${thread.foundAt.zoneHint} (~${thread.foundAt.depthMeters}m)`;
    const movedTxt = thread.newHideSpot
      ? ` · Re-hid at ${thread.newHideSpot.zoneHint} (${thread.newHideSpot.craftScore} craft)`
      : ' · Re-hide this relic to raise the challenge nudge!';
    const syncTag = thread.commentId ? ' · 💬 Live in Reddit comments' : '';
    sub.textContent = `${foundSpotTxt}${movedTxt}${syncTag}`;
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
  for (const preset of PLAYFUL_BANTER_PRESETS.slice(0, 3)) {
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

async function handleStartCounterHunt(groupId: string): Promise<void> {
  audio.unlockFromGesture();
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock?.();
  }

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
        counterHunts = data.counterHunts;
        showToast(data.message);
        if (data.ok && data.activeGroup) {
          activeGroup = data.activeGroup;
          syncIncomingInviteBadge();
          startMatchFromActiveGroup(true);
          return;
        }
        syncIncomingInviteBadge();
        return;
      }
    } catch {
      showToast('Could not start Counter-Hunt online right now.');
    }
    return;
  }
  showToast('Counter-Hunt requires live online trench sync.');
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
  if (bottleNoteOverlay && bottleNoteOverlay !== except) {
    bottleNoteOverlay.classList.add('hidden');
    activeBottlePopup = null;
  }
  syncTopHudActiveState();
}

function isAnyModalOpen(): boolean {
  return Boolean(
    (loadingOverlay && !loadingOverlay.classList.contains('hidden')) ||
      (lobbyOverlay && !lobbyOverlay.classList.contains('hidden')) ||
      (squadOverlay && !squadOverlay.classList.contains('hidden')) ||
      (debriefOverlay && !debriefOverlay.classList.contains('hidden')) ||
      (bottleNoteOverlay && !bottleNoteOverlay.classList.contains('hidden'))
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
    const isHiddenNow = hiddenSet.has(def.seatIndex);
    const isFoundNow = foundSet.has(def.seatIndex) || inHideStep;
    const isMine = inHideStep && myKind !== null && kind === myKind;
    const tag = isHiddenNow
      ? 'RE-HID ✓'
      : isFoundNow
        ? 'TAP HIDE'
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
  hasEnteredReefOnce = true;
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
    insightsStatusRow.classList.remove('hidden');
  }
  if (loadingStage) {
    loadingStage.textContent = hasPastHidesOrNudges()
      ? 'Choose your reef — Hunt Past Hides or Dive New Crew!'
      : 'Reef ready — tap Dive Into the Reef to swim!';
  }
  syncInsightsStartButtons(true);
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
    bottleNoteOverlay?.classList.add('hidden');
  }
  hudEl?.classList.remove('hidden');
  controlsToast?.classList.remove('hidden');
  hiderRevealToast?.classList.add('hidden');
  finishHideBtn?.classList.add('hidden');
  lastSyncedArmedSeat = null;
  lastSyncedMatchPhase = null;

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
      `RE-HIDE: Tuck ${entry.emoji} ${entry.shortName} somewhere sneaky to raise your challenge!`,
      4800
    );
  } else {
    showCallout(
      `FIND 4 RELICS · Tap any wiggling found icon by the right stick to re-hide anytime, & tap ? bottles to tease!`,
      5000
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
            ...(typeof submission.carrierIndex === 'number'
              ? { carrierIndex: submission.carrierIndex }
              : {}),
            ...(submission.carrierKind ? { carrierKind: submission.carrierKind } : {}),
            ...(submission.carrierLocalOffset
              ? { carrierLocalOffset: submission.carrierLocalOffset }
              : {}),
            ...(submission.camoProps && submission.camoProps.length > 0
              ? { camoProps: submission.camoProps }
              : {}),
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
          if (data.counterHunts) counterHunts = data.counterHunts;
          if (data.banterThreads) banterThreads = data.banterThreads;
          sim?.syncMessageBottles(activeGroup.bottles ?? []);
          syncIncomingInviteBadge();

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

          const placedObj =
            activeGroup.myHiddenPlacements?.find((p) => p.seatIndex === placedSeat) ??
            activeGroup.myPlacement;
          const craftPts = placedObj?.craftScore ?? 0;
          const carrierNote =
            submission.carrierKind === 'manta'
              ? ' on a gliding Manta Ray 🦈'
              : submission.carrierKind === 'dolphin'
                ? ' on a porpoising Dolphin 🐬'
                : submission.camoProps && submission.camoProps.length > 0
                  ? ` under ${submission.camoProps.length} cover prop${submission.camoProps.length === 1 ? '' : 's'} 🪸`
                  : '';
          const commentNote = data.redditCommentPosted
            ? ' & threaded on the Reddit post!'
            : ' — challenge raised!';

          if (activeGroup.phase === 'seek') {
            // Mid-dive re-hide! Keep seeking the remaining relics seamlessly.
            const rem = Math.max(
              0,
              (activeGroup.totalTargets ?? GROUP_MAX_PLAYERS) - activeGroup.foundSeatIndices.length
            );
            syncSquadHeaderUI();
            triggerMissionFlash(4200);
            showCallout(
              `${entry.emoji} ${entry.shortName} re-hidden${carrierNote} (+${craftPts} craft)${commentNote} ${rem} relic${rem === 1 ? '' : 's'} left!`,
              4800
            );
            return;
          }

          // Final Hide phase (all 4 found): advance hand to next unhidden relic or let player Finish!
          const hiddenSeats = activeGroup.hiddenSeatIndices ?? [placedSeat];
          const nextUnhidden = [0, 1, 2, 3].find((i) => !hiddenSeats.includes(i));
          if (nextUnhidden !== undefined) {
            activeGroup.mySeatIndex = nextUnhidden;
            activeGroup.myArtifactKind = getArtifactForSeat(nextUnhidden).id;
            sim?.setActiveHideSeat(nextUnhidden);
          }
          syncSquadHeaderUI();
          triggerMissionFlash(5200);
          showCallout(
            `${entry.emoji} ${entry.shortName} re-hidden${carrierNote} (+${craftPts} craft)${commentNote} Pile cover [G], hide another, or tap ✅ FINISH!`,
            5000
          );
          return;
        }
      }
    } catch {
      // Fallback gracefully below
    }
  }

  // Offline local Re-Hide update
  const localCraft = computeHideCraftScore(
    {
      x: submission.x,
      y: submission.y,
      z: submission.z,
      ny: submission.ny,
      surfaceType: submission.surfaceType,
      ...(typeof submission.carrierIndex === 'number'
        ? { carrierIndex: submission.carrierIndex }
        : {}),
      ...(submission.camoProps ? { camoProps: submission.camoProps } : {}),
    },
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
    zoneHint:
      submission.carrierKind === 'manta'
        ? 'Gliding Manta Ray 🦈'
        : submission.carrierKind === 'dolphin'
          ? 'Porpoising Dolphin 🐬'
          : 'Canyon Cover',
    ...(typeof submission.carrierIndex === 'number'
      ? { carrierIndex: submission.carrierIndex }
      : {}),
    ...(submission.carrierKind ? { carrierKind: submission.carrierKind } : {}),
    ...(submission.carrierLocalOffset
      ? { carrierLocalOffset: submission.carrierLocalOffset }
      : {}),
    ...(submission.camoProps && submission.camoProps.length > 0
      ? { camoProps: submission.camoProps }
      : {}),
  };
  activeGroup.myPlacement = placedObj;
  const prevHidden = activeGroup.hiddenSeatIndices ?? [];
  const nextHidden = prevHidden.includes(placedSeat) ? prevHidden : [...prevHidden, placedSeat];
  activeGroup.hiddenSeatIndices = nextHidden;
  activeGroup.myHiddenPlacements = [
    ...(activeGroup.myHiddenPlacements ?? []).filter((p) => p.seatIndex !== placedSeat),
    placedObj,
  ];
  // Mark any matching Found-Spot Bottle as challengeRaised now that this relic is actually re-hidden!
  if (activeGroup.bottles && activeGroup.bottles.length > 0) {
    activeGroup.bottles = activeGroup.bottles.map((b) =>
      b.seatIndex === placedSeat ? { ...b, challengeRaised: true } : b
    );
    sim?.syncMessageBottles(activeGroup.bottles);
  }

  const foundAllFour = activeGroup.foundSeatIndices.length >= GROUP_MAX_PLAYERS;
  if (foundAllFour && nextHidden.length >= GROUP_MAX_PLAYERS) {
    void handleFinishDive();
    return;
  }

  if (!foundAllFour) {
    const rem = Math.max(0, GROUP_MAX_PLAYERS - activeGroup.foundSeatIndices.length);
    syncSquadHeaderUI();
    triggerMissionFlash(4200);
    showCallout(
      `${entry.emoji} ${entry.shortName} re-hidden (+${localCraft} craft)! Challenge raised — ${rem} relic${rem === 1 ? '' : 's'} left to find!`,
      4600
    );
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
    `${entry.emoji} ${entry.shortName} re-hidden (+${localCraft} craft)! Challenge raised — tap ✅ FINISH or hide another!`,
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

async function handleCamoPropPlaced(ev: {
  kind: CamoPropKind;
  attachedSeatIndex: number | null;
  camoProps: CamoPropPlacement[];
}): Promise<void> {
  const propLabel =
    ev.kind === 'coral' ? '🪸 Coral' : ev.kind === 'kelp' ? '🌿 Kelp' : '🪨 Stone';
  if (ev.attachedSeatIndex === null || !activeGroup) {
    showCallout(
      `${propLabel} placed! Hide a relic right under/behind it or move more cover around your relic!`,
      2600
    );
    return;
  }
  const art = getArtifactForSeat(ev.attachedSeatIndex);
  if (!offlineMode) {
    try {
      const res = await fetch('/api/group/camo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trenchId: activeDive.trenchId,
          groupId: activeGroup.groupId,
          seatIndex: ev.attachedSeatIndex,
          camoProps: ev.camoProps,
        }),
      });
      const raw: unknown = await res.json();
      if (isRecordObj(raw) && raw.type === 'save-camo-props') {
        const data = raw as SaveCamoPropsResponse;
        if (data.ok && data.activeGroup) {
          activeGroup = data.activeGroup;
        }
        showCallout(
          `${propLabel} camouflaging ${art.emoji} ${art.shortName} (${ev.camoProps.length}/${MAX_CAMO_PROPS_PER_RELIC} cover · ${data.craftScore} craft)!`,
          3000
        );
        return;
      }
    } catch {
      // Non-fatal offline update below
    }
  }
  showCallout(
    `${propLabel} camouflaging ${art.emoji} ${art.shortName} (${ev.camoProps.length}/${MAX_CAMO_PROPS_PER_RELIC} cover props)!`,
    2800
  );
}

async function handleTargetCollected(ev: {
  seatIndex: number;
  kind: ArtifactKind;
  seekElapsedSec: number;
  sonarPingsUsed: number;
  maxDepthMeters: number;
  foundCount: number;
  foundAtPos?: { x: number; y: number; z: number } | null;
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
      `${entry.emoji} ${entry.shortName} found (${ev.foundCount}/${targetTotal})! Tap wiggling ${entry.emoji} by right stick to hide anytime, or tap the ? bottle!`,
      3600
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
    const alreadyHid = activeGroup.hiddenSeatIndices?.length ?? 0;
    showCallout(
      activeGroup.isCounterHunt
        ? `⚔️ COUNTER-HUNT COMPLETE!`
        : alreadyHid >= 1
          ? `🎉 ALL 4 FOUND! Tap ✅ FINISH (${alreadyHid}/4 re-hidden) or hide another relic!`
          : '🎉 ALL 4 FOUND! Re-hide at least 1 relic somewhere sneaky to finish!',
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
          ...(ev.foundAtPos ? { foundAtPos: ev.foundAtPos } : {}),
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
          if (data.bounties) trenchBounties = data.bounties;
          if (data.counterHunts) counterHunts = data.counterHunts;
          if (data.banterThreads) banterThreads = data.banterThreads;
          // Immediately place the lingering '?' Found-Spot Bottle right where the relic was collected!
          sim?.syncMessageBottles(activeGroup.bottles ?? []);
          syncIncomingInviteBadge();
          syncSquadHeaderUI();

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

  // Offline fallback: ALWAYS drop a glowing '?' Found-Spot Bottle right where this relic was found!
  const foundTarget = activeGroup.targetPlacements.find((p) => p.seatIndex === ev.seatIndex);
  if (foundTarget && !safetySettings.quietMode) {
    const bx = ev.foundAtPos?.x ?? foundTarget.x;
    const by = (ev.foundAtPos?.y ?? foundTarget.y) + 0.75;
    const bz = ev.foundAtPos?.z ?? foundTarget.z;
    const offlineFoundBottle: BottleMessage = {
      id: `${activeGroup.groupId}-found-s${ev.seatIndex}`,
      seatIndex: ev.seatIndex,
      author: playerState.username,
      x: bx,
      y: by,
      z: bz,
      text: `Found ${entry.emoji} ${entry.shortName} here! Tap ? to drop a playful note.`,
      createdAtMs: Date.now(),
      kind: 'reveal_marker',
      needsMessage: true,
      challengeRaised: Boolean(activeGroup.hiddenSeatIndices?.includes(ev.seatIndex)),
      relicKind: entry.id,
    };
    activeGroup.bottles = [
      ...(activeGroup.bottles ?? []).filter((b) => b.id !== offlineFoundBottle.id),
      offlineFoundBottle,
    ];
    sim?.syncMessageBottles(activeGroup.bottles);
  }

  // Offline transition: Finding all 4 enters final Re-Hide step (or finishes if all 4 already re-hidden mid-dive!)
  if (ev.foundCount >= targetTotal && !activeGroup.isCounterHunt) {
    const alreadyHidden = activeGroup.hiddenSeatIndices ?? [];
    if (alreadyHidden.length >= GROUP_MAX_PLAYERS) {
      void handleFinishDive();
      return;
    }
    const firstUnhidden = [0, 1, 2, 3].find((i) => !alreadyHidden.includes(i)) ?? 0;
    activeGroup.phase = 'hide';
    activeGroup.mySeatIndex = firstUnhidden;
    activeGroup.myArtifactKind = getArtifactForSeat(firstUnhidden).id;
    sim?.setActiveHideSeat(firstUnhidden);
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
      debriefTip.textContent = `🎯 You cracked ${crackedNames}! Your re-hidden relics automatically challenged them — drop a playful taunt below!`;
    } else {
      debriefTip.textContent =
        'Your re-hidden relics stay live in the reef until another diver cracks them — drop a playful taunt below!';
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

  debriefViewTab = 'summary';
  syncDebriefViewTabs();
  renderDebriefTipRow();
  syncSocialComposerUI();

  if (debriefHuntPastBtn) {
    const pendingNudges = getActionableBanterNudges().length + getActionableCounterHunts().length;
    debriefHuntPastBtn.textContent =
      pendingNudges > 0 ? `😈 HUNT RIVAL NUDGE (${pendingNudges})` : '⚔️ HUNT PAST HIDES';
  }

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
  if (debriefQuipInput && debriefQuipInput.value !== customQuipText) {
    debriefQuipInput.value = customQuipText;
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
        : weeklyLeaderboard,
    activeBoardTab
  );
}

async function openSquadOverlay(
  preferredTab?: 'reveals' | 'safety'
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
      ? `😈 NUDGE · u/${activeGroup.challengeHostUsername}`
      : 'RELIC NUDGES & SAFETY';
  }

  renderBanterInbox();
  renderSafetyPane();
  syncMsgModalTabs();
  closeAllOverlays(squadOverlay);
  squadOverlay.classList.remove('hidden');
  syncTopHudActiveState();
  void refreshBanterInbox(false);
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
  const isDarkPhase =
    t.lightPhase === 'dusk' || t.lightPhase === 'night' || t.lightPhase === 'shadows';

  if (
    lastSyncedArmedSeat !== t.armedHideSeatIndex ||
    lastSyncedMatchPhase !== t.matchPhase
  ) {
    lastSyncedArmedSeat = t.armedHideSeatIndex;
    lastSyncedMatchPhase = t.matchPhase;
    syncSquadHeaderUI();
  }

  if (torchBtn) {
    if (!t.hasFlashlight) {
      torchBtn.classList.add('locked');
      torchBtn.classList.remove('active');
      torchBtn.classList.toggle('urgent', isDarkPhase);
      torchBtn.textContent = '🔦';
      torchBtn.title =
        t.flashlightDistMeters !== null && t.flashlightDistMeters <= 36
          ? 'Dive Flashlight nearby — tap to ping Sonar'
          : isDarkPhase
            ? 'Find Dive Flashlight now — night is falling! Tap to ping Sonar'
            : 'Find hidden Dive Flashlight — tap to ping Sonar';
    } else {
      torchBtn.classList.remove('locked', 'urgent');
      torchBtn.classList.toggle('active', t.torchOn);
      torchBtn.textContent = '🔦';
      torchBtn.title = t.torchOn ? 'Dive Flashlight ON (L)' : 'Dive Flashlight OFF (L)';
    }
  }

  if (missionStep && missionSub) {
    const isCounterHuntActive = Boolean(t.matchPhase === 'seek' && activeGroup?.isCounterHunt);
    missionBanner?.classList.remove('challenge-prep');
    missionBanner?.classList.toggle('counter-hunt-active', isCounterHuntActive);

    if (t.matchPhase === 'hide') {
      const hidCount = t.hiddenSeatIndices.length;
      missionStep.textContent = `RE-HIDE ${myEntry.shortName.toUpperCase()} ${myEntry.emoji} (${hidCount}/4)`;
      missionSub.textContent = t.canHideAtAim
        ? `Tap/Click surface to hide (~${t.aimCraftScorePreview} craft) · tap icons by right stick to switch!`
        : t.hideBlockedReason ?? 'Aim at rock, wreck, plane, or coral to hide (tap right-stick relics to switch).';
    } else if (t.matchPhase === 'seek' && t.armedHideSeatIndex !== null) {
      const armedArt = getArtifactForSeat(t.armedHideSeatIndex);
      missionStep.textContent = `📍 PLACING ${armedArt.shortName.toUpperCase()} ${armedArt.emoji} (${t.foundSeatIndices.length}/${t.targetCount} FOUND)`;
      missionSub.textContent = t.canHideAtAim
        ? `Tap/Click to hide (~${t.aimCraftScorePreview} craft) · tap ${armedArt.emoji} again to resume seeking`
        : t.hideBlockedReason ?? `Aim at rock, wreck, plane, or coral · tap ${armedArt.emoji} again to cancel`;
    } else if (t.matchPhase === 'seek') {
      if (isCounterHuntActive && activeGroup) {
        const chSeats = activeGroup.counterHuntSeats ?? [];
        const remainingSeats = chSeats.filter((idx) => !t.foundSeatIndices.includes(idx));
        const caught = Math.max(0, chSeats.length - remainingSeats.length);
        missionStep.textContent = `⚔️ COUNTER-HUNT · ${caught}/${chSeats.length} NEW RIVAL HIDE${chSeats.length === 1 ? '' : 'S'}`;
        missionSub.textContent = 'Tap 📡 Sonar · Track down the newly re-hidden rival relic!';
      } else {
        const hasUnhiddenFound = t.foundSeatIndices.some(
          (s) => !t.hiddenSeatIndices.includes(s)
        );
        missionStep.textContent = `FIND ALL ${t.targetCount} RELICS (${t.foundSeatIndices.length}/${t.targetCount})`;
        missionSub.textContent = hasUnhiddenFound
          ? 'Tap wiggling relic by right stick to hide anytime — or keep searching & tap ? bottles!'
          : isCompactPhone
            ? 'Tap 📡 · Listen for clicks · Check wrecks & cliffs'
            : 'Search submarine, ship, plane, + wings & cliff ledges — F for Sonar, click relics to collect!';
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

  // Reticle prompt: Hide preview (surface or swimming Manta/Dolphin!), Collect, Grab Torch, '?' Bottle, or Move Cover Prop
  const propLabelFor = (k: CamoPropKind): { emoji: string; name: string } =>
    k === 'coral'
      ? { emoji: '🪸', name: 'Coral' }
      : k === 'kelp'
        ? { emoji: '🌿', name: 'Kelp' }
        : { emoji: '🪨', name: 'Stone' };
  const hasAimedBottle = Boolean(t.aimedBottle && !safetySettings.quietMode);
  const carryingCamo = t.carriedCamoKind !== null;
  const aimedCamo = t.aimedCamoPropKind;
  const isHot =
    t.canHideAtAim ||
    t.canCollectAtAim ||
    t.canCollectFlashlightAtAim ||
    hasAimedBottle ||
    t.canDropCamoAtAim ||
    Boolean(aimedCamo);
  crosshairEl?.classList.toggle('hot', isHot);

  if (reticlePromptEl) {
    reticlePromptEl.classList.toggle(
      'collect-ready',
      t.canCollectAtAim || t.canCollectFlashlightAtAim || hasAimedBottle || t.canDropCamoAtAim
    );
    if (t.canCollectFlashlightAtAim) {
      reticlePromptEl.textContent = isCompactPhone ? 'Tap Grab Torch' : 'Grab Flashlight';
      reticlePromptEl.classList.remove('hidden');
    } else if (hasAimedBottle && t.aimedBottle?.needsMessage) {
      reticlePromptEl.textContent = '🍾 ? Tap to Write Note';
      reticlePromptEl.classList.remove('hidden');
    } else if (carryingCamo && t.carriedCamoKind) {
      const pInfo = propLabelFor(t.carriedCamoKind);
      reticlePromptEl.textContent = t.canDropCamoAtAim
        ? `${pInfo.emoji} Tap to Place ${pInfo.name}`
        : `${pInfo.emoji} Aim at Reef to Place ${pInfo.name}`;
      reticlePromptEl.classList.remove('hidden');
    } else if (t.canHideAtAim) {
      if (t.aimCarrierKind === 'manta') {
        reticlePromptEl.textContent = `🦈 Hide ${myEntry.shortName} on Manta Ray (+Moving!)`;
      } else if (t.aimCarrierKind === 'dolphin') {
        reticlePromptEl.textContent = `🐬 Hide ${myEntry.shortName} on Dolphin (+Moving!)`;
      } else {
        reticlePromptEl.textContent = isCompactPhone
          ? `Tap to Hide ${myEntry.shortName}`
          : `Click to Hide ${myEntry.shortName}`;
      }
      reticlePromptEl.classList.remove('hidden');
    } else if (t.canCollectAtAim) {
      reticlePromptEl.textContent = isCompactPhone ? 'Tap Collect' : 'Collect';
      reticlePromptEl.classList.remove('hidden');
    } else if (hasAimedBottle && t.aimedBottle) {
      reticlePromptEl.textContent = '🍾 Tap for Banter';
      reticlePromptEl.classList.remove('hidden');
    } else if (aimedCamo && t.matchPhase === 'seek' && t.armedHideSeatIndex === null) {
      const pInfo = propLabelFor(aimedCamo);
      reticlePromptEl.textContent = t.blockedCollectByCover
        ? `${pInfo.emoji} Tap to Move ${pInfo.name} — Relic Behind!`
        : `${pInfo.emoji} Tap to Pull ${pInfo.name}`;
      reticlePromptEl.classList.remove('hidden');
    } else if (t.blockedCollectByCover && t.matchPhase === 'seek' && t.armedHideSeatIndex === null) {
      const pInfo = propLabelFor(t.blockedCollectByCover);
      reticlePromptEl.textContent = `${pInfo.emoji} Move ${pInfo.name} First!`;
      reticlePromptEl.classList.remove('hidden');
    } else {
      reticlePromptEl.classList.add('hidden');
    }
  }

  if (actionBtn) {
    if (t.canCollectFlashlightAtAim) {
      actionBtn.textContent = '🔦 TORCH';
      actionBtn.classList.remove('hidden');
    } else if (hasAimedBottle && t.aimedBottle?.needsMessage) {
      actionBtn.textContent = '🍾 ? NOTE';
      actionBtn.classList.remove('hidden');
    } else if (t.canDropCamoAtAim && t.carriedCamoKind) {
      const pInfo = propLabelFor(t.carriedCamoKind);
      actionBtn.textContent = `${pInfo.emoji} PLACE COVER`;
      actionBtn.classList.remove('hidden');
    } else if (t.canHideAtAim) {
      actionBtn.textContent =
        t.aimCarrierKind === 'manta'
          ? '🦈 RIDE MANTA'
          : t.aimCarrierKind === 'dolphin'
            ? '🐬 RIDE DOLPHIN'
            : '📍 HIDE';
      actionBtn.classList.remove('hidden');
    } else if (t.canCollectAtAim) {
      actionBtn.textContent = '🖐️ GRAB';
      actionBtn.classList.remove('hidden');
    } else if (hasAimedBottle && t.aimedBottle) {
      actionBtn.textContent = '🍾 BANTER';
      actionBtn.classList.remove('hidden');
    } else {
      actionBtn.classList.add('hidden');
    }
  }

  if (camoBtn) {
    if (carryingCamo && t.carriedCamoKind) {
      const pInfo = propLabelFor(t.carriedCamoKind);
      camoBtn.textContent = `✕ DROP ${pInfo.name.toUpperCase()}`;
      camoBtn.classList.add('is-cancel');
      camoBtn.classList.remove('hidden');
    } else if (aimedCamo && !t.canCollectAtAim && !t.canCollectFlashlightAtAim) {
      const pInfo = propLabelFor(aimedCamo);
      camoBtn.textContent = `${pInfo.emoji} GRAB ${pInfo.name.toUpperCase()} [G]`;
      camoBtn.classList.remove('is-cancel', 'hidden');
    } else {
      camoBtn.classList.add('hidden');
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
      if (dismissedBottleId === b.id) {
        lastBottleToastRef = null;
        bottleToast.classList.add('hidden');
      } else {
        const isReveal = b.kind === 'reveal_marker';
        const meLower = playerState.username.toLowerCase();
        const isMe = b.author.toLowerCase() === meLower;
        lastBottleToastRef = b;
        let txt: string;
        if (b.needsMessage) {
          txt = b.originalHider
            ? `🍾 ? Bottle at u/${b.originalHider}'s spot — tap to write a note!`
            : '🍾 ? Found-spot bottle — tap to drop a playful note!';
        } else if (b.originalHider) {
          txt = `🍾 u/${b.author} → u/${b.originalHider}: "${b.text}"`;
        } else {
          txt = `🍾 Found-spot bottle: "${b.text}"`;
        }
        if (bottleToastText) {
          if (bottleToastText.textContent !== txt) bottleToastText.textContent = txt;
        } else {
          bottleToast.textContent = txt;
        }
        if (bottleToastBanterBtn) {
          bottleToastBanterBtn.textContent = b.needsMessage ? '🍾 ? NOTE' : '💬 BANTER';
          bottleToastBanterBtn.classList.toggle('hidden', !isReveal);
        }
        const peerToBlock =
          b.originalHider && b.originalHider.toLowerCase() !== meLower
            ? b.originalHider
            : !isMe
              ? b.author
              : null;
        bottleToastBlockBtn?.classList.toggle('hidden', !peerToBlock);
        bottleToast.classList.remove('hidden');
      }
    } else {
      dismissedBottleId = null;
      lastBottleToastRef = null;
      bottleToast.classList.add('hidden');
    }
  }
}

function handleRelicDockSlotTap(seatIndex: number): void {
  if (!activeGroup || !sim) return;
  const phase = sim.getMatchPhase();
  if (phase === 'completed') return;
  const entry = getArtifactForSeat(seatIndex);
  const isFound = activeGroup.foundSeatIndices.includes(seatIndex) || phase === 'hide';

  if (!isFound) {
    showCallout(
      `Find ${entry.emoji} ${entry.shortName} in the reef first — then tap here to hide it anywhere!`,
      2600
    );
    return;
  }

  const prevCover = sim.getCarriedCamoKind();
  const coverNote = prevCover
    ? `Set ${prevCover === 'coral' ? '🪸 Coral' : prevCover === 'kelp' ? '🌿 Kelp' : '🪨 Stone'} down here & `
    : '';

  if (phase === 'hide') {
    activeGroup.mySeatIndex = entry.seatIndex;
    activeGroup.myArtifactKind = entry.id;
    sim.setActiveHideSeat(entry.seatIndex);
    syncSquadHeaderUI();
    showCallout(
      `${coverNote}holding ${entry.emoji} ${entry.shortName} — aim & tap any sneaky spot to hide!`,
      2800
    );
    return;
  }

  // Simultaneous Seek + Tap-to-Hide: toggle placing this already-found relic anytime!
  const armed = sim.toggleArmHideSeat(entry.seatIndex);
  if (armed !== null) {
    activeGroup.mySeatIndex = entry.seatIndex;
    activeGroup.myArtifactKind = entry.id;
    showCallout(
      `${coverNote}placing ${entry.emoji} ${entry.shortName} — aim at rock, cover, or a Manta/Dolphin & tap!`,
      3000
    );
  } else {
    showCallout('Switched back to seeking remaining relics!', 1800);
  }
  syncSquadHeaderUI();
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
  if (code === 'KeyG') {
    sim?.tryCamoInteract(0, 0);
  }
  if (code === 'Enter') {
    sim?.tryPrimaryAction(0, 0);
  }
  if (code === 'Escape' && sim) {
    if (sim.getCarriedCamoKind() !== null) {
      const dropped = sim.dropCarriedCamoProp();
      const lbl = dropped === 'coral' ? '🪸 Coral' : dropped === 'kelp' ? '🌿 Kelp' : '🪨 Stone';
      showCallout(`Set ${lbl} down on the reef here!`, 1800);
    } else if (sim.getArmedHideSeat() !== null) {
      sim.disarmHideMode();
      syncSquadHeaderUI();
      showCallout('Switched back to seeking relics!', 1800);
    }
  }
  if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3' || code === 'Digit4') {
    handleRelicDockSlotTap(Number(code.slice(5)) - 1);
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

camoBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlockFromGesture();
  if (!sim) return;
  if (sim.getCarriedCamoKind() !== null) {
    const dropped = sim.dropCarriedCamoProp();
    const lbl = dropped === 'coral' ? '🪸 Coral' : dropped === 'kelp' ? '🌿 Kelp' : '🪨 Stone';
    showCallout(`Set ${lbl} down on the reef here!`, 1800);
  } else {
    sim.tryCamoInteract(0, 0);
  }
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

hudSquadPill?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!worldLoaded) return;
  if (safetySettings.quietMode || activeGroup?.isQuietDive) {
    void resumeLiveNudgesFromRoam();
  } else {
    void openSquadOverlay('reveals');
  }
});

squadBtn?.addEventListener('click', () => {
  if (!worldLoaded) return;
  if (squadOverlay && !squadOverlay.classList.contains('hidden')) {
    closeAllOverlays();
  } else {
    void openSquadOverlay('reveals');
  }
});

msgTabReveals?.addEventListener('click', () => {
  msgModalTab = 'reveals';
  renderBanterInbox();
  syncMsgModalTabs();
  void refreshBanterInbox(false);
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
  showCallout('🧘 Roaming free! Tap 🧘 RESUME (top bar) anytime to rejoin nudges.', 4500);
  void handleStartNewDive(true, 'new');
});

challengeBannerCloseBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (activeGroup) {
    dismissedChallengeGroupId = activeGroup.groupId;
  }
  challengeBanner?.classList.add('hidden');
});

hiderRevealCloseBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (hiderRevealTimer !== null) {
    window.clearTimeout(hiderRevealTimer);
    hiderRevealTimer = null;
  }
  hiderRevealToast?.classList.add('hidden');
});

calloutCloseBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (calloutTimer !== null) {
    window.clearTimeout(calloutTimer);
    calloutTimer = null;
  }
  calloutEl?.classList.add('hidden');
});

bottleToastCloseBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (lastBottleToastRef) {
    dismissedBottleId = lastBottleToastRef.id;
  }
  bottleToast?.classList.add('hidden');
});

hiderRevealReplyBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  hiderRevealToast?.classList.add('hidden');
  if (lastRevealedToastSeatIndex !== null && activeGroup?.bottles) {
    const matchingBottle = activeGroup.bottles.find(
      (b) => b.seatIndex === lastRevealedToastSeatIndex && b.kind === 'reveal_marker'
    );
    if (matchingBottle && matchingBottle.needsMessage) {
      openBottleNotePopup(matchingBottle);
      return;
    }
  }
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
  if (lastBottleToastRef && (lastBottleToastRef.needsMessage || !lastBottleToastRef.banterId)) {
    openBottleNotePopup(lastBottleToastRef);
    return;
  }
  void openSquadOverlay('reveals');
});

bottleToastBlockBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!lastBottleToastRef) return;
  const meLower = playerState.username.toLowerCase();
  const targetUser =
    lastBottleToastRef.originalHider &&
    lastBottleToastRef.originalHider.toLowerCase() !== meLower
      ? lastBottleToastRef.originalHider
      : lastBottleToastRef.author;
  if (targetUser && targetUser.toLowerCase() !== meLower) {
    void handleUpdateSafety({ action: 'block_user', username: targetUser });
  }
});

bottleNoteCloseBtn?.addEventListener('click', () => {
  closeAllOverlays();
});

bottleNoteOverlay?.addEventListener('click', (e) => {
  if (e.target === bottleNoteOverlay && worldLoaded) {
    closeAllOverlays();
  }
});

bottleNoteSendBtn?.addEventListener('click', () => {
  void handleSaveFoundBottleNote();
});

bottleNoteInput?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    void handleSaveFoundBottleNote();
  }
});

bottleNoteBlockBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  const targetUser = activeBottlePopup?.originalHider ?? null;
  if (targetUser && targetUser.toLowerCase() !== playerState.username.toLowerCase()) {
    void handleUpdateSafety({ action: 'block_user', username: targetUser });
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
  slot.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    audio.unlockFromGesture();
  });
  slot.addEventListener('click', (e) => {
    e.stopPropagation();
    const kind = slot.dataset.relic as ArtifactKind | undefined;
    if (!kind) return;
    const entry = ARTIFACT_CATALOG[kind];
    handleRelicDockSlotTap(entry.seatIndex);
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
    renderLobbyOverlay();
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

debriefViewSummary?.addEventListener('click', () => {
  debriefViewTab = 'summary';
  syncDebriefViewTabs();
});

debriefViewRanks?.addEventListener('click', () => {
  debriefViewTab = 'ranks';
  renderDebriefBoard();
  syncDebriefViewTabs();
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

insightsHuntPastBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!insightsReady) return;
  const needsResumeQuiet = safetySettings.quietMode;
  const shouldSwitchToPast =
    activeDiveMode !== 'past' || Boolean(activeGroup?.isQuietDive);
  dismissDiveInsights();
  if (needsResumeQuiet) {
    void resumeLiveNudgesFromRoam();
  } else if (shouldSwitchToPast) {
    showToast('⚔️ Jumping in with past hides & open nudges!');
    void handleStartNewDive(false, 'past');
  }
});

insightsDiveNewBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!insightsReady) return;
  const dualModeVisible = hasPastHidesOrNudges();
  const shouldSwitchToNew = dualModeVisible && (!hasEnteredReefOnce || activeDiveMode !== 'new');
  dismissDiveInsights();
  if (shouldSwitchToNew) {
    showToast('🌊 Diving into a fresh reef with new players!');
    void handleStartNewDive(false, 'new');
  }
});

lobbyTabTrench?.addEventListener('click', () => {
  activeBoardTab = 'trench';
  renderLobbyOverlay(true);
});

lobbyTabCumul?.addEventListener('click', () => {
  activeBoardTab = 'cumulative';
  renderLobbyOverlay(true);
});

lobbyTabWeekly?.addEventListener('click', () => {
  activeBoardTab = 'weekly';
  renderLobbyOverlay(true);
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

debriefHuntPastBtn?.addEventListener('click', () => {
  audio.unlockFromGesture();
  if (safetySettings.quietMode) {
    void resumeLiveNudgesFromRoam();
  } else {
    showToast('⚔️ Hunting past players’ hides & open nudges!');
    void handleStartNewDive(false, 'past');
  }
});

nextGroupBtn?.addEventListener('click', () => {
  audio.unlockFromGesture();
  showToast('🌊 Diving into a fresh reef with new players!');
  void handleStartNewDive(false, 'new');
});

bindQuipInput(debriefQuipInput);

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
      onBottleClicked: (bottle) => {
        if (safetySettings.quietMode) return;
        if (bottle.needsMessage || !bottle.banterId) {
          openBottleNotePopup(bottle);
        } else {
          void openSquadOverlay('reveals');
        }
      },
      onCamoPropPickedUp: (kind) => {
        const lbl = kind === 'coral' ? '🪸 Coral' : kind === 'kelp' ? '🌿 Kelp' : '🪨 Stone';
        showCallout(
          `Holding ${lbl}! Follow the glowing beacon to your hidden relic & tap to hide it behind cover!`,
          3400
        );
      },
      onCollectBlockedByCover: (coverKind) => {
        const lbl = coverKind === 'coral' ? '🪸 Coral' : '🪨 Stone';
        showCallout(`🔒 Relic hidden behind ${lbl} — tap & pull the ${lbl} aside first!`, 2800);
      },
      onCamoPropPlaced: (ev) => {
        void handleCamoPropPlaced(ev);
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
    if (topBanterNudge) {
      await handleStartBanterHunt(topBanterNudge.banterId);
    } else if (topCounterHunt) {
      await handleStartCounterHunt(topCounterHunt.groupId);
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
    setLoadingProgress(
      100,
      hasPastHidesOrNudges()
        ? 'Reef ready — Hunt Past Hides or Dive New Crew!'
        : 'Reef ready — tap Dive Into the Reef to swim!'
    );
  } catch (err) {
    console.error('Ocean initialization failed:', err);
    setLoadingProgress(100, 'Ready — choose your dive below!');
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
    syncInsightsStartButtons(true);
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
      syncInsightsStartButtons(false);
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
    if (topBanterNudge) {
      void handleStartBanterHunt(topBanterNudge.banterId);
    } else if (topCounterHunt) {
      void handleStartCounterHunt(topCounterHunt.groupId);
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
