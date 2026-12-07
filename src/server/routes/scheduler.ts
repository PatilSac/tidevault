import { Hono } from 'hono';
import { notifications, reddit, redis } from '@devvit/web/server';
import { ACTIVE_POST_ID_KEY, createPost } from '../core/post';
import { buildDailyLeaderboardCommentText } from '../../shared/textSafety';

export const scheduler = new Hono();

const PINNED_LB_COMMENT_KEY = 'tv:pinned_lb_cmt_id';

function getUtcDateKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isRedditPostId(id: string | null | undefined): id is `t3_${string}` {
  return typeof id === 'string' && /^t3_[a-z0-9]+$/i.test(id);
}

function isRedditCommentId(id: string | null | undefined): id is `t1_${string}` {
  return typeof id === 'string' && /^t1_[a-z0-9]+$/i.test(id);
}

function isRedditAccountId(id: string | null | undefined): id is `t2_${string}` {
  return typeof id === 'string' && /^t2_[a-z0-9]+$/i.test(id);
}

async function unpinPreviousLeaderboardComment(exceptCommentId?: string): Promise<void> {
  try {
    const prevId = await redis.get(PINNED_LB_COMMENT_KEY);
    if (!isRedditCommentId(prevId) || prevId === exceptCommentId) return;
    const prevComment = await reddit.getCommentById(prevId);
    await prevComment.undistinguish();
  } catch {
    // Non-fatal unpin skip if previous comment was deleted or already unpinned
  }
}

async function findCurrentOrPrevChampion(nowMs = Date.now()): Promise<{
  username: string;
  score: number;
} | null> {
  const todayKey = getUtcDateKey(nowMs);
  const yesterdayKey = getUtcDateKey(nowMs - 24 * 60 * 60 * 1000);
  for (const key of [todayKey, yesterdayKey]) {
    const topRaw = await redis
      .zRange(`tv:cumul_lb:${key}`, 0, 0, { by: 'rank', reverse: true })
      .catch(() => [] as Array<{ member: string; score: number }>);
    const leader = topRaw[0];
    if (leader && leader.member && leader.member !== 'diver') {
      return { username: leader.member, score: Math.round(leader.score) };
    }
  }
  return null;
}

async function createScheduledEditionPost(edition: 'asia_morning' | 'est_morning'): Promise<{
  ok: boolean;
  action: 'created' | 'already_created';
  edition: 'asia_morning' | 'est_morning';
  postId?: string;
}> {
  const nowMs = Date.now();
  const dateKey = getUtcDateKey(nowMs);
  const lockKey = `tv:sched_post:${dateKey}:${edition}`;
  const acquired = await redis.set(lockKey, '1', {
    nx: true,
    expiration: new Date(nowMs + 48 * 60 * 60 * 1000),
  });
  if (acquired !== 'OK') {
    const activePostId = await redis.get(ACTIVE_POST_ID_KEY);
    return {
      ok: true,
      action: 'already_created',
      edition,
      ...(isRedditPostId(activePostId) ? { postId: activePostId } : {}),
    };
  }

  try {
    const prevChampion = await findCurrentOrPrevChampion(nowMs);
    const editionLabel = edition === 'asia_morning' ? 'Asia Morning Dive' : 'EST Morning Dive';
    const post = await createPost(prevChampion, editionLabel);
    return { ok: true, action: 'created', edition, postId: post.id };
  } catch (err) {
    // Release lock on failure so a retry can still publish the scheduled thread
    await redis.del(lockKey).catch(() => {});
    throw err;
  }
}

async function upsertDailyLeaderboardComment(phase: 'morning' | 'midday' | 'eod'): Promise<{
  ok: boolean;
  action: 'pinned_new' | 'edited_existing' | 'skipped_no_post';
  postId?: string;
  commentId?: string;
}> {
  const activePostId = await redis.get(ACTIVE_POST_ID_KEY);
  if (!isRedditPostId(activePostId)) {
    return { ok: true, action: 'skipped_no_post' };
  }

  const dateKey = getUtcDateKey();
  const topRaw = await redis
    .zRange(`tv:cumul_lb:${dateKey}`, 0, 4, { by: 'rank', reverse: true })
    .catch(() => [] as Array<{ member: string; score: number }>);

  const leaders = topRaw
    .filter((e) => typeof e.member === 'string' && e.member.length > 0 && e.member !== 'diver')
    .map((e) => ({ username: e.member, score: Math.round(e.score) }));

  const commentText = buildDailyLeaderboardCommentText({ phase, dateKey, leaders });
  const dayCommentKey = `tv:daily_lb_cmt:${dateKey}:${activePostId}`;
  const existingCommentId = await redis.get(dayCommentKey);

  let activeCommentId: `t1_${string}` | null = null;
  let action: 'pinned_new' | 'edited_existing' = 'pinned_new';

  // End-of-day (or re-run) updates the SAME pinned comment for today so everything stays cleanly in one post!
  if (isRedditCommentId(existingCommentId)) {
    try {
      const existing = await reddit.getCommentById(existingCommentId);
      await existing.edit({ text: commentText });
      if (!existing.isStickied()) {
        await unpinPreviousLeaderboardComment(existing.id);
        await existing.distinguish(true).catch(() => {});
      }
      activeCommentId = existing.id;
      action = 'edited_existing';
    } catch (editErr) {
      console.warn('Could not edit existing pinned daily leaderboard comment; posting fresh:', editErr);
    }
  }

  if (!activeCommentId) {
    await unpinPreviousLeaderboardComment();
    const created = await reddit.submitComment({
      id: activePostId,
      text: commentText,
    });
    await created.distinguish(true).catch((pinErr) => {
      console.warn('Could not pin daily leaderboard comment:', pinErr);
    });
    activeCommentId = created.id;
    action = 'pinned_new';
    await Promise.all([
      redis.set(dayCommentKey, created.id, {
        expiration: new Date(Date.now() + 72 * 60 * 60 * 1000),
      }),
      redis.set(PINNED_LB_COMMENT_KEY, created.id),
    ]);
  }

  // Strictly ONCE per day (at End-of-Day update): notify opted-in podium winners!
  if (phase === 'eod' && leaders.length > 0) {
    const notifyLockKey = `tv:daily_recap_notified:${dateKey}`;
    const acquired = await redis.set(notifyLockKey, '1', {
      nx: true,
      expiration: new Date(Date.now() + 48 * 60 * 60 * 1000),
    });
    if (acquired === 'OK') {
      const leaderUids = await Promise.all(leaders.map((e) => redis.get(`tv:uid:${e.username}`)));
      const recipients: Array<{
        userId: `t2_${string}`;
        link: `t1_${string}` | `t3_${string}`;
        data: Record<string, string>;
      }> = [];
      for (let i = 0; i < leaders.length; i++) {
        const uid = leaderUids[i];
        if (!isRedditAccountId(uid)) continue;
        const quietRaw = await redis.get(`tv:uquiet:${uid}`);
        if (quietRaw === '1') continue;
        const opted = await notifications.isOptedIn(uid).catch(() => false);
        if (!opted) continue;
        recipients.push({
          userId: uid,
          link: activeCommentId ?? activePostId,
          data: {},
        });
      }
      if (recipients.length > 0) {
        const topName = leaders[0]!.username;
        await notifications
          .enqueue({
            title: `👑 Final Daily Reef Board: u/${topName} takes #1!`,
            body: `You made today's pinned Tidevault leaderboard — tap to see the final standings & banter!`,
            recipients,
          })
          .catch(() => {});
      }
    }
  }

  return {
    ok: true,
    action,
    postId: activePostId,
    ...(activeCommentId ? { commentId: activeCommentId } : {}),
  };
}

scheduler.post('/asia-morning-post', async (c) => {
  try {
    const result = await createScheduledEditionPost('asia_morning');
    return c.json({ status: 'ok', ...result }, 200);
  } catch (error) {
    console.error('Scheduler /asia-morning-post error:', error);
    return c.json({ status: 'error', message: 'Failed to create Asia Morning Tidevault post' }, 500);
  }
});

scheduler.post('/est-morning-post', async (c) => {
  try {
    const result = await createScheduledEditionPost('est_morning');
    return c.json({ status: 'ok', ...result }, 200);
  } catch (error) {
    console.error('Scheduler /est-morning-post error:', error);
    return c.json({ status: 'error', message: 'Failed to create EST Morning Tidevault post' }, 500);
  }
});

scheduler.post('/morning-leaderboard', async (c) => {
  try {
    const result = await upsertDailyLeaderboardComment('morning');
    return c.json({ status: 'ok', ...result }, 200);
  } catch (error) {
    console.error('Scheduler /morning-leaderboard error:', error);
    return c.json({ status: 'error', message: 'Failed to pin morning leaderboard comment' }, 500);
  }
});

scheduler.post('/midday-leaderboard', async (c) => {
  try {
    const result = await upsertDailyLeaderboardComment('midday');
    return c.json({ status: 'ok', ...result }, 200);
  } catch (error) {
    console.error('Scheduler /midday-leaderboard error:', error);
    return c.json({ status: 'error', message: 'Failed to update afternoon leaderboard comment' }, 500);
  }
});

scheduler.post('/eod-leaderboard', async (c) => {
  try {
    const result = await upsertDailyLeaderboardComment('eod');
    return c.json({ status: 'ok', ...result }, 200);
  } catch (error) {
    console.error('Scheduler /eod-leaderboard error:', error);
    return c.json({ status: 'error', message: 'Failed to update end-of-day leaderboard comment' }, 500);
  }
});

// Backwards-compatible alias in case an older scheduled task fires before upgrade
scheduler.post('/daily-dive-post', async (c) => {
  try {
    const result = await upsertDailyLeaderboardComment('eod');
    return c.json({ status: 'ok', ...result }, 200);
  } catch (error) {
    console.error('Scheduler /daily-dive-post fallback error:', error);
    return c.json({ status: 'error', message: 'Failed to update daily leaderboard comment' }, 500);
  }
});
