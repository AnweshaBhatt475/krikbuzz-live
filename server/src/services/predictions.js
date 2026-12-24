import { Prediction, BUCKETS } from '../models/Prediction.js';
import { Ball } from '../models/Ball.js';
import { Match } from '../models/Match.js';
import { matchEvents } from './simulator.js';
import { broadcastToMatch } from '../ws/hub.js';

export function bucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predictedBucket, actualRuns) {
  const actualBucket = bucketForRuns(actualRuns);
  const predIdx = BUCKETS.indexOf(predictedBucket);
  const actualIdx = BUCKETS.indexOf(actualBucket);
  if (predIdx === -1 || actualIdx === -1) {
    return { actualBucket, points: 0 };
  }
  const diff = Math.abs(predIdx - actualIdx);
  const points = diff === 0 ? 10 : diff === 1 ? 3 : 0;
  return { actualBucket, points };
}

export async function getLeaderboard(matchId) {
  const rows = await Prediction.aggregate([
    { $match: { matchId, scored: true } },
    {
      $group: {
        _id: '$userId',
        name: { $last: '$userName' },
        points: { $sum: '$points' },
        predictionsCount: { $sum: 1 },
        exactCount: { $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] } },
      },
    },
    { $sort: { points: -1, exactCount: -1, name: 1 } },
    { $limit: 50 },
  ]);

  return rows.map((row, idx) => ({
    rank: idx + 1,
    userId: row._id.toString(),
    name: row.name,
    points: row.points,
    predictionsCount: row.predictionsCount,
    exactCount: row.exactCount,
  }));
}

export async function placePrediction({ matchId, userId, userName, innings, over, bucket }) {
  if (!BUCKETS.includes(bucket)) {
    const err = new Error('bucket must be 0-5, 6-10, or 11+');
    err.status = 400;
    throw err;
  }

  const inningsNum = Number(innings);
  const overNum = Number(over);
  if (!Number.isInteger(inningsNum) || !Number.isInteger(overNum) || overNum < 1) {
    const err = new Error('Valid integer innings and over are required');
    err.status = 400;
    throw err;
  }

  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    const err = new Error('Match not found');
    err.status = 404;
    throw err;
  }

  if (inningsNum !== match.currentInnings) {
    const err = new Error(`Predictions are only open for current innings (${match.currentInnings})`);
    err.status = 400;
    throw err;
  }

  if (overNum > (match.oversLimit || 5)) {
    const err = new Error(`Over cannot exceed ${match.oversLimit || 5}`);
    err.status = 400;
    throw err;
  }

  const score = match.currentInnings === 1 ? match.scoreboard.innings1 : match.scoreboard.innings2;
  const currentOver = Math.floor((score?.legalBalls || 0) / 6) + 1;

  const firstBallInOver = await Ball.exists({
    matchId,
    cycle: match.currentCycle,
    innings: inningsNum,
    over: overNum,
  });

  if (firstBallInOver) {
    const err = new Error(`Over ${overNum} is already locked`);
    err.status = 400;
    throw err;
  }

  const over1Started = await Ball.exists({
    matchId,
    cycle: match.currentCycle,
    innings: inningsNum,
    over: 1,
  });

  const allowedOver = !over1Started && (score?.legalBalls || 0) === 0 ? 1 : currentOver + 1;
  if (overNum !== allowedOver) {
    const err = new Error(`Predictions are only allowed for over ${allowedOver}`);
    err.status = 400;
    throw err;
  }

  try {
    const prediction = await Prediction.create({
      matchId,
      cycle: match.currentCycle,
      innings: inningsNum,
      over: overNum,
      userId,
      userName,
      bucket,
    });
    return prediction.toObject();
  } catch (err) {
    if (err.code === 11000) {
      const dup = new Error('Prediction already submitted for this over');
      dup.status = 409;
      throw dup;
    }
    throw err;
  }
}

export async function scoreOverPredictions({ matchId, cycle, innings, over }) {
  const unscored = await Prediction.find({
    matchId,
    cycle,
    innings,
    over,
    scored: false,
  });

  if (unscored.length === 0) {
    return;
  }

  const balls = await Ball.find({ matchId, cycle, innings, over }).lean();
  const actualRuns = balls.reduce((sum, b) => sum + (Number(b.runs) || 0), 0);

  let updatedCount = 0;
  for (const pred of unscored) {
    const { actualBucket, points } = scorePrediction(pred.bucket, actualRuns);
    const updated = await Prediction.findOneAndUpdate(
      { _id: pred._id, scored: false },
      { $set: { scored: true, actualRuns, actualBucket, points } },
      { new: true }
    );
    if (updated) {
      updatedCount += 1;
    }
  }

  if (updatedCount > 0) {
    const leaderboard = await getLeaderboard(matchId);
    broadcastToMatch(matchId, {
      type: 'leaderboard',
      matchId,
      innings,
      over,
      actualRuns,
      actualBucket: bucketForRuns(actualRuns),
      leaderboard,
    });
  }
}

let listenerRegistered = false;

export function initPredictionScoring() {
  if (listenerRegistered) {
    return;
  }
  listenerRegistered = true;

  matchEvents.on('ball', async ({ ball, overCompleted, inningsJustEnded }) => {
    if (!overCompleted && !inningsJustEnded) {
      return;
    }
    try {
      await scoreOverPredictions({
        matchId: ball.matchId,
        cycle: ball.cycle,
        innings: ball.innings,
        over: ball.over,
      });
    } catch (err) {
      console.error('Prediction scoring error:', err);
    }
  });
}
