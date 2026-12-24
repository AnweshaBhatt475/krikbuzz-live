import { Ball } from '../models/Ball.js';
import { matchEvents } from './simulator.js';
import { broadcastToMatch, hasConnectedClients } from '../ws/hub.js';
import { callGroq } from './groq.js';

export function buildTemplateCommentary(ball) {
  const overLabel = `${ball.over - 1}.${ball.ballInOver}`;
  if (ball.isWicket) {
    return `${overLabel} ${ball.bowler} to ${ball.batter}: OUT! ${ball.wicketType || 'wicket'}! ${ball.batter} departs.`;
  }
  if (ball.extraType === 'wide') {
    return `${overLabel} ${ball.bowler} to ${ball.batter}: Wide ball, ${ball.runs} extra run${ball.runs === 1 ? '' : 's'}.`;
  }
  if (ball.extraType === 'noball') {
    return `${overLabel} ${ball.bowler} to ${ball.batter}: No-ball! ${ball.runs} runs added to the total.`;
  }
  if (ball.batterRuns === 6) {
    return `${overLabel} ${ball.bowler} to ${ball.batter}: SIX! Crushed over the boundary!`;
  }
  if (ball.batterRuns === 4) {
    return `${overLabel} ${ball.bowler} to ${ball.batter}: FOUR! Crisp shot to the rope.`;
  }
  if (ball.runs === 0) {
    return `${overLabel} ${ball.bowler} to ${ball.batter}: Dot ball, tight line from ${ball.bowler}.`;
  }
  return `${overLabel} ${ball.bowler} to ${ball.batter}: ${ball.runs} run${ball.runs === 1 ? '' : 's'} taken.`;
}

async function generateCommentary(ball) {
  if (!hasConnectedClients(ball.matchId)) {
    return buildTemplateCommentary(ball);
  }

  try {
    const prompt = `Ball data: over=${ball.over - 1}.${ball.ballInOver}, bowler=${ball.bowler}, batter=${ball.batter}, runs=${ball.runs}, batterRuns=${ball.batterRuns}, extraType=${ball.extraType}, isWicket=${ball.isWicket}, wicketType=${ball.wicketType || 'none'}, score=${ball.totalRuns}/${ball.totalWickets}.`;
    const aiLine = await callGroq(
      [
        {
          role: 'system',
          content:
            'Write exactly one short, vivid cricket commentary sentence using ONLY the provided ball data. Do not invent any player stats, match history, or numbers not in the input.',
        },
        { role: 'user', content: prompt },
      ],
      { temperature: 0.5, maxTokens: 60 }
    );
    return aiLine || buildTemplateCommentary(ball);
  } catch {
    return buildTemplateCommentary(ball);
  }
}

let listenerRegistered = false;

export function initCommentary() {
  if (listenerRegistered) {
    return;
  }
  listenerRegistered = true;

  matchEvents.on('ball', ({ ball }) => {
    void (async () => {
      try {
        const commentary = await generateCommentary(ball);
        await Ball.updateOne(
          { matchId: ball.matchId, seq: ball.seq },
          { $set: { commentary } }
        );
        broadcastToMatch(ball.matchId, {
          type: 'commentary',
          matchId: ball.matchId,
          seq: ball.seq,
          commentary,
        });
      } catch (err) {
        console.error('Commentary generation error:', err);
      }
    })();
  });
}
