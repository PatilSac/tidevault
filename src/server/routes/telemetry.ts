import { Hono } from 'hono';
import { telemetry } from '@devvit/analytics/server/reddit';

const FALLBACK_RECEIPT = {
  status: 'JOURNEY_RECEIPT_UNSPECIFIED',
  message: 'Telemetry unavailable',
};

type ProgressBody = {
  journeyId: string;
  progress: number;
  action?: string;
  actionDetails?: string;
};

type InteractionBody = {
  journeyId?: string;
  action: string;
  actionDetails?: string;
};

type EndBody = {
  journeyId: string;
  complete?: boolean;
  game?: {
    win: boolean;
    score: number;
  };
};

export const telemetryRoutes = new Hono();

telemetryRoutes.post('/journey/app-ready', async (c) => {
  try {
    const response = await telemetry.appReady();
    return c.json(response);
  } catch (error) {
    console.warn('Telemetry app-ready failed:', error);
    return c.json({ receipt: FALLBACK_RECEIPT }, 200);
  }
});

telemetryRoutes.post('/journey/start', async (c) => {
  try {
    const response = await telemetry.startJourney();
    return c.json(response);
  } catch (error) {
    console.warn('Telemetry start failed:', error);
    return c.json({ journeyId: '', receipt: FALLBACK_RECEIPT }, 200);
  }
});

telemetryRoutes.post('/journey/progress', async (c) => {
  try {
    const body = await c.req.json<ProgressBody>();
    const response = await telemetry.journeyProgress({
      journeyId: body.journeyId,
      progress: Math.max(0, Math.min(1, body.progress)),
      ...(body.action !== undefined ? { action: body.action } : {}),
      ...(body.actionDetails !== undefined ? { actionDetails: body.actionDetails } : {}),
    });
    return c.json(response);
  } catch (error) {
    console.warn('Telemetry progress failed:', error);
    return c.json({ receipt: FALLBACK_RECEIPT }, 200);
  }
});

telemetryRoutes.post('/journey/interaction', async (c) => {
  try {
    const body = await c.req.json<InteractionBody>();
    const response = await telemetry.journeyInteraction({
      journeyId: body.journeyId ?? '',
      action: body.action,
      actionDetails: body.actionDetails ?? '',
    });
    return c.json(response);
  } catch (error) {
    console.warn('Telemetry interaction failed:', error);
    return c.json({ receipt: FALLBACK_RECEIPT }, 200);
  }
});

telemetryRoutes.post('/journey/end', async (c) => {
  try {
    const body = await c.req.json<EndBody>();
    const response = await telemetry.endJourney({
      journeyId: body.journeyId,
      complete: body.complete ?? false,
      ...(body.game !== undefined ? { game: body.game } : {}),
    });
    return c.json(response);
  } catch (error) {
    console.warn('Telemetry end failed:', error);
    return c.json({ receipt: FALLBACK_RECEIPT }, 200);
  }
});
