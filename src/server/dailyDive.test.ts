import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ARTIFACT_SLOTS,
  GROUP_MAX_PLAYERS,
  HYDROPHONE_RANGE_M,
  OCEAN_ZONES,
  RELICS_PER_DIVE,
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
import {
  decideSmartMatchmakingNudge,
  evaluateHuntInviteState,
  findPendingCounterHuntSeats,
  formatUnbeatenDuration,
  getSeatHideVersion,
  isUnrepliedNudgeExpired,
  selectClosestRankedRivals,
} from '../shared/huntMatching.ts';
import {
  CLASSIC_REDDIT_RAGEBAITS,
  MAX_DAILY_BANTER_PINGS,
  PLAYFUL_BANTER_PRESETS,
  buildDailyLeaderboardCommentText,
  sanitizeAndScreenUserText,
} from '../shared/textSafety.ts';

void test('24-hour daily reef windows partition days cleanly and build deterministic canyon maps', () => {
  const slotA = getTrenchSlotInfo(Date.UTC(2026, 10, 18, 9, 15));
  const slotB = getTrenchSlotInfo(Date.UTC(2026, 10, 18, 23, 59));
  const slotNext = getTrenchSlotInfo(Date.UTC(2026, 10, 19, 0, 0));

  assert.equal(slotA.trenchId, slotB.trenchId);
  assert.notEqual(slotA.trenchId, slotNext.trenchId);
  assert.equal(slotNext.startMs - slotA.startMs, TRENCH_DURATION_MS);
  assert.equal(TRENCH_DURATION_MS, 24 * 60 * 60 * 1000);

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

void test('OCEAN_ZONES rotates across days, loops 3 players, and places 2 deeply hidden relics validly', () => {
  assert.equal(OCEAN_ZONES.length, 6);
  assert.equal(GROUP_MAX_PLAYERS, 3);
  assert.equal(RELICS_PER_DIVE, 2);
  assert.notEqual(getDailyFeaturedZone(1), getDailyFeaturedZone(2));

  const dive = buildDailyDive('2026-11-18-T0', 2);
  const placements = generateBotPlacementsForGroup(dive, 42);
  assert.equal(placements.length, RELICS_PER_DIVE);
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

void test('rotating daily modifiers, bounty bonuses, and streak/passport honors evaluate cleanly', () => {
  const seenModIds = new Set<string>();
  for (let dayOffset = 0; dayOffset < TRENCH_MODIFIERS.length; dayOffset++) {
    const d = buildDailyDive(`2026-11-${19 + dayOffset}-T0`);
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

void test('closest-4 ranked rival matching and rank-drift / rollover / overflow invite policies work cleanly', () => {
  const ladder = [
    { username: 'alpha', score: 6900, medal: 'S' as const },
    { username: 'bravo', score: 6500, medal: 'S' as const },
    { username: 'charlie', score: 6100, medal: 'S' as const },
    { username: 'delta', score: 5800, medal: 'A' as const },
    { username: 'echo', score: 5400, medal: 'A' as const },
    { username: 'foxtrot', score: 4900, medal: 'B' as const },
  ];

  // Middle diver (#4 delta) matches closest 3 peers: #2 bravo (tie-break higher), #3 charlie, #5 echo
  const mid = selectClosestRankedRivals(ladder, 'delta', 3);
  assert.equal(mid.myRank, 4);
  assert.deepEqual(
    mid.rivals.map((r) => r.username),
    ['bravo', 'charlie', 'echo']
  );
  assert.equal(mid.rivals[1]!.rankDelta, 1); // #3 charlie is 1 rank above #4 delta
  assert.equal(mid.rivals[2]!.rankDelta, -1); // #5 echo is 1 rank below #4 delta

  // #1 alpha matches #2, #3, #4
  const top = selectClosestRankedRivals(ladder, 'alpha', 3);
  assert.equal(top.myRank, 1);
  assert.deepEqual(
    top.rivals.map((r) => r.username),
    ['bravo', 'charlie', 'delta']
  );

  // Unranked newcomer matches entry-tier bottom 3 divers
  const newcomer = selectClosestRankedRivals(ladder, 'newbie', 3);
  assert.equal(newcomer.myRank, null);
  assert.deepEqual(
    newcomer.rivals.map((r) => r.username),
    ['delta', 'echo', 'foxtrot']
  );

  // Invite still valid & transparently badged if invitee climbed out of the original closest-4 bracket
  const shifted = evaluateHuntInviteState({
    inviteTrenchId: '2026-11-19-T2',
    currentTrenchId: '2026-11-19-T2',
    seatsOpen: 2,
    alreadySeated: false,
    alreadyCompleted: false,
    inviterRankAtInvite: 4,
    currentInviterRank: 4,
    inviteeRankAtInvite: 5,
    currentInviteeRank: 1,
    stillInClosestBracket: false,
  });
  assert.equal(shifted.status, 'open');
  assert.equal(shifted.canAccept, true);
  assert.equal(shifted.rankShifted, true);
  assert.match(shifted.rankShiftLabel ?? '', /#5 → #1/);

  // Past-window invite expires cleanly across 4-hour trench rollover
  const expired = evaluateHuntInviteState({
    inviteTrenchId: '2026-11-19-T1',
    currentTrenchId: '2026-11-19-T2',
    seatsOpen: 2,
    alreadySeated: false,
    alreadyCompleted: false,
    inviterRankAtInvite: 2,
    currentInviterRank: 2,
    inviteeRankAtInvite: 3,
    currentInviteeRank: 3,
    stillInClosestBracket: true,
  });
  assert.equal(expired.status, 'expired');
  assert.equal(expired.canAccept, false);

  // Already-completed group cannot be re-joined
  const done = evaluateHuntInviteState({
    inviteTrenchId: '2026-11-19-T2',
    currentTrenchId: '2026-11-19-T2',
    seatsOpen: 1,
    alreadySeated: false,
    alreadyCompleted: true,
    inviterRankAtInvite: 2,
    currentInviterRank: 2,
    inviteeRankAtInvite: 3,
    currentInviteeRank: 3,
    stillInClosestBracket: true,
  });
  assert.equal(done.status, 'completed');
  assert.equal(done.canAccept, false);

  // Full 4/4 squad triggers overflow rematch instead of failing dead-end
  const full = evaluateHuntInviteState({
    inviteTrenchId: '2026-11-19-T2',
    currentTrenchId: '2026-11-19-T2',
    seatsOpen: 0,
    alreadySeated: false,
    alreadyCompleted: false,
    inviterRankAtInvite: 2,
    currentInviterRank: 2,
    inviteeRankAtInvite: 3,
    currentInviteeRank: 3,
    stillInClosestBracket: true,
  });
  assert.equal(full.status, 'full');
  assert.equal(full.canAccept, true);
  assert.equal(full.overflowToNewHunt, true);
});

void test('living squad Counter-Hunt detection unlocks newly hidden squadmates and blocks double-farming', () => {
  const seat0 = {
    seatIndex: 0,
    humanUserKey: 'p1',
    humanUsername: 'alice',
    placementIsHuman: true,
    hideSubmittedAtMs: 1000,
    poolSourceUsername: null,
  };
  const seat1Pool = {
    seatIndex: 1,
    humanUserKey: null,
    humanUsername: null,
    placementIsHuman: false,
    hideSubmittedAtMs: null,
    poolSourceUsername: 'marco',
  };
  const seat2Bot = {
    seatIndex: 2,
    humanUserKey: null,
    humanUsername: null,
    placementIsHuman: false,
    hideSubmittedAtMs: null,
    poolSourceUsername: null,
  };
  const seat3Bot = {
    seatIndex: 3,
    humanUserKey: null,
    humanUsername: null,
    placementIsHuman: false,
    hideSubmittedAtMs: null,
    poolSourceUsername: null,
  };

  assert.equal(getSeatHideVersion(seat0), 'human:p1:1000');
  assert.equal(getSeatHideVersion(seat1Pool), 'pool:marco');
  assert.equal(getSeatHideVersion(seat2Bot), 'bot');

  const p1Hunted: Record<string, string> = {
    '1': getSeatHideVersion(seat1Pool),
    '2': getSeatHideVersion(seat2Bot),
    '3': getSeatHideVersion(seat3Bot),
  };

  // Before any real squadmates join, no Counter-Hunt pending
  assert.deepEqual(
    findPendingCounterHuntSeats({
      mySeatIndex: 0,
      myCompletedAtMs: 5000,
      myHuntedHideVersionBySeat: p1Hunted,
      seats: [seat0, seat1Pool, seat2Bot, seat3Bot],
    }),
    []
  );

  // Player 2 (bob) joins Seat 1 and hides a real relic -> Seat 1 unlocks for P1 Counter-Hunt!
  const seat1Bob = {
    seatIndex: 1,
    humanUserKey: 'p2',
    humanUsername: 'bob',
    placementIsHuman: true,
    hideSubmittedAtMs: 9000,
    poolSourceUsername: null,
  };
  assert.deepEqual(
    findPendingCounterHuntSeats({
      mySeatIndex: 0,
      myCompletedAtMs: 5000,
      myHuntedHideVersionBySeat: p1Hunted,
      seats: [seat0, seat1Bob, seat2Bot, seat3Bot],
    }),
    [1]
  );

  // If P1 hasn't completed initial run yet, Counter-Hunt waits until completion
  assert.deepEqual(
    findPendingCounterHuntSeats({
      mySeatIndex: 0,
      myCompletedAtMs: null,
      myHuntedHideVersionBySeat: p1Hunted,
      seats: [seat0, seat1Bob, seat2Bot, seat3Bot],
    }),
    []
  );

  // After P1 Counter-Hunts bob's hide, Seat 1 is recorded and cannot be double-farmed
  p1Hunted['1'] = getSeatHideVersion(seat1Bob);
  assert.deepEqual(
    findPendingCounterHuntSeats({
      mySeatIndex: 0,
      myCompletedAtMs: 5000,
      myHuntedHideVersionBySeat: p1Hunted,
      seats: [seat0, seat1Bob, seat2Bot, seat3Bot],
    }),
    []
  );

  // Later Player 3 (cara) and Player 4 (dan) hide in Seats 2 & 3 -> both unlock for P1!
  const seat2Cara = {
    seatIndex: 2,
    humanUserKey: 'p3',
    humanUsername: 'cara',
    placementIsHuman: true,
    hideSubmittedAtMs: 12000,
    poolSourceUsername: null,
  };
  const seat3Dan = {
    seatIndex: 3,
    humanUserKey: 'p4',
    humanUsername: 'dan',
    placementIsHuman: true,
    hideSubmittedAtMs: 15000,
    poolSourceUsername: null,
  };
  assert.deepEqual(
    findPendingCounterHuntSeats({
      mySeatIndex: 0,
      myCompletedAtMs: 5000,
      myHuntedHideVersionBySeat: p1Hunted,
      seats: [seat0, seat1Bob, seat2Cara, seat3Dan],
    }),
    [2, 3]
  );
});

void test('upgraded sneaky default hiding spots avoid open flat sand and Seek-2 scoring computes cleanly', () => {
  const dive = buildDailyDive('2026-11-20-T0', 3);
  for (let seedOffset = 0; seedOffset < 8; seedOffset++) {
    const spots = generateBotPlacementsForGroup(dive, dive.seed ^ ((seedOffset + 1) * 7919));
    assert.equal(spots.length, RELICS_PER_DIVE);
    let nonSandCount = 0;
    for (const p of spots) {
      const check = validateArtifactPlacement(p, dive, spots, p.seatIndex);
      assert.ok(check.valid, `Sneaky default spot invalid (${p.zoneHint}): ${check.reason ?? ''}`);
      assert.ok(p.craftScore >= 500, `Sneaky default spot craftScore too low (${p.craftScore}) at ${p.zoneHint}`);
      if (p.surfaceType !== 'sand') nonSandCount += 1;
    }
    assert.equal(nonSandCount, RELICS_PER_DIVE, 'Both default sneaky hides should use tucked-away rock/wood/coral cover');
  }

  const seekTwoScore = calculateGroupScore({
    mySeatIndex: 1,
    foundCount: RELICS_PER_DIVE,
    targetCount: RELICS_PER_DIVE,
    seekTimeSec: 52.5,
    sonarPingsUsed: 1,
    hideCraftScore: 1120,
    hideDefenseScore: 240,
    completedAll: true,
    modifierBonus: dive.modifier.completionBonusPts,
  });
  assert.equal(seekTwoScore.targetCount, RELICS_PER_DIVE);
  assert.equal(seekTwoScore.foundCount, RELICS_PER_DIVE);
  assert.equal(seekTwoScore.artifactPoints, 2200);
  assert.equal(seekTwoScore.rank, 'S');
  assert.ok(seekTwoScore.styleBadges.includes('🔍 2/2 SEEKER'));

  const share = buildGroupShareText({
    dive,
    groupName: 'Living Reef',
    mySeatIndex: 1,
    teammates: ['zara'],
    seekTimeSec: 52.5,
    sonarPingsUsed: 1,
    breakdown: seekTwoScore,
    placementHint: { surfaceType: 'wood', depthMeters: 24, zoneHint: 'Crashed Plane Reef' },
  });
  assert.match(share, /both relics|52\.5s/);
  assert.match(share, /u\/zara/);
});

void test('playful text safety filter allows witty reef banter while blocking slurs, racism, threats & obfuscation', () => {
  for (const preset of PLAYFUL_BANTER_PRESETS) {
    const res = sanitizeAndScreenUserText(preset.text);
    assert.equal(res.ok, true, `Preset should pass safety filter: ${preset.text}`);
  }

  const benignBanter = [
    'Bet you swim right past my boat by the sunken plane!',
    'Moved your shell somewhere way spicier — good luck 😈',
    'Cracked your statue in 28s with zero sonar pings!',
    'Night reef is spooky, grab the torch first!',
    'Greetings from Nigeria, try beating my craft score!',
    'Look bigger than the lagoon kelp bed!',
  ];
  for (const line of benignBanter) {
    const res = sanitizeAndScreenUserText(line);
    assert.equal(res.ok, true, `Benign banter should not false-positive: ${line}`);
  }

  const toxicInputs = [
    'you stupid nigger',
    'n.i.g.g.e.r',
    'n1gg3r go away',
    'shut up faggot',
    'kys loser',
    'kill yourself right now',
    'you are a retard',
    'i will dox you tonight',
    'go back chink',
    'f 4 g g 0 t',
  ];
  for (const bad of toxicInputs) {
    const res = sanitizeAndScreenUserText(bad);
    assert.equal(res.ok, false, `Toxic input MUST be blocked: ${bad}`);
    assert.ok((res.reason ?? '').toLowerCase().includes('playful'));
  }
});

void test('moving sea-creature carrier hides and camouflage cover props validate & score cleanly', () => {
  const dive = buildDailyDive('2026-11-21-T1', 1);

  // Valid Manta Ray carrier hide (index 2) succeeds even in mid-water and rejects duplicate carrier index
  const okCarrier = validateArtifactPlacement({ x: 0, y: -14, z: 30, carrierIndex: 2 }, dive, [], 0);
  assert.equal(okCarrier.valid, true);

  const dupCarrier = validateArtifactPlacement(
    { x: 0, y: -14, z: 30, carrierIndex: 2 },
    dive,
    [{ seatIndex: 0, x: 0, y: -14, z: 30, carrierIndex: 2 }],
    1
  );
  assert.equal(dupCarrier.valid, false);

  const outOfRange = validateArtifactPlacement({ x: 0, y: -14, z: 30, carrierIndex: 99 }, dive, [], 0);
  assert.equal(outOfRange.valid, false);

  const baseCraft = computeHideCraftScore(
    { x: 10, y: -18, z: 40, ny: 0.9, surfaceType: 'rock' },
    dive
  );
  const carrierCraft = computeHideCraftScore(
    { x: 10, y: -18, z: 40, ny: 0.9, surfaceType: 'rock', carrierIndex: 2 },
    dive
  );
  assert.ok(carrierCraft > baseCraft, 'Moving sea-creature carrier hide should earn bonus craft score');

  const camoCraft = computeHideCraftScore(
    {
      x: 10,
      y: -18,
      z: 40,
      ny: 0.9,
      surfaceType: 'rock',
      camoProps: [
        { kind: 'stone', x: 10.6, y: -18, z: 40.3, nx: 0, ny: 1, nz: 0, yaw: 0.4, scale: 1.0 },
        { kind: 'coral', x: 9.5, y: -18, z: 39.6, nx: 0, ny: 1, nz: 0, yaw: 1.2, scale: 1.0 },
        { kind: 'kelp', x: 10.2, y: -18, z: 39.2, nx: 0, ny: 1, nz: 0, yaw: 2.1, scale: 1.0 },
      ],
    },
    dive
  );
  assert.ok(camoCraft >= baseCraft + 200, '3 hand-placed camo props should boost hide craft score');
});

void test('unreplied nudges expire strictly after 3 newer games while replied banter stays active', () => {
  const nudgeAt = 1_000;
  // 0, 1, 2, 3 dives after nudge -> still visible in Nudge panel
  assert.equal(
    isUnrepliedNudgeExpired({
      myUsername: 'Alice',
      nudgeUpdatedAtMs: nudgeAt,
      replies: [],
      userDiveTimestampsMs: [500, 1_100, 1_200, 1_300],
      maxUnrepliedGames: 3,
    }),
    false
  );

  // 4th dive after nudge with no reply -> pruned (> 3 games old)
  assert.equal(
    isUnrepliedNudgeExpired({
      myUsername: 'Alice',
      nudgeUpdatedAtMs: nudgeAt,
      replies: [],
      userDiveTimestampsMs: [500, 1_100, 1_200, 1_300, 1_400],
      maxUnrepliedGames: 3,
    }),
    true
  );

  // If Alice DID reply to the nudge, keep the thread even after 4+ dives
  assert.equal(
    isUnrepliedNudgeExpired({
      myUsername: 'Alice',
      nudgeUpdatedAtMs: nudgeAt,
      replies: [{ author: 'alice', createdAtMs: 1_050 }],
      userDiveTimestampsMs: [1_100, 1_200, 1_300, 1_400, 1_500],
      maxUnrepliedGames: 3,
    }),
    false
  );

  // If rival replies later and Alice ignores that reply for > 3 more dives -> pruned cleanly
  assert.equal(
    isUnrepliedNudgeExpired({
      myUsername: 'Alice',
      nudgeUpdatedAtMs: nudgeAt,
      replies: [
        { author: 'alice', createdAtMs: 1_050 },
        { author: 'Bob', createdAtMs: 1_250 },
      ],
      userDiveTimestampsMs: [1_100, 1_300, 1_400, 1_500, 1_600],
      maxUnrepliedGames: 3,
    }),
    true
  );
});

void test('all 15 classic Reddit Casual Humblebrag ragebaits pass safety screening cleanly', () => {
  assert.equal(CLASSIC_REDDIT_RAGEBAITS.length, 15);
  assert.ok(MAX_DAILY_BANTER_PINGS >= 5 && MAX_DAILY_BANTER_PINGS <= 6);
  for (const bait of CLASSIC_REDDIT_RAGEBAITS) {
    const res = sanitizeAndScreenUserText(bait, 180);
    assert.equal(res.ok, true, `Classic ragebait MUST pass safety filter: ${bait}`);
    assert.equal(res.text, bait, `Classic ragebait should not be truncated: ${bait}`);
  }
});

void test('unbeaten relic survival duration formats cleanly for 1st-find notification', () => {
  const base = 1_700_000_000_000;
  assert.equal(formatUnbeatenDuration(base, base + 40_000), '');
  assert.equal(formatUnbeatenDuration(base, base + 42 * 60_000), ' after 42m unbeaten');
  assert.equal(
    formatUnbeatenDuration(base, base + (6 * 60 + 15) * 60_000),
    ' after 6h 15m unbeaten'
  );
  assert.equal(
    formatUnbeatenDuration(base, base + (2 * 24 + 5) * 60 * 60_000),
    ' after 2d 5h unbeaten'
  );
});

void test('pinned 3x-daily leaderboard comment formats top 5 divers as a clean Markdown table', () => {
  const sampleFive = [
    { username: 'Alice', score: 6420 },
    { username: 'Bob', score: 5910 },
    { username: 'Cara', score: 5200 },
    { username: 'Dan', score: 4100 },
    { username: 'Eve', score: 3350 },
    { username: 'Frank', score: 2100 },
  ];

  const morning = buildDailyLeaderboardCommentText({
    phase: 'morning',
    dateKey: '2026-12-06',
    leaders: sampleFive,
  });
  assert.match(morning, /MORNING LEADERBOARD \(2026-12-06\)/);
  assert.match(morning, /\| Rank \| Diver \| Score \|\n\| :---: \| :--- \| ---: \|/);
  assert.match(morning, /\| 🥇 #1 \| \*\*u\/Alice\*\* \| \*\*6,420 pts\*\* \|/);
  assert.match(morning, /\| 5️⃣ #5 \| \*\*u\/Eve\*\* \| \*\*3,350 pts\*\* \|/);
  assert.doesNotMatch(morning, /u\/Frank/);

  const midday = buildDailyLeaderboardCommentText({
    phase: 'midday',
    dateKey: '2026-12-06',
    leaders: sampleFive,
  });
  assert.match(midday, /AFTERNOON LEADERBOARD \(2026-12-06\)/);
  assert.match(midday, /\| 🥈 #2 \| \*\*u\/Bob\*\* \| \*\*5,910 pts\*\* \|/);

  const eod = buildDailyLeaderboardCommentText({
    phase: 'eod',
    dateKey: '2026-12-06',
    leaders: [
      { username: 'Bob', score: 7100 },
      { username: 'Alice', score: 6420 },
    ],
  });
  assert.match(eod, /FINAL DAILY LEADERBOARD \(2026-12-06\)/);
  assert.match(eod, /\| 🥇 #1 \| \*\*u\/Bob\*\* \| \*\*7,100 pts\*\* \|/);
  assert.match(eod, /\*\*u\/Bob\*\* takes today's crown/);

  const empty = buildDailyLeaderboardCommentText({
    phase: 'morning',
    dateKey: '2026-12-06',
    leaders: [],
  });
  assert.match(empty, /\| 🥇 #1 \| \*Open Throne — Dive In!\* \| — \|/);
});

void test('smart auto-matchmaker balances rival banter continuation against fresh-player variety', () => {
  const candidates = [
    {
      banterId: 'b-active',
      rivalUsername: 'Alice',
      volleyCount: 1,
      hasActiveBanter: true,
      updatedAtMs: 2_000,
    },
    {
      banterId: 'b-silent',
      rivalUsername: 'Bob',
      volleyCount: 1,
      hasActiveBanter: false,
      updatedAtMs: 3_000,
    },
  ];

  // After a regular fresh dive, lively banter has a healthy ~68% chance to continue, or rotate to fresh players on high roll
  const pickBanter = decideSmartMatchmakingNudge({
    candidates,
    recentDives: [{ rivals: ['Cara'], hadNudge: false, atMs: 1_000 }],
    roll01: 0.4,
  });
  assert.equal(pickBanter.selectedBanterId, 'b-active');
  assert.equal(pickBanter.reason, 'banter_match');

  const pickFresh = decideSmartMatchmakingNudge({
    candidates,
    recentDives: [{ rivals: ['Cara'], hadNudge: false, atMs: 1_000 }],
    roll01: 0.85,
  });
  assert.equal(pickFresh.selectedBanterId, null);
  assert.equal(pickFresh.reason, 'fresh_variety');

  // If Alice was just matched in the last 2 dives, skip Alice automatically (anti-repetition!)
  const skipRecentAlice = decideSmartMatchmakingNudge({
    candidates: [candidates[0]!],
    recentDives: [{ rivals: ['Alice'], hadNudge: false, atMs: 1_500 }],
    roll01: 0.01,
  });
  assert.equal(skipRecentAlice.selectedBanterId, null);
  assert.equal(skipRecentAlice.reason, 'cooldown_recent');

  // If previous dive was ALREADY a nudge rematch, strongly cool down back-to-back nudges
  const coolAfterNudge = decideSmartMatchmakingNudge({
    candidates,
    recentDives: [{ rivals: ['Dave'], hadNudge: true, atMs: 1_800 }],
    roll01: 0.5,
  });
  assert.equal(coolAfterNudge.selectedBanterId, null);
  assert.equal(coolAfterNudge.reason, 'fresh_variety');

  // Long volley (>= 4) cools down naturally so players rotate to new divers
  const longVolley = decideSmartMatchmakingNudge({
    candidates: [
      {
        banterId: 'b-long',
        rivalUsername: 'Eve',
        volleyCount: 5,
        hasActiveBanter: true,
        updatedAtMs: 4_000,
      },
    ],
    recentDives: [{ rivals: ['Cara'], hadNudge: false, atMs: 1_000 }],
    roll01: 0.5,
  });
  assert.equal(longVolley.selectedBanterId, null);
  assert.ok(longVolley.probability <= 0.25);
});
