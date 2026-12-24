import { EventEmitter } from 'node:events';
import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { Prediction } from '../models/Prediction.js';
import { ChatMessage } from '../models/ChatMessage.js';
import { calcRunRate, formatOvers, isLegalDelivery } from './scoring.js';
import { isSimulatorLeader } from './redis.js';

export const matchEvents = new EventEmitter();

const DEMO_MATCH_ID = 'demo';
const BALL_INTERVAL_MS = 2500;
const CYCLES_TO_KEEP = 2;

const TEAM_LINEUPS = {
  IND: {
    batters: ['R. Sharma', 'V. Kohli', 'S. Yadav', 'H. Pandya', 'R. Pant', 'R. Jadeja', 'A. Patel', 'K. Yadav', 'J. Bumrah', 'M. Siraj', 'A. Singh'],
    bowlers: ['J. Bumrah', 'M. Siraj', 'A. Singh', 'H. Pandya', 'K. Yadav'],
  },
  AUS: {
    batters: ['T. Head', 'M. Marsh', 'S. Smith', 'G. Maxwell', 'M. Stoinis', 'T. David', 'M. Wade', 'P. Cummins', 'M. Starc', 'A. Zampa', 'J. Hazlewood'],
    bowlers: ['M. Starc', 'P. Cummins', 'J. Hazlewood', 'A. Zampa', 'G. Maxwell'],
  },
};

const WICKET_TYPES = ['bowled', 'caught', 'lbw', 'runout', 'stumped'];

let demoTimer = null;
let isTicking = false;

function createDefaultDemoMatch() {
  return {
    matchId: DEMO_MATCH_ID,
    title: 'IND vs AUS — Live T20 Demo',
    format: 'T20',
    oversLimit: 5,
    status: 'live',
    currentCycle: 1,
    lastSeq: 0,
    currentInnings: 1,
    teams: {
      teamA: { name: 'India', shortName: 'IND' },
      teamB: { name: 'Australia', shortName: 'AUS' },
    },
    scoreboard: {
      innings1: {
        battingTeam: 'IND',
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        overs: '0.0',
        runRate: 0,
      },
      innings2: {
        battingTeam: 'AUS',
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        overs: '0.0',
        runRate: 0,
      },
      target: null,
      result: '',
    },
  };
}

function pickRandomOutcome(override = {}) {
  if (override && typeof override.runs === 'number') {
    const extraType = override.extraType || 'none';
    const isLegal = isLegalDelivery(extraType);
    const extraRuns = isLegal ? (override.extraRuns || 0) : Math.max(1, override.extraRuns || 1);
    const batterRuns = override.batterRuns ?? Math.max(0, override.runs - extraRuns);
    const isWicket = Boolean(override.isWicket);
    return {
      batterRuns,
      extraRuns,
      extraType,
      runs: batterRuns + extraRuns,
      isLegal,
      isWicket,
      wicketType: isWicket ? override.wicketType || 'caught' : null,
    };
  }

  const roll = Math.random();
  if (roll < 0.28) return { batterRuns: 0, extraRuns: 0, extraType: 'none', runs: 0, isLegal: true, isWicket: false, wicketType: null };
  if (roll < 0.62) return { batterRuns: 1, extraRuns: 0, extraType: 'none', runs: 1, isLegal: true, isWicket: false, wicketType: null };
  if (roll < 0.74) return { batterRuns: 2, extraRuns: 0, extraType: 'none', runs: 2, isLegal: true, isWicket: false, wicketType: null };
  if (roll < 0.85) return { batterRuns: 4, extraRuns: 0, extraType: 'none', runs: 4, isLegal: true, isWicket: false, wicketType: null };
  if (roll < 0.91) return { batterRuns: 6, extraRuns: 0, extraType: 'none', runs: 6, isLegal: true, isWicket: false, wicketType: null };
  if (roll < 0.94) return { batterRuns: 0, extraRuns: 1, extraType: 'wide', runs: 1, isLegal: false, isWicket: false, wicketType: null };
  if (roll < 0.96) return { batterRuns: 1, extraRuns: 1, extraType: 'noball', runs: 2, isLegal: false, isWicket: false, wicketType: null };

  const wicketType = WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)];
  return { batterRuns: 0, extraRuns: 0, extraType: 'none', runs: 0, isLegal: true, isWicket: true, wicketType };
}

async function cleanupOldCycles(matchId, currentCycle) {
  const minCycleToKeep = currentCycle - (CYCLES_TO_KEEP - 1);
  if (minCycleToKeep > 1) {
    await Promise.all([
      Ball.deleteMany({ matchId, cycle: { $lt: minCycleToKeep } }),
      Prediction.deleteMany({ matchId, cycle: { $lt: minCycleToKeep } }),
      ChatMessage.deleteMany({ matchId, cycle: { $lt: minCycleToKeep } }),
    ]);
  }
}

export async function ensureDemoMatch() {
  let match = await Match.findOne({ matchId: DEMO_MATCH_ID });
  if (!match) {
    match = await Match.create(createDefaultDemoMatch());
  }

  const latestBall = await Ball.findOne({ matchId: DEMO_MATCH_ID }).sort({ seq: -1 }).lean();
  if (latestBall && latestBall.seq > match.lastSeq) {
    match.lastSeq = latestBall.seq;
    await match.save();
  }

  return match;
}

export async function simulateBall(matchId, override = {}) {
  let match = await Match.findOne({ matchId });
  if (!match) {
    if (matchId === DEMO_MATCH_ID) {
      match = await ensureDemoMatch();
    } else {
      const err = new Error('Match not found');
      err.status = 404;
      throw err;
    }
  }

  const maxLegalBalls = (match.oversLimit || 5) * 6;
  const inningsKey = match.currentInnings === 1 ? 'innings1' : 'innings2';
  const currentScore = match.scoreboard[inningsKey];

  const innings1Done =
    match.currentInnings === 1 &&
    (currentScore.legalBalls >= maxLegalBalls || currentScore.wickets >= 10);

  if (innings1Done) {
    match.currentInnings = 2;
    match.scoreboard.target = match.scoreboard.innings1.runs + 1;
  }

  const activeKey = match.currentInnings === 1 ? 'innings1' : 'innings2';
  const activeScore = match.scoreboard[activeKey];

  const innings2Done =
    match.currentInnings === 2 &&
    (activeScore.legalBalls >= maxLegalBalls ||
      activeScore.wickets >= 10 ||
      (match.scoreboard.target !== null && activeScore.runs >= match.scoreboard.target));

  if (innings2Done) {
    match.currentCycle += 1;
    match.currentInnings = 1;
    match.scoreboard.innings1 = {
      battingTeam: match.teams.teamA.shortName,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      overs: '0.0',
      runRate: 0,
    };
    match.scoreboard.innings2 = {
      battingTeam: match.teams.teamB.shortName,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      overs: '0.0',
      runRate: 0,
    };
    match.scoreboard.target = null;
    match.scoreboard.result = '';
    await cleanupOldCycles(match.matchId, match.currentCycle);
    matchEvents.emit('cycle', { matchId: match.matchId, cycle: match.currentCycle });
  }

  const targetKey = match.currentInnings === 1 ? 'innings1' : 'innings2';
  const score = match.scoreboard[targetKey];
  const battingTeam = score.battingTeam;
  const bowlingTeam =
    battingTeam === match.teams.teamA.shortName
      ? match.teams.teamB.shortName
      : match.teams.teamA.shortName;

  const battingLineup = TEAM_LINEUPS[battingTeam]?.batters || TEAM_LINEUPS.IND.batters;
  const bowlingLineup = TEAM_LINEUPS[bowlingTeam]?.bowlers || TEAM_LINEUPS.AUS.bowlers;

  const strikerIndex = Math.min(score.wickets, battingLineup.length - 1);
  const nonStrikerIndex = Math.min(score.wickets + 1, battingLineup.length - 1);
  const batter = battingLineup[strikerIndex];
  const nonStriker = battingLineup[nonStrikerIndex];

  const currentOverNumber = Math.floor(score.legalBalls / 6) + 1;
  const bowler = bowlingLineup[(currentOverNumber - 1) % bowlingLineup.length];

  const outcome = pickRandomOutcome(override);

  const nextLegalBalls = score.legalBalls + (outcome.isLegal ? 1 : 0);
  const nextRuns = score.runs + outcome.runs;
  const nextWickets = score.wickets + (outcome.isWicket ? 1 : 0);
  const nextOvers = formatOvers(nextLegalBalls);
  const nextRunRate = calcRunRate(nextRuns, nextLegalBalls);

  const ballInOver = outcome.isLegal
    ? ((nextLegalBalls - 1) % 6) + 1
    : (score.legalBalls % 6);

  const nextSeq = match.lastSeq + 1;

  score.runs = nextRuns;
  score.wickets = nextWickets;
  score.legalBalls = nextLegalBalls;
  score.overs = nextOvers;
  score.runRate = nextRunRate;
  match.lastSeq = nextSeq;

  const overCompleted = outcome.isLegal && nextLegalBalls % 6 === 0;
  const inningsJustEnded =
    nextLegalBalls >= maxLegalBalls ||
    nextWickets >= 10 ||
    (match.currentInnings === 2 &&
      match.scoreboard.target !== null &&
      nextRuns >= match.scoreboard.target);

  if (match.currentInnings === 1 && inningsJustEnded) {
    match.scoreboard.target = nextRuns + 1;
  } else if (match.currentInnings === 2 && inningsJustEnded) {
    if (nextRuns >= (match.scoreboard.target || 0)) {
      match.scoreboard.result = `${battingTeam} won by ${10 - nextWickets} wickets`;
    } else if (nextRuns === match.scoreboard.innings1.runs) {
      match.scoreboard.result = 'Match tied';
    } else {
      match.scoreboard.result = `${bowlingTeam} won by ${match.scoreboard.innings1.runs - nextRuns} runs`;
    }
  }

  const ball = await Ball.create({
    matchId: match.matchId,
    seq: nextSeq,
    cycle: match.currentCycle,
    innings: match.currentInnings,
    over: currentOverNumber,
    ballInOver,
    isLegal: outcome.isLegal,
    runs: outcome.runs,
    batterRuns: outcome.batterRuns,
    extraRuns: outcome.extraRuns,
    extraType: outcome.extraType,
    isWicket: outcome.isWicket,
    wicketType: outcome.wicketType,
    batter,
    nonStriker,
    bowler,
    dismissedPlayer: outcome.isWicket ? batter : null,
    totalRuns: nextRuns,
    totalWickets: nextWickets,
    legalBalls: nextLegalBalls,
    overs: nextOvers,
    runRate: nextRunRate,
  });

  await match.save();

  const ballObj = ball.toObject();
  const matchObj = match.toObject();

  matchEvents.emit('ball', {
    ball: ballObj,
    match: matchObj,
    overCompleted,
    inningsJustEnded,
  });

  return { ball: ballObj, match: matchObj };
}

export async function startDemoSimulator() {
  if (demoTimer) {
    return;
  }

  await ensureDemoMatch();

  demoTimer = setInterval(async () => {
    if (isTicking || !isSimulatorLeader()) {
      return;
    }
    isTicking = true;
    try {
      await simulateBall(DEMO_MATCH_ID);
    } catch (err) {
      console.error('Demo simulator tick failed:', err);
    } finally {
      isTicking = false;
    }
  }, BALL_INTERVAL_MS);
}

export function stopDemoSimulator() {
  if (demoTimer) {
    clearInterval(demoTimer);
    demoTimer = null;
  }
}
