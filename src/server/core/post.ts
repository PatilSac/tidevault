import { reddit } from '@devvit/web/server';
import { buildDailyDive, getTrenchSlotInfo } from '../../shared/dailyDive';

export const createPost = async (prevChampion?: { username: string; score: number } | null) => {
  const trench = getTrenchSlotInfo();
  const dive = buildDailyDive(trench.trenchId);
  const champTag =
    prevChampion && prevChampion.username && prevChampion.username !== 'diver'
      ? ` · Defending Champ: u/${prevChampion.username}`
      : '';
  const post = await reddit.submitCustomPost({
    title: `Tidevault · ${dive.trenchName} (${dive.modifier.label})${champTag}`,
  });

  if (prevChampion && prevChampion.username && prevChampion.username !== 'diver') {
    try {
      await reddit.submitComment({
        id: post.id,
        text: `🌊 Fresh Daily Trench live: **${dive.trenchName}** (${dive.modifier.badge})! Yesterday's top diver was **u/${prevChampion.username}** (${prevChampion.score.toLocaleString()} pts). Jump in, hide your relic, and reply under your squad's thread with clues!`,
      });
    } catch {
      // Non-fatal welcome comment skip
    }
  }
  return post;
};
