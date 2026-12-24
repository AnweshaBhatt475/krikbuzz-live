function formatChip(ball) {
  if (ball.isWicket) return { label: 'W', cls: 'badge-wicket' };
  if (ball.extraType === 'wide') return { label: `${ball.runs}WD`, cls: 'badge-extra' };
  if (ball.extraType === 'noball') return { label: `${ball.runs}NB`, cls: 'badge-extra' };
  if (ball.batterRuns === 6) return { label: '6', cls: 'badge-six' };
  if (ball.batterRuns === 4) return { label: '4', cls: 'badge-four' };
  return { label: String(ball.runs), cls: 'badge-run' };
}

export default function Scoreboard({ match, balls = [], wsStatus, isOffline, loading, summary }) {
  if (loading && !match) {
    return (
      <section className="card scoreboard" aria-label="Scoreboard">
        <p className="muted">Loading match scoreboard...</p>
      </section>
    );
  }

  if (!match) {
    return (
      <section className="card scoreboard" aria-label="Scoreboard">
        <p className="muted">No live match data available.</p>
      </section>
    );
  }

  const { scoreboard, currentInnings, currentCycle, oversLimit } = match;
  const i1 = scoreboard?.innings1;
  const i2 = scoreboard?.innings2;
  const active = currentInnings === 1 ? i1 : i2;

  const currentOver = Math.floor((active?.legalBalls || 0) / 6) + 1;
  const thisOverBalls = balls
    .filter(
      (b) =>
        b.cycle === currentCycle &&
        b.innings === currentInnings &&
        b.over === currentOver
    )
    .sort((a, b) => a.seq - b.seq);

  return (
    <section className="card scoreboard" aria-label="Live scoreboard" aria-live="polite">
      <div className="scoreboard-top">
        <div>
          <span className="live-pill">LIVE • Cycle {currentCycle}</span>
          <h2 className="match-title">{match.title}</h2>
        </div>
        <div className="status-pills">
          {isOffline && <span className="ws-pill ws-offline">Offline</span>}
          <span className={`ws-pill ws-${isOffline ? 'reconnecting' : wsStatus}`}>
            {isOffline
              ? 'Cached'
              : wsStatus === 'open'
              ? 'Connected'
              : wsStatus === 'connecting'
              ? 'Connecting...'
              : 'Reconnecting...'}
          </span>
        </div>
      </div>

      <div className="score-main">
        <div className="score-team">
          <span className="team-code">{active?.battingTeam}</span>
          <span className="score-figure">
            {active?.runs ?? 0}/{active?.wickets ?? 0}
          </span>
          <span className="score-overs">
            ({active?.overs ?? '0.0'} / {oversLimit} ov)
          </span>
        </div>
        <div className="score-meta">
          <span>CRR: {Number(active?.runRate ?? 0).toFixed(2)}</span>
          {scoreboard?.target && <span>Target: {scoreboard.target}</span>}
        </div>
      </div>

      {thisOverBalls.length > 0 && (
        <div className="this-over" aria-label="This over deliveries">
          <span className="this-over-label">This over:</span>
          <div className="this-over-chips">
            {thisOverBalls.map((b) => {
              const chip = formatChip(b);
              return (
                <span key={b.seq} className={`ball-badge ${chip.cls}`}>
                  {chip.label}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {currentInnings === 2 && i1 && (
        <p className="innings-prev">
          1st Innings: {i1.battingTeam} {i1.runs}/{i1.wickets} ({i1.overs} ov)
        </p>
      )}

      {scoreboard?.result && (
        <p className="match-result" role="status">
          {scoreboard.result}
        </p>
      )}

      {summary && summary.highlights?.length > 0 && (
        <div className="innings-summary" role="status">
          <strong>Innings {summary.innings} Highlights</strong>
          <ul>
            {summary.highlights.map((h, idx) => (
              <li key={idx}>{h}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
