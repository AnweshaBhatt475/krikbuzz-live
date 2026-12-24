import { Ball } from '../models/Ball.js';
import { matchEvents } from './simulator.js';
import { broadcastToMatch } from '../ws/hub.js';
import { callGroq } from './groq.js';

export function buildTemplateHighlights(stats) {
  const highlights = [
    `Innings ${stats.innings} finished at ${stats.runs}/${stats.wickets} in ${stats.overs} overs (RR ${stats.runRate}).`,
  ];
  if (stats.topScorer) {
    highlights.push(
      `Top scorer: ${stats.topScorer.name} with ${stats.topScorer.runs} runs (${stats.topScorer.balls} balls).`
    );
  } else {
    highlights.push(`Total boundaries: ${stats.fours} fours and ${stats.sixes} sixes.`);
  }
  if (stats.bestBowler) {
    highlights.push(
      `Best bowling: ${stats.bestBowler.name} took ${stats.bestBowler.wickets} wicket${stats.bestBowler.wickets === 1 ? '' : 's'} for ${stats.bestBowler.runs} runs.`
    );
  } else {
    highlights.push(`Extras conceded: ${stats.extras} runs.`);
  }
  return highlights.slice(0, 3);
}

export async function computeInningsStatsFromDB(matchId, cycle, innings) {
  const balls = await Ball.find({ matchId, cycle, innings }).sort({ seq: 1 }).lean();
  if (balls.length === 0) {
    return null;
  }

  const last = balls[balls.length - 1];
  const batterMap = new Map();
  const bowlerMap = new Map();
  let fours = 0;
  let sixes = 0;
  let extras = 0;

  for (const b of balls) {
    if (b.batterRuns === 4) fours += 1;
    if (b.batterRuns === 6) sixes += 1;
    extras += b.extraRuns || 0;

    const bat = batterMap.get(b.batter) || { name: b.batter, runs: 0, balls: 0 };
    bat.runs += b.batterRuns || 0;
    if (b.isLegal) bat.balls += 1;
    batterMap.set(b.batter, bat);

    const bowl = bowlerMap.get(b.bowler) || { name: b.bowler, wickets: 0, runs: 0 };
    if (b.isWicket) bowl.wickets += 1;
    bowl.runs += b.runs || 0;
    bowlerMap.set(b.bowler, bowl);
  }

  const topScorer = [...batterMap.values()].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] || null;
  const bestBowler = [...bowlerMap.values()].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] || null;

  return {
    innings,
    runs: last.totalRuns,
    wickets: last.totalWickets,
    overs: last.overs,
    runRate: last.runRate,
    fours,
    sixes,
    extras,
    topScorer,
    bestBowler,
  };
}

export async function generateInningsSummary(matchId, cycle, innings) {
  const stats = await computeInningsStatsFromDB(matchId, cycle, innings);
  if (!stats) {
    return [];
  }

  const fallback = buildTemplateHighlights(stats);

  try {
    const raw = await callGroq(
      [
        {
          role: 'system',
          content:
            'Rewrite these 3 cricket innings highlights into crisp, exciting one-line bullet points. Keep every number and player name exact; do not invent any new numbers. Return JSON array of 3 strings only.',
        },
        { role: 'user', content: JSON.stringify(fallback) },
      ],
      { temperature: 0.3, maxTokens: 160 }
    );

    if (raw) {
      const match = raw.match(/\[[\s\S]*\]/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        if (Array.isArray(parsed) && parsed.length === 3 && parsed.every((s) => typeof s === 'string')) {
          return parsed;
        }
      }
    }
  } catch {
    // Fallback to template highlights
  }

  return fallback;
}

let initialized = false;

export function initInningsSummary() {
  if (initialized) {
    return;
  }
  initialized = true;

  matchEvents.on('ball', ({ ball, inningsJustEnded }) => {
    if (!inningsJustEnded) {
      return;
    }
    void (async () => {
      try {
        const highlights = await generateInningsSummary(ball.matchId, ball.cycle, ball.innings);
        if (highlights.length > 0) {
          broadcastToMatch(ball.matchId, {
            type: 'innings_summary',
            matchId: ball.matchId,
            cycle: ball.cycle,
            innings: ball.innings,
            highlights,
          });
        }
      } catch (err) {
        console.error('Innings summary error:', err);
      }
    })();
  });
}
