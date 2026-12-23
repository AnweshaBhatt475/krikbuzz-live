export function isLegalDelivery(extraType) {
  return extraType !== 'wide' && extraType !== 'noball';
}

export function formatOvers(legalBalls) {
  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInCurrentOver = legalBalls % 6;
  return `${completedOvers}.${ballsInCurrentOver}`;
}

export function calcRunRate(runs, legalBalls) {
  if (legalBalls <= 0) {
    return 0;
  }
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function computeInningsStats(balls) {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;

  for (const ball of balls) {
    runs += Number(ball.runs) || 0;
    if (ball.isWicket) {
      wickets += 1;
    }
    const legal =
      typeof ball.isLegal === 'boolean'
        ? ball.isLegal
        : isLegalDelivery(ball.extraType || 'none');
    if (legal) {
      legalBalls += 1;
    }
  }

  return {
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calcRunRate(runs, legalBalls),
  };
}
