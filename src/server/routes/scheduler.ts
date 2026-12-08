import { Hono } from 'hono';
import { redis } from '@devvit/web/server';
import { createPost } from '../core/post';

export const scheduler = new Hono();

function getYesterdayDateKey(): string {
  const prev = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const y = prev.getUTCFullYear();
  const m = String(prev.getUTCMonth() + 1).padStart(2, '0');
  const d = String(prev.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

scheduler.post('/daily-dive-post', async (c) => {
  try {
    const yesterdayKey = getYesterdayDateKey();
    let prevChamp: { username: string; score: number } | null = null;
    try {
      const top = await redis.zRange(`tv:cumul_lb:${yesterdayKey}`, 0, 0, {
        by: 'rank',
        reverse: true,
      });
      if (top[0] && top[0].member) {
        prevChamp = {
          username: top[0].member,
          score: Math.round(top[0].score),
        };
      }
    } catch {
      // Ignore missing previous day leaderboard
    }

    const post = await createPost(prevChamp);
    return c.json({ status: 'ok', postId: post.id }, 200);
  } catch (error) {
    console.error('Scheduler /daily-dive-post error:', error);
    return c.json({ status: 'error', message: 'Failed to create scheduled daily dive post' }, 500);
  }
});
