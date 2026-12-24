import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isLegalDelivery,
  formatOvers,
  calcRunRate,
  computeInningsStats,
} from '../src/services/scoring.js';
import { bucketForRuns, scorePrediction } from '../src/services/predictions.js';
import { checkWordList } from '../src/services/moderation.js';
import { buildTemplateCommentary } from '../src/services/commentary.js';
import { buildTemplateHighlights } from '../src/services/summary.js';
import { isSimulatorLeader } from '../src/services/redis.js';

test('isLegalDelivery treats wide and noball as illegal', () => {
  assert.equal(isLegalDelivery('none'), true);
  assert.equal(isLegalDelivery('bye'), true);
  assert.equal(isLegalDelivery('legbye'), true);
  assert.equal(isLegalDelivery('wide'), false);
  assert.equal(isLegalDelivery('noball'), false);
});

test('formatOvers and calcRunRate compute cricket values accurately', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(14), '2.2');
  assert.equal(calcRunRate(0, 0), 0);
  assert.equal(calcRunRate(24, 12), 12);
});

test('computeInningsStats excludes wides and noballs from legalBalls', () => {
  const stats = computeInningsStats([
    { runs: 4, extraType: 'none', isLegal: true, isWicket: false },
    { runs: 1, extraType: 'wide', isLegal: false, isWicket: false },
    { runs: 2, extraType: 'noball', isLegal: false, isWicket: false },
    { runs: 0, extraType: 'none', isLegal: true, isWicket: true },
  ]);
  assert.deepEqual(stats, {
    runs: 7,
    wickets: 1,
    legalBalls: 2,
    overs: '0.2',
    runRate: 21,
  });
});

test('bucketForRuns and scorePrediction award 10 exact, 3 neighbour, 0 otherwise', () => {
  assert.equal(bucketForRuns(0), '0-5');
  assert.equal(bucketForRuns(5), '0-5');
  assert.equal(bucketForRuns(6), '6-10');
  assert.equal(bucketForRuns(10), '6-10');
  assert.equal(bucketForRuns(11), '11+');

  assert.deepEqual(scorePrediction('0-5', 4), { actualBucket: '0-5', points: 10 });
  assert.deepEqual(scorePrediction('0-5', 8), { actualBucket: '6-10', points: 3 });
  assert.deepEqual(scorePrediction('0-5', 14), { actualBucket: '11+', points: 0 });
  assert.deepEqual(scorePrediction('6-10', 12), { actualBucket: '11+', points: 3 });
});

test('checkWordList blocks abusive terms and allows clean fan chat', () => {
  assert.equal(checkWordList('What a six by Kohli!'), true);
  assert.equal(checkWordList('You are an idiot'), false);
});

test('buildTemplateCommentary formats wicket and boundary deliveries', () => {
  const line = buildTemplateCommentary({
    over: 1,
    ballInOver: 4,
    bowler: 'M. Starc',
    batter: 'V. Kohli',
    runs: 4,
    batterRuns: 4,
    extraType: 'none',
    isWicket: false,
  });
  assert.match(line, /0\.4 M\. Starc to V\. Kohli: FOUR!/);
});

test('buildTemplateHighlights produces 3 grounded summary lines', () => {
  const lines = buildTemplateHighlights({
    innings: 1,
    runs: 54,
    wickets: 2,
    overs: '5.0',
    runRate: 10.8,
    fours: 5,
    sixes: 2,
    extras: 3,
    topScorer: { name: 'V. Kohli', runs: 28, balls: 14 },
    bestBowler: { name: 'M. Starc', wickets: 2, runs: 16 },
  });
  assert.equal(lines.length, 3);
  assert.match(lines[0], /54\/2/);
  assert.match(lines[1], /V\. Kohli/);
  assert.match(lines[2], /M\. Starc/);
});

test('isSimulatorLeader defaults to true when REDIS_URL is not set', () => {
  assert.equal(isSimulatorLeader(), true);
});
