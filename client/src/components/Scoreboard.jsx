export default function Scoreboard({ match, wsStatus, loading }) {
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

  return (
    <section className="card scoreboard" aria-label="Live scoreboard" aria-live="polite">
      <div className="scoreboard-top">
        <div>
          <span className="live-pill">LIVE • Cycle {currentCycle}</span>
          <h2 className="match-title">{match.title}</h2>
        </div>
        <span className={`ws-pill ws-${wsStatus}`}>
          {wsStatus === 'open' ? 'Connected' : wsStatus === 'connecting' ? 'Connecting...' : 'Reconnecting...'}
        </span>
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
    </section>
  );
}
