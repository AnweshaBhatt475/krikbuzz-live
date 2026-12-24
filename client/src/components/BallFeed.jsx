function getBallBadge(ball) {
  if (ball.isWicket) return { label: 'W', cls: 'badge-wicket' };
  if (ball.extraType === 'wide') return { label: `${ball.runs}WD`, cls: 'badge-extra' };
  if (ball.extraType === 'noball') return { label: `${ball.runs}NB`, cls: 'badge-extra' };
  if (ball.batterRuns === 6) return { label: '6', cls: 'badge-six' };
  if (ball.batterRuns === 4) return { label: '4', cls: 'badge-four' };
  return { label: String(ball.runs), cls: 'badge-run' };
}

export default function BallFeed({ balls, loading, error }) {
  if (loading && balls.length === 0) {
    return (
      <section className="card" aria-label="Ball by ball feed">
        <h3>Ball-by-Ball</h3>
        <p className="muted">Loading deliveries...</p>
      </section>
    );
  }

  if (error && balls.length === 0) {
    return (
      <section className="card" aria-label="Ball by ball feed">
        <h3>Ball-by-Ball</h3>
        <p className="error-text" role="alert">
          {error}
        </p>
      </section>
    );
  }

  const ordered = [...balls].sort((a, b) => b.seq - a.seq);

  return (
    <section className="card" aria-label="Ball by ball feed">
      <h3>Ball-by-Ball</h3>
      {ordered.length === 0 ? (
        <p className="muted">Waiting for the first delivery...</p>
      ) : (
        <ul className="ball-list">
          {ordered.map((ball) => {
            const badge = getBallBadge(ball);
            const highlightClass = ball.isWicket
              ? 'ball-item-wicket'
              : ball.batterRuns === 4 || ball.batterRuns === 6
              ? 'ball-item-boundary'
              : '';
            return (
              <li key={ball.seq} className={`ball-item ${highlightClass}`}>
                <div className="ball-row">
                  <span className="ball-over">
                    Inn {ball.innings} • {ball.over - 1}.{ball.ballInOver}
                  </span>
                  <span className={`ball-badge ${badge.cls}`}>{badge.label}</span>
                  <span className="ball-players">
                    {ball.bowler} to {ball.batter}
                  </span>
                  <span className="ball-seq">#{ball.seq}</span>
                </div>
                {ball.commentary && <p className="ball-commentary">{ball.commentary}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
