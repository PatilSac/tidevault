import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ARTIFACT_SLOTS,
  HYDROPHONE_RANGE_M,
  OCEAN_ZONES,
  SONAR_REVEAL_SEC,
  SURFACE_Y,
  TRENCH_DURATION_MS,
  TRENCH_MODIFIERS,
  buildDailyDive,
  computeHideCraftScore,
  generateBotPlacementsForGroup,
  generateGroupName,
  getApproxTerrainSurfaceY,
  getChannelCenterX,
  getChannelHalfWidth,
  getDailyFeaturedZone,
  getSandMask,
  getSeabedHeight,
  getTrenchSlotInfo,
  parseTrenchId,
  validateArtifactPlacement,
} from '../shared/dailyDive.ts';
import {
  buildGroupShareText,
  buildMidDiveShareText,
  calculateGroupScore,
  computeSingleSeekDefenseAward,
} from '../shared/scoring.ts';
import { evaluateExceptionalHonors } from '../shared/honors.ts';

void test('4-hour trench windows partition days cleanly and build deterministic canyon maps', () => {
  const slotA = getTrenchSlotInfo(Date.UTC(2026, 10, 18, 9, 15));
  const slotB = getTrenchSlotInfo(Date.UTC(2026, 10, 18, 11, 59));
  const slotNext = getTrenchSlotInfo(Date.UTC(2026, 10, 18, 12, 0));

  assert.equal(slotA.trenchId, slotB.trenchId);
  assert.notEqual(slotA.trenchId, slotNext.trenchId);
  assert.equal(slotNext.startMs - slotA.startMs, TRENCH_DURATION_MS);

  const parsed = parseTrenchId(slotA.trenchId);
  assert.ok(parsed);
  assert.equal(parsed.trenchId, slotA.trenchId);

  const diveA = buildDailyDive(slotA.trenchId);
  const diveB = buildDailyDive(slotA.trenchId);
  const diveNext = buildDailyDive(slotNext.trenchId);

  assert.deepEqual(diveA, diveB);
  assert.notEqual(diveA.seed, diveNext.seed);
  assert.equal(diveA.landmarks.length, 4);

  const testZ = 20;
  const cx = getChannelCenterX(testZ, diveA);
  const hw = getChannelHalfWidth(testZ, diveA);
  const centerFloor = getSeabedHeight(cx, testZ, diveA);
  const leftMountain = getSeabedHeight(cx - hw - 52, testZ, diveA);
  const rightMountain = getSeabedHeight(cx + hw + 52, testZ, diveA);

  assert.ok(getSandMask(cx, testZ, diveA) > 0.8, 'Channel center should be sandy floor');
  assert.ok(leftMountain > centerFloor + 10, 'Left canyon wall should rise into mountain ridge');
  assert.ok(rightMountain > centerFloor + 10, 'Right canyon wall should rise into mountain ridge');
});

void test('OCEAN_ZONES rotates across 4-hour trenches and bot backfill places all 4 relic kinds validly', () => {
  assert.equal(OCEAN_ZONES.length, 6);
  assert.notEqual(getDailyFeaturedZone(1), getDailyFeaturedZone(2));

  const dive = buildDailyDive('2026-11-18-T2', 2);
  const placements = generateBotPlacementsForGroup(dive, 42);
  assert.equal(placements.length, 4);
  assert.deepEqual(
    placements.map((p) => p.kind),
    [...ARTIFACT_SLOTS]
  );

  assert.equal(SONAR_REVEAL_SEC, 22);
  assert.equal(HYDROPHONE_RANGE_M, 48);

  for (const p of placements) {
    const check = validateArtifactPlacement(p, dive, placements, p.seatIndex);
    assert.ok(check.valid, `Placement for ${p.kind} must be valid: ${check.reason ?? ''}`);
    assert.ok(p.y >= getApproxTerrainSurfaceY(p.x, p.z, dive) - 0.5, 'Placement stays above spur terrain');
    assert.ok(p.y < SURFACE_Y - 1.2, 'Placement remains submerged');
    assert.ok(p.craftScore >= 300 && p.craftScore <= 1500, 'Craft score bounded 300..1500');
  }

  const nearSpawnCheck = validateArtifactPlacement(dive.spawn, dive);
  assert.equal(nearSpawnCheck.valid, false);
});

void test('auto group naming handles thousands of groups cleanly without collision bursts', () => {
  const names = new Set<string>();
  for (let seq = 1; seq <= 2500; seq++) {
    names.add(generateGroupName(seq, 123456));
  }
  assert.equal(names.size, 2500);
});

void test('hide craft, seeker defense, combined scoring, honors, and share card work cleanly', () => {
  const dive = buildDailyDive('2026-11-18-T1', 1);
  const craft = computeHideCraftScore(
    { x: dive.landmarks[0]!.x + 4, y: -28, z: dive.landmarks[0]!.z + 2, ny: 0.65, surfaceType: 'wood' },
    dive
  );
  assert.ok(craft >= 600);

  const defense = computeSingleSeekDefenseAward(140, 2);
  assert.ok(defense >= 600);

  const score = calculateGroupScore({
    mySeatIndex: 1,
    foundCount: 3,
    seekTimeSec: 78.4,
    sonarPingsUsed: 2,
    hideCraftScore: craft,
    hideDefenseScore: defense,
    completedAll: true,
  });

  assert.equal(score.rank, 'S');
  assert.ok(score.totalScore >= 5400);
  assert.ok(score.styleBadges.includes('🔍 3/3 SEEKER'));

  const share = buildGroupShareText({
    dive,
    groupName: 'Cobalt Nautilus #4',
    mySeatIndex: 1,
    teammates: ['alice', 'bob'],
    seekTimeSec: 78.4,
    sonarPingsUsed: 2,
    breakdown: score,
    placementHint: { surfaceType: 'wood', depthMeters: 28, zoneHint: 'Sunken Galleon Hull' },
  });
  assert.match(share, /Cobalt Nautilus #4/);
  assert.match(share, /u\/alice/);
  assert.match(share, /Sunken Galleon Hull/);
  assert.match(share, /28m/);

  const midShare = buildMidDiveShareText({
    dive,
    groupName: 'Cobalt Nautilus #4',
    mySeatIndex: 1,
    teammates: ['alice'],
    placementHint: { surfaceType: 'coral', depthMeters: 19, zoneHint: 'Outer Kelp Forest' },
  });
  assert.match(midShare, /Outer Kelp Forest/);
  assert.match(midShare, /coral/i);

  const honors = evaluateExceptionalHonors({
    prevEarned: [],
    breakdown: score,
    isNewTrenchCrown: true,
  });
  assert.deepEqual(honors.newlyEarned, ['daily-crown', 'relic-master', 's-rank-diver']);

  const spoilerShare = buildGroupShareText({
    dive,
    groupName: 'Cobalt Nautilus #4',
    mySeatIndex: 1,
    teammates: ['alice'],
    seekTimeSec: 52,
    sonarPingsUsed: 1,
    breakdown: score,
    placementHint: { surfaceType: 'coral', depthMeters: 22, zoneHint: 'Kelp Cove' },
    mood: 'spoiler_ladder',
    customQuip: 'good luck beating 52s!',
  });
  assert.match(spoilerShare, />!~22m down!</);
  assert.match(spoilerShare, />!near Kelp Cove!</);
  assert.match(spoilerShare, /good luck beating 52s!/);
});

void test('rotating trench modifiers, bounty bonuses, and streak/passport honors evaluate cleanly', () => {
  const seenModIds = new Set<string>();
  for (let slot = 0; slot < TRENCH_MODIFIERS.length; slot++) {
    const d = buildDailyDive(`2026-11-19-T${slot}`);
    seenModIds.add(d.modifier.id);
    assert.ok(d.modifier.sonarCooldownSec >= 60);
    assert.ok(d.modifier.boostSpeedMs >= 24.5);
  }
  assert.equal(seenModIds.size, TRENCH_MODIFIERS.length);

  const bonusScore = calculateGroupScore({
    mySeatIndex: 0,
    foundCount: 3,
    seekTimeSec: 60,
    sonarPingsUsed: 1,
    hideCraftScore: 920,
    hideDefenseScore: 200,
    completedAll: true,
    modifierBonus: 350,
    bountyBonus: 400,
  });
  assert.ok(bonusScore.styleBadges.includes('💀 BOUNTY BREAKER'));
  assert.equal(bonusScore.rank, 'S');

  const h = evaluateExceptionalHonors({
    prevEarned: ['relic-master'],
    breakdown: bonusScore,
    isNewTrenchCrown: false,
    currentStreakDays: 7,
    biomesVisitedCount: 3,
    crackedBounty: true,
  });
  assert.ok(h.newlyEarned.includes('streak-3'));
  assert.ok(h.newlyEarned.includes('streak-7'));
  assert.ok(h.newlyEarned.includes('passport-3'));
  assert.ok(h.newlyEarned.includes('bounty-hunter'));
});
