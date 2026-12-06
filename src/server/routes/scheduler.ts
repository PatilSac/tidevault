import { Hono } from 'hono';
import { notifications, reddit, redis } from '@devvit/web/server';
import { createPost } from '../core/post';
import { CLASSIC_REDDIT_RAGEBAITS } from '../../shared/textSafety';

export const scheduler = new Hono();

function getYesterdayDateKey(): string {
  const prev = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const y = prev.getUTCFullYear();
  const m = String(prev.getUTCMonth() + 1).padStart(2, '0');
  const d = String(prev.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isRedditAccountId(id: string | null | undefined): id is `t2_${string}` {
  return typeof id === 'string' && /^t2_[a-z0-9]+$/i.test(id);
}

scheduler.post('/daily-dive-post', async (c) => {
  try {
    const yesterdayKey = getYesterdayDateKey();
    let topEntries: Array<{ member: string; score: number }> = [];
    let prevChamp: { username: string; score: number } | null = null;
    try {
      topEntries = await redis.zRange(`tv:cumul_lb:${yesterdayKey}`, 0, 3, {
        by: 'rank',
        reverse: true,
      });
      if (topEntries[0] && topEntries[0].member) {
        prevChamp = {
          username: topEntries[0].member,
          score: Math.round(topEntries[0].score),
        };
      }
    } catch {
      // Ignore missing previous day leaderboard
    }

    const post = await createPost(prevChamp);

    // Strictly ONCE per day: post a cheeky Daily Leaderboard recap banner & tag yesterday's podium!
    const validLeaders = topEntries.filter(
      (e) => typeof e.member === 'string' && e.member.length > 0 && e.member !== 'diver'
    );
    if (validLeaders.length > 0) {
      const recapLockKey = `tv:daily_recap_posted:${yesterdayKey}`;
      const acquired = await redis.set(recapLockKey, '1', {
        nx: true,
        expiration: new Date(Date.now() + 48 * 60 * 60 * 1000),
      });
      if (acquired === 'OK') {
        const medals = ['🥇', '🥈', '🥉', '4️⃣'];
        const boardLines = validLeaders
          .map(
            (e, idx) =>
              `${medals[idx] ?? '🏅'} **u/${e.member}** — ${Math.round(e.score).toLocaleString()} pts`
          )
          .join('\n');
        const daySeed = Number.parseInt(yesterdayKey.replace(/-/g, ''), 10) || 1;
        const baitLine =
          CLASSIC_REDDIT_RAGEBAITS[daySeed % CLASSIC_REDDIT_RAGEBAITS.length] ??
          CLASSIC_REDDIT_RAGEBAITS[0]!;
        const recapBody =
          `🏆 **TIDEVAULT DAILY REEF LEADERBOARD (${yesterdayKey})** 🌊\n\n` +
          `${boardLines}\n\n` +
          `> *"${baitLine}"*\n\n` +
          `Think you can knock **u/${validLeaders[0]!.member}** off the throne today? Dive in above!`;

        let recapCommentId: `t1_${string}` | null = null;
        try {
          const posted = await reddit.submitComment({
            id: post.id,
            text: recapBody,
          });
          recapCommentId = posted.id;
        } catch (cmtErr) {
          console.warn('Daily leaderboard recap comment skipped:', cmtErr);
        }

        // Notify opted-in podium leaders strictly once for the daily leaderboard banner
        const leaderUids = await Promise.all(
          validLeaders.map((e) => redis.get(`tv:uid:${e.member}`))
        );
        const recipients: Array<{
          userId: `t2_${string}`;
          link: `t1_${string}` | `t3_${string}`;
          data: Record<string, string>;
        }> = [];
        for (let i = 0; i < validLeaders.length; i++) {
          const uid = leaderUids[i];
          if (!isRedditAccountId(uid)) continue;
          const quietRaw = await redis.get(`tv:uquiet:${uid}`);
          if (quietRaw === '1') continue;
          const opted = await notifications.isOptedIn(uid).catch(() => false);
          if (!opted) continue;
          recipients.push({
            userId: uid,
            link: recapCommentId ?? post.id,
            data: {},
          });
        }
        if (recipients.length > 0) {
          await notifications
            .enqueue({
              title: `🏆 Daily Reef Board: u/${validLeaders[0]!.member} leads!`,
              body: `You made the Tidevault Daily Leaderboard! "${baitLine}"`,
              recipients,
            })
            .catch(() => {});
        }
      }
    }

    return c.json({ status: 'ok', postId: post.id }, 200);
  } catch (error) {
    console.error('Scheduler /daily-dive-post error:', error);
    return c.json({ status: 'error', message: 'Failed to create scheduled daily dive post' }, 500);
  }
});
