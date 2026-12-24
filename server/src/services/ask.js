import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { callGroq } from './groq.js';

const SUPPORTED_INTENTS = [
  'top_scorer',
  'best_bowler',
  'score',
  'wickets',
  'player_runs',
  'last_over',
  'unsupported',
];

function classifyByKeywords(question) {
  const q = question.toLowerCase();
  if (
    q.includes('top scorer') ||
    q.includes('most runs') ||
    q.includes('highest scorer') ||
    q.includes('leading run') ||
    q.includes('scored the most') ||
    q.includes('best batter') ||
    q.includes('best batsman')
  ) {
    return { intent: 'top_scorer', player: null };
  }
  if (
    q.includes('best bowler') ||
    q.includes('most wickets') ||
    q.includes('top bowler') ||
    q.includes('leading wicket') ||
    q.includes('took the most wickets')
  ) {
    return { intent: 'best_bowler', player: null };
  }
  if (
    q.includes('last over') ||
    q.includes('previous over') ||
    q.includes('recent over') ||
    q.includes('latest over')
  ) {
    return { intent: 'last_over', player: null };
  }
  if (q.includes('wicket') || q.includes('dismissed') || q.includes('who got out')) {
    return { intent: 'wickets', player: null };
  }
  const playerMatch = question.match(
    /(?:how many runs (?:did|has)|runs (?:did|has|by)|score of)\s+([a-z.\s]+?)(?:\?|$)/i
  );
  if (playerMatch && playerMatch[1]) {
    return { intent: 'player_runs', player: playerMatch[1].trim() };
  }
  if (
    q.includes('score') ||
    q.includes('target') ||
    q.includes('run rate') ||
    q.includes('crr') ||
    q.includes('total runs')
  ) {
    return { intent: 'score', player: null };
  }
  return { intent: 'unsupported', player: null };
}

async function classifyQuestion(question) {
  try {
    const raw = await callGroq(
      [
        {
          role: 'system',
          content:
            'Classify the cricket question into JSON with keys "intent" and "player". Valid intents: "top_scorer", "best_bowler", "score", "wickets", "player_runs", "last_over", "unsupported". Set "player" to the player name only for "player_runs", else null. Reply with JSON only.',
        },
        { role: 'user', content: question },
      ],
      { temperature: 0, maxTokens: 50 }
    );

    if (raw) {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (SUPPORTED_INTENTS.includes(parsed.intent)) {
          return {
            intent: parsed.intent,
            player: typeof parsed.player === 'string' ? parsed.player.trim() : null,
          };
        }
      }
    }
  } catch {
    // Fallback to deterministic keyword classifier
  }

  return classifyByKeywords(question);
}

export async function answerMatchQuestion(matchId, question) {
  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    const err = new Error('Match not found');
    err.status = 404;
    throw err;
  }

  const { intent, player } = await classifyQuestion(question);
  const cycle = match.currentCycle;

  if (intent === 'score') {
    const i1 = match.scoreboard.innings1;
    const i2 = match.scoreboard.innings2;
    if (match.currentInnings === 1) {
      return `${i1.battingTeam} are ${i1.runs}/${i1.wickets} in ${i1.overs} overs (RR ${i1.runRate}).`;
    }
    return `${i1.battingTeam} scored ${i1.runs}/${i1.wickets} (${i1.overs} ov). ${i2.battingTeam} are ${i2.runs}/${i2.wickets} in ${i2.overs} overs (Target: ${match.scoreboard.target}, RR ${i2.runRate}).`;
  }

  if (intent === 'wickets') {
    const key = match.currentInnings === 1 ? 'innings1' : 'innings2';
    const score = match.scoreboard[key];
    const wicketBalls = await Ball.find({
      matchId,
      cycle,
      innings: match.currentInnings,
      isWicket: true,
    })
      .sort({ seq: -1 })
      .limit(3)
      .lean();

    if (score.wickets === 0) {
      return `${score.battingTeam} have lost 0 wickets so far in innings ${match.currentInnings}.`;
    }
    const recent = wicketBalls
      .map((b) => `${b.dismissedPlayer || b.batter} (${b.wicketType} b ${b.bowler})`)
      .join(', ');
    return `${score.battingTeam} have lost ${score.wickets} wicket${score.wickets === 1 ? '' : 's'} in innings ${match.currentInnings}. Recent: ${recent}.`;
  }

  if (intent === 'top_scorer') {
    const rows = await Ball.aggregate([
      { $match: { matchId, cycle } },
      {
        $group: {
          _id: '$batter',
          runs: { $sum: '$batterRuns' },
          balls: { $sum: { $cond: ['$isLegal', 1, 0] } },
        },
      },
      { $sort: { runs: -1, balls: 1 } },
      { $limit: 1 },
    ]);

    if (rows.length === 0) {
      return 'No deliveries have been bowled yet in the current match cycle.';
    }
    const top = rows[0];
    return `Top scorer is ${top._id} with ${top.runs} runs off ${top.balls} balls.`;
  }

  if (intent === 'best_bowler') {
    const rows = await Ball.aggregate([
      { $match: { matchId, cycle } },
      {
        $group: {
          _id: '$bowler',
          wickets: { $sum: { $cond: ['$isWicket', 1, 0] } },
          runsConceded: { $sum: '$runs' },
        },
      },
      { $sort: { wickets: -1, runsConceded: 1 } },
      { $limit: 1 },
    ]);

    if (rows.length === 0) {
      return 'No deliveries have been bowled yet in the current match cycle.';
    }
    const best = rows[0];
    return `Best bowler is ${best._id} with ${best.wickets} wicket${best.wickets === 1 ? '' : 's'} for ${best.runsConceded} runs.`;
  }

  if (intent === 'player_runs') {
    if (!player) {
      return 'Please specify a player name to look up their runs.';
    }
    const escaped = player.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rows = await Ball.aggregate([
      {
        $match: {
          matchId,
          cycle,
          batter: { $regex: escaped, $options: 'i' },
        },
      },
      {
        $group: {
          _id: '$batter',
          runs: { $sum: '$batterRuns' },
          balls: { $sum: { $cond: ['$isLegal', 1, 0] } },
        },
      },
    ]);

    if (rows.length === 0) {
      return `No batting data found for "${player}" in the current match cycle.`;
    }
    const p = rows[0];
    return `${p._id} has scored ${p.runs} runs off ${p.balls} balls in the current cycle.`;
  }

  if (intent === 'last_over') {
    const latestBall = await Ball.findOne({ matchId, cycle }).sort({ seq: -1 }).lean();
    if (!latestBall) {
      return 'No overs have been bowled yet in the current match cycle.';
    }
    const overBalls = await Ball.find({
      matchId,
      cycle,
      innings: latestBall.innings,
      over: latestBall.over,
    })
      .sort({ seq: 1 })
      .lean();
    const overRuns = overBalls.reduce((sum, b) => sum + b.runs, 0);
    const summary = overBalls.map((b) => (b.isWicket ? 'W' : String(b.runs))).join(' ');
    return `Over ${latestBall.over} (Innings ${latestBall.innings}): ${overRuns} runs [${summary}].`;
  }

  return 'I can only answer questions about the current score, wickets, top scorer, best bowler, a player\'s runs, or the last over from stored match data.';
}
