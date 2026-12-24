import { env } from '../config/env.js';
import { PushSubscription } from '../models/PushSubscription.js';
import { matchEvents } from './simulator.js';

let webPushClient = null;
let initialized = false;

async function getWebPush() {
  if (!env.vapidPublicKey || !env.vapidPrivateKey) {
    return null;
  }
  if (webPushClient) {
    return webPushClient;
  }
  try {
    const mod = await import('web-push');
    const wp = mod.default || mod;
    wp.setVapidDetails(env.vapidSubject, env.vapidPublicKey, env.vapidPrivateKey);
    webPushClient = wp;
    return webPushClient;
  } catch {
    return null;
  }
}

export async function sendWicketPush(ball) {
  if (!ball?.isWicket) {
    return;
  }
  const wp = await getWebPush();
  if (!wp) {
    return;
  }

  const subs = await PushSubscription.find({ matchId: ball.matchId }).lean();
  if (subs.length === 0) {
    return;
  }

  const payload = JSON.stringify({
    title: 'WICKET!',
    body: `${ball.batter} out (${ball.wicketType || 'wicket'}) b ${ball.bowler} — ${ball.totalRuns}/${ball.totalWickets} (${ball.overs})`,
    matchId: ball.matchId,
    seq: ball.seq,
  });

  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await wp.sendNotification(
          { endpoint: sub.endpoint, keys: sub.keys },
          payload
        );
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          await PushSubscription.deleteOne({ _id: sub._id });
        }
      }
    })
  );
}

export function initWicketPush() {
  if (initialized) {
    return;
  }
  initialized = true;

  matchEvents.on('ball', ({ ball }) => {
    if (ball.isWicket) {
      void sendWicketPush(ball).catch((err) => {
        console.error('Wicket push error:', err);
      });
    }
  });
}
