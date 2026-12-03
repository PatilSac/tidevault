export const SURFACE_Y = 0;
export const WORLD_HALF_X = 192;
export const WORLD_HALF_Z = 240;

export const TRENCH_HOURS = 4;
export const TRENCH_DURATION_MS = TRENCH_HOURS * 60 * 60 * 1000;
export const GROUP_MAX_PLAYERS = 4;
export const SONAR_COOLDOWN_SEC = 60;
export const SONAR_REVEAL_SEC = 22;
export const HYDROPHONE_RANGE_M = 48;
export const COLLECT_REACH_M = 18;
export const HIDE_REACH_M = 15;

export type OceanBiomeId =
  | 'sunlit_reef'
  | 'kelp_cathedral'
  | 'twilight_trench'
  | 'biolume_grotto'
  | 'sunken_shoal'
  | 'thermal_rift';

export type ArtifactKind = 'flower_pot' | 'seashell' | 'statue' | 'wooden_boat';

export type CamoSurfaceType = 'sand' | 'rock' | 'coral' | 'wood';

export type LandmarkKind = 'shipwreck' | 'ruins' | 'grotto' | 'monolith';

export type TrenchModifierId =
  | 'standard'
  | 'night_shift'
  | 'radio_silence'
  | 'jetstream'
  | 'golden_tide';

export type TrenchModifierSpec = {
  id: TrenchModifierId;
  badge: string;
  label: string;
  description: string;
  sonarCooldownSec: number;
  hydrophoneRangeM: number;
  boostSpeedMs: number;
  completionBonusPts: number;
};

export const TRENCH_MODIFIERS: ReadonlyArray<TrenchModifierSpec> = [
  {
    id: 'standard',
    badge: '🌊 CLASSIC CANYON',
    label: 'Classic Dive',
    description: 'Standard 60s Sonar, 48m Hydrophone & dynamic day-to-night cycle.',
    sonarCooldownSec: SONAR_COOLDOWN_SEC,
    hydrophoneRangeM: HYDROPHONE_RANGE_M,
    boostSpeedMs: 24.5,
    completionBonusPts: 0,
  },
  {
    id: 'night_shift',
    badge: '🌑 ABYSSAL NIGHT SHIFT',
    label: 'Abyssal Night Shift',
    description: 'Longer nocturnal glow, dive-torch focus & +250 completion bonus.',
    sonarCooldownSec: SONAR_COOLDOWN_SEC,
    hydrophoneRangeM: HYDROPHONE_RANGE_M + 8,
    boostSpeedMs: 24.5,
    completionBonusPts: 250,
  },
  {
    id: 'radio_silence',
    badge: '📡 RADIO SILENCE',
    label: 'Radio Silence',
    description: '90s Sonar cooldown, wide 72m Hydrophone range & +350 stealth bonus.',
    sonarCooldownSec: 90,
    hydrophoneRangeM: 72,
    boostSpeedMs: 25.5,
    completionBonusPts: 350,
  },
  {
    id: 'jetstream',
    badge: '⚡ JETSTREAM SURGE',
    label: 'Jetstream Surge',
    description: 'Supercharged 31 m/s boost currents & +200 speedrun bonus.',
    sonarCooldownSec: SONAR_COOLDOWN_SEC,
    hydrophoneRangeM: HYDROPHONE_RANGE_M,
    boostSpeedMs: 31.0,
    completionBonusPts: 200,
  },
  {
    id: 'golden_tide',
    badge: '✨ GOLDEN TIDE',
    label: 'Golden Tide',
    description: 'Radiant sunbeams & +300 bonus points for clearing all 3 relics.',
    sonarCooldownSec: SONAR_COOLDOWN_SEC,
    hydrophoneRangeM: HYDROPHONE_RANGE_M,
    boostSpeedMs: 25.5,
    completionBonusPts: 300,
  },
];

export function getTrenchModifier(trenchNumber: number): TrenchModifierSpec {
  const idx = ((Math.abs(trenchNumber) % TRENCH_MODIFIERS.length) + TRENCH_MODIFIERS.length) % TRENCH_MODIFIERS.length;
  return TRENCH_MODIFIERS[idx] ?? TRENCH_MODIFIERS[0]!;
}

export type OceanZoneSpec = {
  zone: number;
  biome: OceanBiomeId;
  title: string;
  subtitle: string;
  waterSummary: string;
  kelpDensity: number;
  causticStrength: number;
  fogDensity: number;
};

export const OCEAN_ZONES: ReadonlyArray<OceanZoneSpec> = [
  {
    zone: 1,
    biome: 'sunlit_reef',
    title: 'Sunlit Coral Canyon',
    subtitle: 'Turquoise Shallows · Bright Caustics & Manta Crossing',
    waterSummary: 'Crystal Turquoise · High Sunbeams',
    kelpDensity: 1.0,
    causticStrength: 1.15,
    fogDensity: 0.0085,
  },
  {
    zone: 2,
    biome: 'kelp_cathedral',
    title: 'Emerald Kelp Cathedral',
    subtitle: 'Jade Canopy · Towering Fronds & Amber Rays',
    waterSummary: 'Emerald Current · Dense Kelp',
    kelpDensity: 1.45,
    causticStrength: 0.95,
    fogDensity: 0.0102,
  },
  {
    zone: 3,
    biome: 'twilight_trench',
    title: 'Twilight Sapphire Trench',
    subtitle: 'Cobalt Deep · Biolume Sponges & Glowing Jellies',
    waterSummary: 'Sapphire Twilight · Cool Surge',
    kelpDensity: 0.85,
    causticStrength: 0.72,
    fogDensity: 0.0112,
  },
  {
    zone: 4,
    biome: 'biolume_grotto',
    title: 'Violet Biolume Grotto',
    subtitle: 'Indigo Depths · Magenta Crystal Caverns',
    waterSummary: 'Indigo Biolume · Neon Spores',
    kelpDensity: 0.95,
    causticStrength: 0.85,
    fogDensity: 0.0108,
  },
  {
    zone: 5,
    biome: 'sunken_shoal',
    title: 'Sunken Galleon Shoal',
    subtitle: 'Golden Sandbars · Wreckage Corridor & Warm Rays',
    waterSummary: 'Amber Shoal · Calm Drift',
    kelpDensity: 1.1,
    causticStrength: 1.2,
    fogDensity: 0.009,
  },
  {
    zone: 6,
    biome: 'thermal_rift',
    title: 'Thermal Vent Rift',
    subtitle: 'Midnight Basalt · Hydrothermal Plumes & Leviathan Arch',
    waterSummary: 'Deep Midnight · Thermal Surge',
    kelpDensity: 0.75,
    causticStrength: 0.65,
    fogDensity: 0.0118,
  },
];

export const ARTIFACT_SLOTS: ReadonlyArray<ArtifactKind> = [
  'flower_pot',
  'seashell',
  'statue',
  'wooden_boat',
];

export type ArtifactCatalogEntry = {
  id: ArtifactKind;
  seatIndex: 0 | 1 | 2 | 3;
  name: string;
  shortName: string;
  emoji: string;
  lore: string;
};

export const ARTIFACT_CATALOG: Record<ArtifactKind, ArtifactCatalogEntry> = {
  flower_pot: {
    id: 'flower_pot',
    seatIndex: 0,
    name: 'Sunken Flower Pot',
    shortName: 'Flower Pot',
    emoji: '🪴',
    lore: 'Chipped terracotta vessel dusted with coralline growth.',
  },
  seashell: {
    id: 'seashell',
    seatIndex: 1,
    name: 'Ribbed Conch Seashell',
    shortName: 'Seashell',
    emoji: '🐚',
    lore: 'Spiraled benthic shell blending cleanly against sand and stone.',
  },
  statue: {
    id: 'statue',
    seatIndex: 2,
    name: 'Sea-Stone Statue',
    shortName: 'Statue',
    emoji: '🗿',
    lore: 'Weathered reef bust carved by forgotten divers.',
  },
  wooden_boat: {
    id: 'wooden_boat',
    seatIndex: 3,
    name: 'Small Wooden Boat',
    shortName: 'Wooden Boat',
    emoji: '⛵',
    lore: 'Miniature planked hull resting silently beneath the waves.',
  },
};

export function getArtifactForSeat(seatIndex: number): ArtifactCatalogEntry {
  const safe = ((seatIndex % ARTIFACT_SLOTS.length) + ARTIFACT_SLOTS.length) % ARTIFACT_SLOTS.length;
  const kind = ARTIFACT_SLOTS[safe] ?? 'flower_pot';
  return ARTIFACT_CATALOG[kind];
}

export type ArtifactPlacement = {
  seatIndex: number;
  kind: ArtifactKind;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  yaw: number;
  surfaceType: CamoSurfaceType;
  craftScore: number;
  zoneHint: string;
};

export type DiveLandmark = {
  kind: LandmarkKind;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
};

export type TrenchSlotInfo = {
  trenchId: string;
  dateKey: string;
  slotIndex: number;
  trenchNumber: number;
  startMs: number;
  endMs: number;
};

export type DailyDiveSpec = {
  dateKey: string;
  trenchId: string;
  trenchNumber: number;
  slotIndex: number;
  startMs: number;
  endMs: number;
  diveNumber: number;
  seed: number;
  zoneNumber: number;
  biome: OceanBiomeId;
  title: string;
  subtitle: string;
  waterSummary: string;
  kelpDensity: number;
  causticStrength: number;
  fogDensity: number;
  trenchName: string;
  modifier: TrenchModifierSpec;
  curveAmpA: number;
  curveFreqA: number;
  curvePhaseA: number;
  curveAmpB: number;
  curvePhaseB: number;
  floorBaseDepth: number;
  baseHalfWidth: number;
  grottoZ: number;
  grottoSide: -1 | 1;
  kelpCoveZ: number;
  kelpCoveSide: -1 | 1;
  spawn: { x: number; y: number; z: number };
  landmarks: DiveLandmark[];
};

const TRENCH_PREFIXES = [
  'Coral',
  'Whispering',
  'Sunken',
  'Azure',
  'Jade',
  'Velvet',
  'Amber',
  'Luminous',
  'Gilded',
  'Twilight',
  'Phantom',
  'Pearl',
] as const;

const TRENCH_NOUNS = [
  'Canyon',
  'Basin',
  'Sanctuary',
  'Gorge',
  'Lagoon',
  'Rift',
  'Trench',
  'Shelf',
  'Cathedral',
  'Caldera',
  'Passage',
  'Vault',
] as const;

const GROUP_ADJECTIVES = [
  'Cobalt',
  'Amber',
  'Silver',
  'Jade',
  'Crimson',
  'Luminous',
  'Sapphire',
  'Tidal',
  'Obsidian',
  'Velvet',
  'Drift',
  'Gilded',
  'Phantom',
  'Coral',
  'Midnight',
  'Azure',
  'Quiet',
  'Deep',
  'Storm',
  'Sunlit',
  'Kelp',
  'Pearled',
  'Brine',
  'Nacre',
  'Pelagic',
  'Benthic',
  'Canyon',
  'Arch',
  'Grotto',
  'Current',
  'Reef',
  'Sunken',
] as const;

const GROUP_CREATURES = [
  'Nautilus',
  'Manta',
  'Dolphins',
  'Marlin',
  'Otters',
  'Ray',
  'Seahorse',
  'Turtles',
  'Orca',
  'Barracuda',
  'Lanternfish',
  'Squid',
  'Octopus',
  'Narwhal',
  'Beluga',
  'Herons',
  'Pelicans',
  'Cormorants',
  'Starfish',
  'Urchins',
  'Shells',
  'Anemone',
  'Galleon',
  'Tritons',
  'Siren',
  'Currents',
  'Drifters',
  'Seekers',
  'Sentinels',
  'Rovers',
  'Scouts',
  'Voyagers',
] as const;

export function getUtcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function hashDateKey(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getDailyDiveNumber(dateKey: string): number {
  const epochMs = Date.UTC(2026, 0, 1);
  const parsedMs = Date.parse(`${dateKey}T00:00:00Z`);
  if (Number.isNaN(parsedMs)) return 1;
  return Math.max(1, Math.floor((parsedMs - epochMs) / 86_400_000) + 1);
}

export function getTrenchSlotInfo(nowMs = Date.now()): TrenchSlotInfo {
  const epochMs = Date.UTC(2026, 0, 1);
  const clampedNow = Math.max(epochMs, nowMs);
  const startMs = Math.floor(clampedNow / TRENCH_DURATION_MS) * TRENCH_DURATION_MS;
  const endMs = startMs + TRENCH_DURATION_MS;
  const startDate = new Date(startMs);
  const dateKey = getUtcDateKey(startDate);
  const slotIndex = Math.floor(startDate.getUTCHours() / TRENCH_HOURS);
  const diveDay = getDailyDiveNumber(dateKey);
  const trenchNumber = (diveDay - 1) * (24 / TRENCH_HOURS) + slotIndex + 1;
  return {
    trenchId: `${dateKey}-T${slotIndex}`,
    dateKey,
    slotIndex,
    trenchNumber,
    startMs,
    endMs,
  };
}

export function parseTrenchId(trenchId: string): TrenchSlotInfo | null {
  const match = /^(\d{4}-\d{2}-\d{2})-T([0-5])$/.exec(trenchId.trim());
  if (!match) return null;
  const dateKey = match[1]!;
  const slotIndex = Number.parseInt(match[2]!, 10);
  const baseMs = Date.parse(`${dateKey}T00:00:00Z`);
  if (Number.isNaN(baseMs)) return null;
  const startMs = baseMs + slotIndex * TRENCH_DURATION_MS;
  return getTrenchSlotInfo(startMs);
}

export function getDailyFeaturedZone(dateKeyOrTrenchNumber: string | number): number {
  const num =
    typeof dateKeyOrTrenchNumber === 'number'
      ? dateKeyOrTrenchNumber
      : getDailyDiveNumber(dateKeyOrTrenchNumber);
  return ((Math.max(1, num) - 1) % OCEAN_ZONES.length) + 1;
}

export function getZoneSpec(zoneNumber: number): OceanZoneSpec {
  const clamped = Math.max(1, Math.min(OCEAN_ZONES.length, Math.round(zoneNumber)));
  return OCEAN_ZONES[clamped - 1] ?? OCEAN_ZONES[0]!;
}

export function generateGroupName(groupSeq: number, trenchSeed: number): string {
  const n = Math.max(1, Math.round(groupSeq));
  const totalCombos = GROUP_ADJECTIVES.length * GROUP_CREATURES.length;
  // Coprime permutation across trench seeds so each trench feels distinct cleanly
  const adjOffset = trenchSeed % GROUP_ADJECTIVES.length;
  const nounOffset = (trenchSeed >>> 5) % GROUP_CREATURES.length;
  const zeroIdx = (n - 1) % totalCombos;
  const cycle = Math.floor((n - 1) / totalCombos);
  const adjIdx = (zeroIdx + adjOffset) % GROUP_ADJECTIVES.length;
  const nounIdx = (Math.floor(zeroIdx / GROUP_ADJECTIVES.length) * 7 + adjIdx * 3 + nounOffset) % GROUP_CREATURES.length;
  const adj = GROUP_ADJECTIVES[adjIdx] ?? 'Cobalt';
  const creature = GROUP_CREATURES[nounIdx] ?? 'Nautilus';
  const serial = Math.floor((n - 1) / totalCombos) > 0 ? ` #${cycle + 1}-${n}` : ` #${n}`;
  return `${adj} ${creature}${serial}`;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function getChannelCenterX(
  z: number,
  dive: Pick<DailyDiveSpec, 'curveAmpA' | 'curveFreqA' | 'curvePhaseA' | 'curveAmpB' | 'curvePhaseB'>
): number {
  return (
    Math.sin(z * dive.curveFreqA + dive.curvePhaseA) * dive.curveAmpA +
    Math.cos(z * 0.022 + dive.curvePhaseB) * dive.curveAmpB
  );
}

export function getChannelHalfWidth(
  z: number,
  dive: Pick<DailyDiveSpec, 'baseHalfWidth' | 'grottoZ' | 'kelpCoveZ'>
): number {
  const grottoBulge = Math.exp(-Math.pow((z - dive.grottoZ) / 34, 2)) * 14;
  const kelpBulge = Math.exp(-Math.pow((z - dive.kelpCoveZ) / 32, 2)) * 12;
  // Wide transverse East & West cross-canyon wings in the middle of the map (+ shaped vastness)
  const crossArmBulge = Math.exp(-Math.pow((z + 4) / 34, 2)) * 56;
  const wave = Math.sin(z * 0.042) * 3.5;
  return dive.baseHalfWidth + grottoBulge + kelpBulge + crossArmBulge + wave;
}

/**
 * Deterministic position for the coral-encrusted Crashed Plane Reef at the far North end of the canyon.
 */
export function getPlaneReefSpot(
  dive: Pick<
    DailyDiveSpec,
    | 'curveAmpA'
    | 'curveFreqA'
    | 'curvePhaseA'
    | 'curveAmpB'
    | 'curvePhaseB'
    | 'baseHalfWidth'
    | 'grottoZ'
    | 'grottoSide'
    | 'kelpCoveZ'
    | 'kelpCoveSide'
    | 'floorBaseDepth'
  >
): { x: number; y: number; z: number; yaw: number } {
  const z = -170;
  const x = getChannelCenterX(z, dive) + 6.5;
  const y = getSeabedHeight(x, z, dive) + 2.4;
  return { x, y, z, yaw: 0.42 };
}

/**
 * Deterministic seabed + flanking mountain heightfield.
 */
export function getSeabedHeight(
  x: number,
  z: number,
  dive: Pick<
    DailyDiveSpec,
    | 'curveAmpA'
    | 'curveFreqA'
    | 'curvePhaseA'
    | 'curveAmpB'
    | 'curvePhaseB'
    | 'baseHalfWidth'
    | 'grottoZ'
    | 'grottoSide'
    | 'kelpCoveZ'
    | 'kelpCoveSide'
    | 'floorBaseDepth'
  >
): number {
  const cx = getChannelCenterX(z, dive);
  const hw = getChannelHalfWidth(z, dive);

  const grottoFactor = Math.exp(-Math.pow((z - dive.grottoZ) / 28, 2));
  const kelpFactor = Math.exp(-Math.pow((z - dive.kelpCoveZ) / 28, 2));
  const shiftX = dive.grottoSide * grottoFactor * 12 + dive.kelpCoveSide * kelpFactor * 10;
  const dx = x - (cx + shiftX);
  const absDx = Math.abs(dx);

  const depthProgress = clamp01((200 - z) / 400);
  const floorBase = dive.floorBaseDepth - depthProgress * 8.5;

  const sandDunes =
    Math.sin(x * 0.065 + z * 0.045 + dive.curvePhaseA) * 2.35 +
    Math.cos(x * 0.13 - z * 0.088 + dive.curvePhaseB) * 1.25 +
    Math.sin(x * 0.22 + z * 0.18) * 0.55;

  const midShoal =
    Math.exp(-Math.pow(Math.abs(dx) / 14, 2)) *
    Math.sin(z * 0.052 + dive.curvePhaseB) *
    2.6;

  const sideRatio = Math.max(0, (absDx - hw) / 26);
  const mountainRamp = smoothstep(0.0, 1.0, sideRatio);
  const innerRidge = Math.pow(sideRatio, 1.15) * 40;

  const cliffNoise =
    (Math.sin(x * 0.068 + dive.curvePhaseA) * Math.cos(z * 0.055 - dive.curvePhaseB) * 10.2 +
      Math.sin(x * 0.14 - z * 0.11) * 5.0 +
      Math.abs(Math.sin(x * 0.042 + z * 0.038)) * 9.2) *
    mountainRamp;

  // Curved natural canyon cove amphitheater end walls (N/S ends + E/W cross-arm perimeter cliffs)
  const coveBend = Math.pow(Math.min(1.55, absDx / Math.max(12, hw)), 1.5) * 14;
  const endWallN = smoothstep(-188 + coveBend, -236, z) * 35;
  const endWallS = smoothstep(192 - coveBend, 236, z) * 33;
  const endWallEW = smoothstep(144, 186, Math.abs(x)) * 34;
  const endWeight = clamp01((endWallN + endWallS + endWallEW) / 14);
  const endNoise =
    endWeight *
    (Math.sin(x * 0.085 + z * 0.065 + dive.curvePhaseA) * 5.8 +
      Math.cos(x * 0.16 - z * 0.12 + dive.curvePhaseB) * 3.4 +
      Math.abs(Math.sin(x * 0.055 - z * 0.048)) * 4.5);

  const sandbar = Math.exp(-Math.pow((z - 15) / 65, 2)) * Math.exp(-Math.pow(dx / 18, 2)) * 3.1;

  const rawHeight =
    floorBase +
    sandDunes +
    midShoal +
    sandbar +
    innerRidge +
    cliffNoise +
    endWallN +
    endWallS +
    endWallEW +
    endNoise;
  return Math.min(SURFACE_Y + 4.5, rawHeight);
}

/**
 * Returns 1.0 on central sandy canyon floor and fades rapidly up rocky mountain walls.
 */
export function getSandMask(
  x: number,
  z: number,
  dive: Pick<
    DailyDiveSpec,
    | 'curveAmpA'
    | 'curveFreqA'
    | 'curvePhaseA'
    | 'curveAmpB'
    | 'curvePhaseB'
    | 'baseHalfWidth'
    | 'grottoZ'
    | 'grottoSide'
    | 'kelpCoveZ'
    | 'kelpCoveSide'
  >
): number {
  const cx = getChannelCenterX(z, dive);
  const hw = getChannelHalfWidth(z, dive);
  const grottoFactor = Math.exp(-Math.pow((z - dive.grottoZ) / 28, 2));
  const kelpFactor = Math.exp(-Math.pow((z - dive.kelpCoveZ) / 28, 2));
  const shiftX = dive.grottoSide * grottoFactor * 12 + dive.kelpCoveSide * kelpFactor * 10;
  const absDx = Math.abs(x - (cx + shiftX));
  const edgeFade = 1 - smoothstep(hw - 6, hw + 9, absDx);
  const endFade = (1 - smoothstep(184, 218, Math.abs(z))) * (1 - smoothstep(138, 174, Math.abs(x)));
  return clamp01(edgeFade * endFade);
}

export function classifyZoneHint(x: number, z: number, dive: DailyDiveSpec): string {
  const planeSpot = getPlaneReefSpot(dive);
  if (Math.hypot(x - planeSpot.x, z - planeSpot.z) < 32) {
    return 'Near Crashed Plane Reef';
  }
  for (const lm of dive.landmarks) {
    const d = Math.hypot(x - lm.x, z - lm.z);
    if (d < 34) {
      return `Near ${lm.name}`;
    }
  }
  const cx = getChannelCenterX(z, dive);
  if (Math.abs(z + 4) < 52) {
    if (x - cx > 36) return 'East Coral Wing';
    if (x - cx < -36) return 'West Lagoon Wing';
  }
  const sand = getSandMask(x, z, dive);
  if (sand < 0.35) {
    return z > 0 ? 'South Cliff Ridge' : 'North Canyon Wall';
  }
  if (z > 90) return 'South Reef Shallows';
  if (z > -20) return 'Mid Canyon Crossroads';
  if (z > -120) return 'Northern Deep Shelf';
  return 'Deep North Basin';
}

export function validateArtifactPlacement(
  pos: { x: number; y: number; z: number },
  dive: DailyDiveSpec,
  existingPlacements: ReadonlyArray<Pick<ArtifactPlacement, 'x' | 'y' | 'z' | 'seatIndex'>> = [],
  mySeatIndex = -1
): { valid: boolean; reason?: string } {
  const { x, y, z } = pos;
  if (![x, y, z].every((n) => typeof n === 'number' && Number.isFinite(n))) {
    return { valid: false, reason: 'Invalid coordinates' };
  }
  if (Math.abs(x) > WORLD_HALF_X - 15 || Math.abs(z) > WORLD_HALF_Z - 15) {
    return { valid: false, reason: 'Too close to canyon perimeter' };
  }
  if (y > SURFACE_Y - 1.2) {
    return { valid: false, reason: 'Must place underwater below surface' };
  }
  const floor = getSeabedHeight(x, z, dive);
  if (y < floor - 1.35) {
    return { valid: false, reason: 'Cannot bury deep beneath solid rock floor' };
  }
  const distSpawn = Math.hypot(x - dive.spawn.x, y - dive.spawn.y, z - dive.spawn.z);
  if (distSpawn < 8.5) {
    return { valid: false, reason: 'Swim farther from spawn before hiding' };
  }
  for (const other of existingPlacements) {
    if (other.seatIndex === mySeatIndex) continue;
    const dOther = Math.hypot(x - other.x, y - other.y, z - other.z);
    if (dOther < 4.5) {
      return { valid: false, reason: 'Too close to another hidden object' };
    }
  }
  return { valid: true };
}

export function computeHideCraftScore(
  placement: Pick<ArtifactPlacement, 'x' | 'y' | 'z' | 'ny' | 'surfaceType'>,
  dive: DailyDiveSpec
): number {
  const { x, y, z, ny, surfaceType } = placement;
  const distSpawn = Math.hypot(x - dive.spawn.x, z - dive.spawn.z);
  const distScore = Math.min(480, Math.round(distSpawn * 1.45));

  const sandMask = getSandMask(x, z, dive);
  const offHighwayBonus = Math.round((1 - sandMask) * 380);

  let coverBonus = 180;
  for (const lm of dive.landmarks) {
    const d = Math.hypot(x - lm.x, z - lm.z);
    if (d < 28) {
      coverBonus = Math.max(coverBonus, 390);
    }
  }
  if (surfaceType === 'coral' || surfaceType === 'wood') {
    coverBonus += 170;
  } else if (surfaceType === 'rock') {
    coverBonus += 140;
  }

  // Sheltered slopes, cliff ledges & crevices beat open flat sand
  const slopeBonus = Math.round((1 - Math.max(0, Math.min(1, Math.abs(ny)))) * 220);
  const depthBonus = Math.min(240, Math.round(Math.max(0, -y - 12) * 7));

  return Math.max(300, Math.min(1500, 260 + distScore + offHighwayBonus + coverBonus + slopeBonus + depthBonus));
}

export const CANYON_SPUR_CONFIGS: ReadonlyArray<{
  z: number;
  side: -1 | 1;
  offset: number;
  h: number;
  rx: number;
  rz: number;
}> = [
  { z: 162, side: -1, offset: 15, h: 17, rx: 10.0, rz: 15 },
  { z: 108, side: 1, offset: 14, h: 18, rx: 10.5, rz: 15 },
  { z: 62, side: -1, offset: 15, h: 20, rx: 11.0, rz: 16 },
  { z: 4, side: 1, offset: 15, h: 20, rx: 10.5, rz: 16 },
  { z: -34, side: -1, offset: 14, h: 19, rx: 10.0, rz: 15 },
  { z: -84, side: 1, offset: 14, h: 20, rx: 10.0, rz: 15 },
  { z: -130, side: -1, offset: 15, h: 22, rx: 10.5, rz: 16 },
];

export function getApproxTerrainSurfaceY(x: number, z: number, dive: DailyDiveSpec): number {
  let h = getSeabedHeight(x, z, dive);
  for (const s of CANYON_SPUR_CONFIGS) {
    const sx = getChannelCenterX(s.z, dive) + s.side * s.offset;
    const dx = (x - sx) / s.rx;
    const dz = (z - s.z) / s.rz;
    const d2 = dx * dx + dz * dz;
    if (d2 < 1.25) {
      const sy = getSeabedHeight(sx, s.z, dive) + s.h * Math.max(0, 1 - d2 * 0.72);
      if (sy > h) h = sy;
    }
  }
  const shipLm = dive.landmarks.find((l) => l.kind === 'shipwreck');
  if (shipLm) {
    const sd = Math.hypot(x - shipLm.x, z - shipLm.z);
    if (sd < 13) {
      h += Math.exp(-Math.pow(sd / 8.5, 2)) * 3.8;
    }
  }
  return Math.min(SURFACE_Y - 1.8, h);
}

export function generateBotPlacementsForGroup(
  dive: DailyDiveSpec,
  groupSeed: number
): ArtifactPlacement[] {
  const rng = createRng((dive.seed ^ groupSeed ^ 0x9e3779b9) >>> 0);
  const placements: ArtifactPlacement[] = [];

  // 8 varied hiding archetypes across sand bars, wrecks, coral arches, kelp groves & canyon ridges
  const archetypes: Array<{
    buildPos: () => { x: number; yOffset: number; z: number; surfaceType: CamoSurfaceType; slopeNy: number };
  }> = [
    {
      // Near Sunken Brigantine or Submarine Hull
      buildPos: () => {
        const lm = dive.landmarks[0]!;
        const ang = rng() * Math.PI * 2;
        const rad = 3.5 + rng() * 5.0;
        return {
          x: lm.x + Math.cos(ang) * rad,
          yOffset: 0.35 + rng() * 1.4,
          z: lm.z + Math.sin(ang) * rad,
          surfaceType: 'wood',
          slopeNy: 0.72,
        };
      },
    },
    {
      // Canyon Mountain Shelf / Ledge
      buildPos: () => {
        const z = -95 + (rng() - 0.5) * 180;
        const side = rng() < 0.5 ? -1 : 1;
        const cx = getChannelCenterX(z, dive);
        const hw = getChannelHalfWidth(z, dive);
        const x = cx + side * (hw + 6 + rng() * 14);
        return {
          x,
          yOffset: 0.35 + rng() * 0.45,
          z,
          surfaceType: 'rock',
          slopeNy: 0.65,
        };
      },
    },
    {
      // Coral Reef Pocket near Kelp Cove or Ruins
      buildPos: () => {
        const z = dive.kelpCoveZ + (rng() - 0.5) * 26;
        const cx = getChannelCenterX(z, dive);
        const x = cx + dive.kelpCoveSide * (10 + rng() * 15);
        return {
          x,
          yOffset: 0.35 + rng() * 0.4,
          z,
          surfaceType: 'coral',
          slopeNy: 0.82,
        };
      },
    },
    {
      // Deep North Basin / Leviathan Arch Sanctuary
      buildPos: () => {
        const lm = dive.landmarks[3]!;
        const ang = rng() * Math.PI * 2;
        const rad = 6 + rng() * 14;
        return {
          x: lm.x + Math.cos(ang) * rad,
          yOffset: 0.4 + rng() * 0.6,
          z: lm.z + Math.sin(ang) * rad,
          surfaceType: 'rock',
          slopeNy: 0.78,
        };
      },
    },
    {
      // Sunken Archway Colonnade Base
      buildPos: () => {
        const lm = dive.landmarks[1]!;
        const ang = rng() * Math.PI * 2;
        const rad = 4 + rng() * 11;
        return {
          x: lm.x + Math.cos(ang) * rad,
          yOffset: 0.35,
          z: lm.z + Math.sin(ang) * rad,
          surfaceType: 'rock',
          slopeNy: 0.88,
        };
      },
    },
    {
      // Magenta Grotto Flank
      buildPos: () => {
        const lm = dive.landmarks[2]!;
        const ang = rng() * Math.PI * 2;
        const rad = 5 + rng() * 10;
        return {
          x: lm.x + Math.cos(ang) * rad,
          yOffset: 0.4,
          z: lm.z + Math.sin(ang) * rad,
          surfaceType: 'coral',
          slopeNy: 0.68,
        };
      },
    },
    {
      // South Reef Dunes behind Coral Bombs
      buildPos: () => {
        const z = 75 + rng() * 68;
        const cx = getChannelCenterX(z, dive);
        const side = rng() < 0.5 ? -1 : 1;
        const x = cx + side * (11 + rng() * 12);
        return {
          x,
          yOffset: 0.3,
          z,
          surfaceType: 'sand',
          slopeNy: 0.94,
        };
      },
    },
    {
      // Mid-Canyon East / West Cross-Wing Coral Cove (+ arms)
      buildPos: () => {
        const z = -4 + (rng() - 0.5) * 44;
        const cx = getChannelCenterX(z, dive);
        const side = rng() < 0.5 ? -1 : 1;
        const x = cx + side * (42 + rng() * 34);
        return {
          x,
          yOffset: 0.35 + rng() * 0.4,
          z,
          surfaceType: 'coral',
          slopeNy: 0.82,
        };
      },
    },
    {
      // Far North Crashed Plane Coral Reef Wreck
      buildPos: () => {
        const ps = getPlaneReefSpot(dive);
        const ang = rng() * Math.PI * 2;
        const rad = 5 + rng() * 11;
        return {
          x: ps.x + Math.cos(ang) * rad,
          yOffset: 0.4 + rng() * 0.6,
          z: ps.z + Math.sin(ang) * rad,
          surfaceType: 'coral',
          slopeNy: 0.78,
        };
      },
    },
    {
      // Mid-Canyon Reef Bench
      buildPos: () => {
        const z = -15 + (rng() - 0.5) * 90;
        const cx = getChannelCenterX(z, dive);
        const side = rng() < 0.5 ? -1 : 1;
        const hw = getChannelHalfWidth(z, dive);
        const x = cx + side * (hw * 0.72 + rng() * 7);
        return {
          x,
          yOffset: 0.32,
          z,
          surfaceType: 'coral',
          slopeNy: 0.86,
        };
      },
    },
  ];

  // Shuffle archetypes deterministically
  for (let i = archetypes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = archetypes[i]!;
    archetypes[i] = archetypes[j]!;
    archetypes[j] = tmp;
  }

  for (let seat = 0; seat < GROUP_MAX_PLAYERS; seat++) {
    const entry = getArtifactForSeat(seat);
    let chosen: ArtifactPlacement | null = null;

    for (let attempt = 0; attempt < 20; attempt++) {
      const arch = archetypes[(seat * 2 + attempt) % archetypes.length]!;
      const raw = arch.buildPos();
      const clampedX = Math.max(-WORLD_HALF_X + 18, Math.min(WORLD_HALF_X - 18, raw.x));
      const clampedZ = Math.max(-WORLD_HALF_Z + 18, Math.min(WORLD_HALF_Z - 18, raw.z));
      const floor = getApproxTerrainSurfaceY(clampedX, clampedZ, dive);
      const y = Math.min(SURFACE_Y - 2.6, floor + raw.yOffset + 0.25);

      // Estimate surface normal from terrain gradient including spurs/shoals
      const eps = 0.8;
      const gx = getApproxTerrainSurfaceY(clampedX + eps, clampedZ, dive) - getApproxTerrainSurfaceY(clampedX - eps, clampedZ, dive);
      const gz = getApproxTerrainSurfaceY(clampedX, clampedZ + eps, dive) - getApproxTerrainSurfaceY(clampedX, clampedZ - eps, dive);
      const nxRaw = -gx / (2 * eps);
      const nyRaw = Math.max(0.45, raw.slopeNy);
      const nzRaw = -gz / (2 * eps);
      const nLen = Math.hypot(nxRaw, nyRaw, nzRaw) || 1;

      const candidate = {
        seatIndex: seat,
        kind: entry.id,
        x: Number(clampedX.toFixed(1)),
        y: Number(y.toFixed(1)),
        z: Number(clampedZ.toFixed(1)),
        nx: Number((nxRaw / nLen).toFixed(3)),
        ny: Number((nyRaw / nLen).toFixed(3)),
        nz: Number((nzRaw / nLen).toFixed(3)),
        yaw: Number((rng() * Math.PI * 2).toFixed(2)),
        surfaceType: raw.surfaceType,
        craftScore: 0,
        zoneHint: '',
      };

      const check = validateArtifactPlacement(candidate, dive, placements, seat);
      if (check.valid) {
        candidate.craftScore = computeHideCraftScore(candidate, dive);
        candidate.zoneHint = classifyZoneHint(candidate.x, candidate.z, dive);
        chosen = candidate;
        break;
      }
    }

    if (!chosen) {
      const fallbackZ = 80 - seat * 65;
      const fallbackX = getChannelCenterX(fallbackZ, dive) + (seat % 2 === 0 ? -12 : 12);
      const floor = getApproxTerrainSurfaceY(fallbackX, fallbackZ, dive);
      chosen = {
        seatIndex: seat,
        kind: entry.id,
        x: Number(fallbackX.toFixed(1)),
        y: Number(Math.min(SURFACE_Y - 2.5, floor + 0.5).toFixed(1)),
        z: fallbackZ,
        nx: 0,
        ny: 1,
        nz: 0,
        yaw: Number((rng() * Math.PI * 2).toFixed(2)),
        surfaceType: seat % 2 === 0 ? 'rock' : 'coral',
        craftScore: 720,
        zoneHint: classifyZoneHint(fallbackX, fallbackZ, dive),
      };
    }

    placements.push(chosen);
  }

  return placements;
}

export function buildDailyDive(
  seedOrDateKey = getUtcDateKey(),
  overrideZoneNumber?: number
): DailyDiveSpec {
  const parsedTrench = parseTrenchId(seedOrDateKey);
  const trenchInfo: TrenchSlotInfo = parsedTrench ?? {
    trenchId: `${seedOrDateKey}-T0`,
    dateKey: seedOrDateKey,
    slotIndex: 0,
    trenchNumber: getDailyDiveNumber(seedOrDateKey),
    startMs: Date.parse(`${seedOrDateKey}T00:00:00Z`) || Date.now(),
    endMs: (Date.parse(`${seedOrDateKey}T00:00:00Z`) || Date.now()) + TRENCH_DURATION_MS,
  };

  const zoneNumber = overrideZoneNumber ?? getDailyFeaturedZone(trenchInfo.trenchNumber);
  const zoneSpec = getZoneSpec(zoneNumber);
  const diveNumber = getDailyDiveNumber(trenchInfo.dateKey);
  const seed = hashDateKey(`${trenchInfo.trenchId}:tidevault:${zoneNumber}`);
  const rng = createRng(seed);

  const prefix = TRENCH_PREFIXES[Math.floor(rng() * TRENCH_PREFIXES.length)] ?? 'Coral';
  const noun = TRENCH_NOUNS[Math.floor(rng() * TRENCH_NOUNS.length)] ?? 'Canyon';
  const trenchName = `${prefix} ${noun}`;

  const curveAmpA = 20 + rng() * 14;
  const curveFreqA = 0.013 + rng() * 0.004;
  const curvePhaseA = rng() * Math.PI * 2;
  const curveAmpB = 8 + rng() * 7;
  const curvePhaseB = rng() * Math.PI * 2;
  const floorBaseDepth = -35.0 - rng() * 2.5;
  const baseHalfWidth = 17.5 + rng() * 4.0;

  const grottoSide: -1 | 1 = rng() < 0.5 ? -1 : 1;
  const kelpCoveSide: -1 | 1 = grottoSide === 1 ? -1 : 1;
  const grottoZ = -58 + (rng() - 0.5) * 20;
  const kelpCoveZ = 58 + (rng() - 0.5) * 20;

  const spec: DailyDiveSpec = {
    dateKey: trenchInfo.dateKey,
    trenchId: trenchInfo.trenchId,
    trenchNumber: trenchInfo.trenchNumber,
    slotIndex: trenchInfo.slotIndex,
    startMs: trenchInfo.startMs,
    endMs: trenchInfo.endMs,
    diveNumber,
    seed,
    zoneNumber,
    biome: zoneSpec.biome,
    title: zoneSpec.title,
    subtitle: zoneSpec.subtitle,
    waterSummary: zoneSpec.waterSummary,
    kelpDensity: zoneSpec.kelpDensity,
    causticStrength: zoneSpec.causticStrength,
    fogDensity: zoneSpec.fogDensity,
    trenchName,
    modifier: getTrenchModifier(trenchInfo.trenchNumber),
    curveAmpA,
    curveFreqA,
    curvePhaseA,
    curveAmpB,
    curvePhaseB,
    floorBaseDepth,
    baseHalfWidth,
    grottoZ,
    grottoSide,
    kelpCoveZ,
    kelpCoveSide,
    spawn: { x: 0, y: -24, z: 184 },
    landmarks: [],
  };

  const spawnZ = 184;
  const spawnX = getChannelCenterX(spawnZ, spec);
  const spawnGround = getSeabedHeight(spawnX, spawnZ, spec);
  spec.spawn = {
    x: Number(spawnX.toFixed(1)),
    y: Number(Math.max(spawnGround + 10.5, -24.5).toFixed(1)),
    z: spawnZ,
  };

  const shipZ = 120 + (rng() - 0.5) * 12;
  const shipX = getChannelCenterX(shipZ, spec) + (rng() < 0.5 ? -9 : 9);
  const shipY = getSeabedHeight(shipX, shipZ, spec) + 5.0;

  const ruinsZ = 16 + (rng() - 0.5) * 14;
  const ruinsX = getChannelCenterX(ruinsZ, spec) + (rng() - 0.5) * 8;
  const ruinsY = getSeabedHeight(ruinsX, ruinsZ, spec);

  const grottoX = getChannelCenterX(grottoZ, spec) + grottoSide * (baseHalfWidth + 7);
  const grottoY = getSeabedHeight(grottoX, grottoZ, spec);

  const monoZ = -146 + (rng() - 0.5) * 12;
  const monoX = getChannelCenterX(monoZ, spec);
  const monoY = getSeabedHeight(monoX, monoZ, spec);

  spec.landmarks = [
    {
      kind: 'shipwreck',
      name: 'Sunken Brigantine Hull',
      x: Number(shipX.toFixed(1)),
      y: Number(shipY.toFixed(1)),
      z: Number(shipZ.toFixed(1)),
      yaw: (rng() - 0.5) * 0.9,
    },
    {
      kind: 'ruins',
      name: 'Sunken Archway Colonnade',
      x: Number(ruinsX.toFixed(1)),
      y: Number(ruinsY.toFixed(1)),
      z: Number(ruinsZ.toFixed(1)),
      yaw: (rng() - 0.5) * 0.6,
    },
    {
      kind: 'grotto',
      name: 'Magenta Crystal Grotto',
      x: Number(grottoX.toFixed(1)),
      y: Number(grottoY.toFixed(1)),
      z: Number(grottoZ.toFixed(1)),
      yaw: grottoSide > 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
    },
    {
      kind: 'monolith',
      name: 'Leviathan Tail Sanctuary',
      x: Number(monoX.toFixed(1)),
      y: Number(monoY.toFixed(1)),
      z: Number(monoZ.toFixed(1)),
      yaw: 0,
    },
  ];

  return spec;
}
