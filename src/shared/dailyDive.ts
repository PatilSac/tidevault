export const SURFACE_Y = 0;
export const WORLD_HALF_X = 192;
export const WORLD_HALF_Z = 240;

export const TRENCH_HOURS = 24;
export const TRENCH_DURATION_MS = TRENCH_HOURS * 60 * 60 * 1000;
export const GROUP_MAX_PLAYERS = 3; // 3-player background cohorts looping hides & ragebaits!
export const RELICS_PER_DIVE = 2; // 2 very well-hidden relics per dive!
export const SONAR_COOLDOWN_SEC = 60;
export const SONAR_REVEAL_SEC = 22;
export const HYDROPHONE_RANGE_M = 48;
export const COLLECT_REACH_M = 18;
export const HIDE_REACH_M = 15;
export const CREATURE_CARRIER_COUNT = 14; // 0..5 Manta Rays, 6..13 Dolphins
export const MAX_CAMO_PROPS_PER_RELIC = 6;

export type CarrierCreatureKind = 'manta' | 'dolphin';
export type CamoPropKind = 'stone' | 'coral' | 'kelp';

export type CamoPropPlacement = {
  kind: CamoPropKind;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  yaw: number;
  scale: number;
};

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
  wooden_boat: {
    id: 'wooden_boat',
    seatIndex: 1,
    name: 'Small Wooden Boat',
    shortName: 'Wooden Boat',
    emoji: '⛵',
    lore: 'Miniature planked hull resting silently beneath the waves.',
  },
  statue: {
    id: 'statue',
    seatIndex: 2,
    name: 'Sea-Stone Statue',
    shortName: 'Statue',
    emoji: '🗿',
    lore: 'Weathered reef bust carved by forgotten divers.',
  },
  seashell: {
    id: 'seashell',
    seatIndex: 3,
    name: 'Ribbed Conch Seashell',
    shortName: 'Seashell',
    emoji: '🐚',
    lore: 'Spiraled benthic shell blending cleanly against sand and stone.',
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
  carrierIndex?: number; // 0..5 Manta Ray, 6..13 Dolphin (relic rides moving creature!)
  carrierKind?: CarrierCreatureKind;
  carrierLocalOffset?: [number, number, number];
  camoProps?: CamoPropPlacement[]; // player-moved stones, coral & kelp placed around this relic!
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
  const startDate = new Date(clampedNow);
  const dateKey = getUtcDateKey(startDate);
  const startMs = Date.parse(`${dateKey}T00:00:00Z`) || Math.floor(clampedNow / TRENCH_DURATION_MS) * TRENCH_DURATION_MS;
  const endMs = startMs + TRENCH_DURATION_MS;
  const diveDay = getDailyDiveNumber(dateKey);
  return {
    trenchId: `${dateKey}-T0`,
    dateKey,
    slotIndex: 0,
    trenchNumber: diveDay,
    startMs,
    endMs,
  };
}

export function parseTrenchId(trenchId: string): TrenchSlotInfo | null {
  const match = /^(\d{4}-\d{2}-\d{2})-T([0-5])$/.exec(trenchId.trim());
  if (!match) return null;
  const dateKey = match[1]!;
  const baseMs = Date.parse(`${dateKey}T00:00:00Z`);
  if (Number.isNaN(baseMs)) return null;
  return getTrenchSlotInfo(baseMs);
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
  pos: { x: number; y: number; z: number; carrierIndex?: number },
  dive: DailyDiveSpec,
  existingPlacements: ReadonlyArray<
    Pick<ArtifactPlacement, 'x' | 'y' | 'z' | 'seatIndex' | 'carrierIndex'>
  > = [],
  mySeatIndex = -1
): { valid: boolean; reason?: string } {
  const { x, y, z, carrierIndex } = pos;
  if (![x, y, z].every((n) => typeof n === 'number' && Number.isFinite(n))) {
    return { valid: false, reason: 'Invalid coordinates' };
  }
  if (typeof carrierIndex === 'number') {
    if (
      !Number.isInteger(carrierIndex) ||
      carrierIndex < 0 ||
      carrierIndex >= CREATURE_CARRIER_COUNT
    ) {
      return { valid: false, reason: 'Invalid sea creature carrier' };
    }
    for (const other of existingPlacements) {
      if (other.seatIndex === mySeatIndex) continue;
      if (other.carrierIndex === carrierIndex) {
        return { valid: false, reason: 'Another relic is already riding this sea creature!' };
      }
    }
    return { valid: true };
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
    if (typeof other.carrierIndex === 'number') continue;
    const dOther = Math.hypot(x - other.x, y - other.y, z - other.z);
    if (dOther < 4.5) {
      return { valid: false, reason: 'Too close to another hidden object' };
    }
  }
  return { valid: true };
}

export function computeHideCraftScore(
  placement: Pick<
    ArtifactPlacement,
    'x' | 'y' | 'z' | 'ny' | 'surfaceType' | 'carrierIndex' | 'camoProps'
  >,
  dive: DailyDiveSpec
): number {
  const { x, y, z, ny, surfaceType, carrierIndex, camoProps } = placement;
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

  // Moving sea-creature carriers & hand-placed camouflage cover earn high-craft stealth bonuses!
  const carrierBonus = typeof carrierIndex === 'number' ? 320 : 0;
  const camoBonus = Math.min(4, camoProps?.length ?? 0) * 75;

  // Sheltered slopes, cliff ledges & crevices beat open flat sand
  const slopeBonus = Math.round((1 - Math.max(0, Math.min(1, Math.abs(ny)))) * 220);
  const depthBonus = Math.min(240, Math.round(Math.max(0, -y - 12) * 7));

  return Math.max(
    300,
    Math.min(
      1500,
      260 + distScore + offHighwayBonus + coverBonus + carrierBonus + camoBonus + slopeBonus + depthBonus
    )
  );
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

  // 10 genuinely sneaky, tucked-away architectural & cliff-niche hiding spots
  // (inside wrecks, under hulls & plane wings, high vertical wall ledges, grotto recesses & + wing crevices — never out on open flat sand!)
  const archetypes: Array<{
    buildPos: () => {
      x: number;
      yOffset: number;
      z: number;
      surfaceType: CamoSurfaceType;
      customNormal?: [number, number, number];
      slopeNy: number;
    };
  }> = [
    {
      // 1. Inside the Breached Sunken Submarine's flooded mid-engine bay (not visible from outside!)
      buildPos: () => {
        const subZ = 70 + (rng() - 0.5) * 3.0;
        const subX = getChannelCenterX(70, dive) + 6.5 + (rng() - 0.5) * 2.2;
        return {
          x: subX,
          yOffset: 0.65 + rng() * 0.9,
          z: subZ,
          surfaceType: 'wood',
          customNormal: [0, 0.95, 0.3],
          slopeNy: 0.5,
        };
      },
    },
    {
      // 2. Tucked deep underneath the Sunken Brigantine Shipwreck's tilted hull shadow / ribs
      buildPos: () => {
        const lm = dive.landmarks[0]!;
        const cos = Math.cos(lm.yaw);
        const sin = Math.sin(lm.yaw);
        const localAlong = (rng() - 0.5) * 7.0;
        const localSide = (rng() < 0.5 ? -1 : 1) * (1.8 + rng() * 1.4);
        return {
          x: lm.x + localAlong * cos - localSide * sin,
          yOffset: 0.35 + rng() * 1.4,
          z: lm.z + localAlong * sin + localSide * cos,
          surfaceType: 'wood',
          customNormal: [-localSide * 0.35, 0.72, 0.25],
          slopeNy: 0.45,
        };
      },
    },
    {
      // 3. Inside / underneath the Crashed Vintage Twin-Prop Plane wing & cabin breach (Far North)
      buildPos: () => {
        const ps = getPlaneReefSpot(dive);
        const underWing = rng() < 0.6;
        const lx = underWing ? 0.5 + (rng() - 0.5) * 2.8 : -1.5 + (rng() - 0.5) * 3.0;
        const lz = underWing ? (rng() < 0.5 ? -1 : 1) * (4.2 + rng() * 4.5) : (rng() - 0.5) * 1.8;
        const cos = Math.cos(ps.yaw);
        const sin = Math.sin(ps.yaw);
        return {
          x: ps.x + lx * cos - lz * sin,
          yOffset: underWing ? 0.55 + rng() * 0.9 : 1.4 + rng() * 1.1,
          z: ps.z + lx * sin + lz * cos,
          surfaceType: 'coral',
          customNormal: [0, 0.86, 0.48],
          slopeNy: 0.48,
        };
      },
    },
    {
      // 4. High Steep Canyon Cliff Wall Pocket (perched 5m-10m UP vertical rock wall behind moss!)
      buildPos: () => {
        const z = -105 + rng() * 195;
        const side = rng() < 0.5 ? -1 : 1;
        const cx = getChannelCenterX(z, dive);
        const hw = getChannelHalfWidth(z, dive);
        const x = cx + side * (hw + 9 + rng() * 11);
        return {
          x,
          yOffset: 2.8 + rng() * 5.2,
          z,
          surfaceType: 'rock',
          customNormal: [-side * 0.88, 0.42, (rng() - 0.5) * 0.3],
          slopeNy: 0.35,
        };
      },
    },
    {
      // 5. Deep inside the East or West Mid-Canyon + Wing behind side-canyon coral wall
      buildPos: () => {
        const z = -4 + (rng() - 0.5) * 38;
        const cx = getChannelCenterX(z, dive);
        const side = rng() < 0.5 ? -1 : 1;
        const x = cx + side * (52 + rng() * 28);
        return {
          x,
          yOffset: 1.4 + rng() * 3.8,
          z,
          surfaceType: 'coral',
          customNormal: [-side * 0.72, 0.65, (rng() - 0.5) * 0.3],
          slopeNy: 0.42,
        };
      },
    },
    {
      // 6. Tucked deep inside Magenta Crystal Grotto back wall recess
      buildPos: () => {
        const lm = dive.landmarks[2]!;
        const x = lm.x + dive.grottoSide * (2.5 + rng() * 4.5);
        const z = lm.z + (rng() - 0.5) * 6.5;
        return {
          x,
          yOffset: 1.8 + rng() * 3.4,
          z,
          surfaceType: 'coral',
          customNormal: [-dive.grottoSide * 0.82, 0.52, (rng() - 0.5) * 0.25],
          slopeNy: 0.4,
        };
      },
    },
    {
      // 7. Wedged tightly against Sunken Archway Colonnade pillar / overhead lintel shadow
      buildPos: () => {
        const lm = dive.landmarks[1]!;
        const side = rng() < 0.5 ? -1 : 1;
        const x = lm.x + side * (2.4 + rng() * 3.8);
        const z = lm.z + (rng() - 0.5) * 5.0;
        return {
          x,
          yOffset: 1.6 + rng() * 3.5,
          z,
          surfaceType: 'rock',
          customNormal: [-side * 0.78, 0.58, (rng() - 0.5) * 0.25],
          slopeNy: 0.44,
        };
      },
    },
    {
      // 8. Hidden behind Leviathan Monolith sanctuary fins (deep North rock shadow)
      buildPos: () => {
        const lm = dive.landmarks[3]!;
        const ang = Math.PI + (rng() - 0.5) * 1.4; // back side facing away from South approach!
        const rad = 3.2 + rng() * 5.2;
        return {
          x: lm.x + Math.cos(ang) * rad,
          yOffset: 1.4 + rng() * 3.2,
          z: lm.z + Math.sin(ang) * rad,
          surfaceType: 'rock',
          customNormal: [Math.cos(ang) * 0.75, 0.55, Math.sin(ang) * 0.75],
          slopeNy: 0.44,
        };
      },
    },
    {
      // 9. Nested inside tall Kelp Cove cliff crevice (draped in dense flowing kelp)
      buildPos: () => {
        const z = dive.kelpCoveZ + (rng() - 0.5) * 24;
        const cx = getChannelCenterX(z, dive);
        const hw = getChannelHalfWidth(z, dive);
        const x = cx + dive.kelpCoveSide * (hw + 4 + rng() * 10);
        return {
          x,
          yOffset: 1.6 + rng() * 4.0,
          z,
          surfaceType: 'coral',
          customNormal: [-dive.kelpCoveSide * 0.8, 0.56, (rng() - 0.5) * 0.2],
          slopeNy: 0.42,
        };
      },
    },
    {
      // 10. Tucked behind South Reef Submarine stern / cliff spur pocket
      buildPos: () => {
        const z = 94 + rng() * 42;
        const cx = getChannelCenterX(z, dive);
        const hw = getChannelHalfWidth(z, dive);
        const side = rng() < 0.5 ? -1 : 1;
        const x = cx + side * (hw + 6 + rng() * 9);
        return {
          x,
          yOffset: 2.2 + rng() * 4.4,
          z,
          surfaceType: 'rock',
          customNormal: [-side * 0.84, 0.48, (rng() - 0.5) * 0.25],
          slopeNy: 0.38,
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

  for (let seat = 0; seat < RELICS_PER_DIVE; seat++) {
    const entry = getArtifactForSeat(seat);
    let chosen: ArtifactPlacement | null = null;

    for (let attempt = 0; attempt < 28; attempt++) {
      const arch = archetypes[(seat * 3 + attempt) % archetypes.length]!;
      const raw = arch.buildPos();
      const clampedX = Math.max(-WORLD_HALF_X + 18, Math.min(WORLD_HALF_X - 18, raw.x));
      const clampedZ = Math.max(-WORLD_HALF_Z + 18, Math.min(WORLD_HALF_Z - 18, raw.z));
      const floor = getApproxTerrainSurfaceY(clampedX, clampedZ, dive);
      const y = Math.min(SURFACE_Y - 2.6, floor + raw.yOffset);

      let nxRaw: number;
      let nyRaw: number;
      let nzRaw: number;
      if (raw.customNormal) {
        [nxRaw, nyRaw, nzRaw] = raw.customNormal;
      } else {
        const eps = 0.8;
        const gx = getApproxTerrainSurfaceY(clampedX + eps, clampedZ, dive) - getApproxTerrainSurfaceY(clampedX - eps, clampedZ, dive);
        const gz = getApproxTerrainSurfaceY(clampedX, clampedZ + eps, dive) - getApproxTerrainSurfaceY(clampedX, clampedZ - eps, dive);
        nxRaw = -gx / (2 * eps);
        nyRaw = Math.max(0.35, raw.slopeNy);
        nzRaw = -gz / (2 * eps);
      }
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

      // Spread the 2 deeply hidden relics far apart across the canyon (>= 65m) so both feel rewarding!
      const farEnough =
        attempt > 16 ||
        placements.every((prev) => Math.hypot(candidate.x - prev.x, candidate.z - prev.z) >= 65);
      const check = validateArtifactPlacement(candidate, dive, placements, seat);
      if (check.valid && farEnough) {
        candidate.craftScore = computeHideCraftScore(candidate, dive);
        candidate.zoneHint = classifyZoneHint(candidate.x, candidate.z, dive);
        chosen = candidate;
        break;
      }
    }

    if (!chosen) {
      const fallbackZ = 75 - seat * 65;
      const side = seat % 2 === 0 ? -1 : 1;
      const hw = getChannelHalfWidth(fallbackZ, dive);
      const fallbackX = getChannelCenterX(fallbackZ, dive) + side * (hw + 6);
      const floor = getApproxTerrainSurfaceY(fallbackX, fallbackZ, dive);
      chosen = {
        seatIndex: seat,
        kind: entry.id,
        x: Number(fallbackX.toFixed(1)),
        y: Number(Math.min(SURFACE_Y - 2.6, floor + 2.2).toFixed(1)),
        z: fallbackZ,
        nx: Number((-side * 0.8).toFixed(3)),
        ny: 0.6,
        nz: 0,
        yaw: Number((rng() * Math.PI * 2).toFixed(2)),
        surfaceType: seat % 2 === 0 ? 'rock' : 'coral',
        craftScore: 860,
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
