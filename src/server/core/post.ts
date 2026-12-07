import { reddit, redis } from '@devvit/web/server';
import { buildDailyDive, getTrenchSlotInfo } from '../../shared/dailyDive';

export const ACTIVE_POST_ID_KEY = 'tv:active_post_id';

export const createPost = async (
  prevChampion?: { username: string; score: number } | null,
  editionLabel?: string | null
) => {
  const trench = getTrenchSlotInfo();
  const dive = buildDailyDive(trench.trenchId);
  const editionTag = editionLabel ? ` · ${editionLabel}` : '';
  const champTag =
    prevChampion && prevChampion.username && prevChampion.username !== 'diver'
      ? ` · Defending Champ: u/${prevChampion.username}`
      : '';
  const post = await reddit.submitCustomPost({
    title: `Tidevault · ${dive.trenchName}${editionTag} (${dive.modifier.label})${champTag}`,
  });

  try {
    await redis.set(ACTIVE_POST_ID_KEY, post.id);
  } catch {
    // Non-fatal active post registration skip
  }

  return post;
};
