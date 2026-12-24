import { useState } from 'react';
import { apiRequest } from '../api';

const BUCKETS = ['0-5', '6-10', '11+'];

export default function PredictionsPanel({
  matchId,
  match,
  balls,
  token,
  predictions,
  leaderboard,
  onPredictionCreated,
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const currentInnings = match?.currentInnings || 1;
  const score = currentInnings === 1 ? match?.scoreboard?.innings1 : match?.scoreboard?.innings2;
  const legalBalls = score?.legalBalls || 0;
  const currentOver = Math.floor(legalBalls / 6) + 1;

  const over1Started = balls.some(
    (b) => b.cycle === match?.currentCycle && b.innings === currentInnings && b.over === 1
  );
  const nextOver = !over1Started && legalBalls === 0 ? 1 : currentOver + 1;
  const oversLimit = match?.oversLimit || 5;
  const canPredict = nextOver <= oversLimit;
  const ballsRemaining = nextOver === 1 ? 0 : 6 - (legalBalls % 6);

  const existingForNext = predictions.find(
    (p) =>
      p.cycle === match?.currentCycle &&
      p.innings === currentInnings &&
      p.over === nextOver
  );

  async function handlePredict(bucket) {
    if (!token) {
      setError('Please log in to submit a prediction.');
      return;
    }
    setError('');
    setStatusMsg('');
    setSubmitting(true);
    try {
      const data = await apiRequest(`/api/matches/${matchId}/predictions`, {
        method: 'POST',
        token,
        body: { innings: currentInnings, over: nextOver, bucket },
      });
      onPredictionCreated(data.prediction);
      setStatusMsg(`Predicted ${bucket} runs for Over ${nextOver}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="stack">
      <section className="card" aria-label="Over predictions">
        <h3>Predict Next Over</h3>
        {canPredict ? (
          <>
            <p className="muted">
              Innings {currentInnings} • Over {nextOver} (10 pts exact, 3 pts neighbouring)
            </p>
            <p className="lock-status">
              {existingForNext
                ? `Locked for Over ${nextOver}`
                : ballsRemaining > 0
                ? `Locks at first delivery of Over ${nextOver} (${ballsRemaining} ball${ballsRemaining === 1 ? '' : 's'} left)`
                : 'Open until first delivery of Over 1'}
            </p>
            <div className="bucket-grid">
              {BUCKETS.map((bucket) => (
                <button
                  key={bucket}
                  type="button"
                  className={`btn ${existingForNext?.bucket === bucket ? 'btn-primary' : 'btn-secondary'}`}
                  disabled={submitting || Boolean(existingForNext)}
                  onClick={() => handlePredict(bucket)}
                >
                  {bucket} runs
                </button>
              ))}
            </div>
            {existingForNext && (
              <p className="muted">
                Locked in: <strong>{existingForNext.bucket}</strong>
              </p>
            )}
          </>
        ) : (
          <p className="muted">Final over of the innings in progress — next window opens soon.</p>
        )}

        {statusMsg && (
          <p className="success-text" role="status">
            {statusMsg}
          </p>
        )}
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}

        {predictions.length > 0 && (
          <div className="my-predictions">
            <h4>Your Recent Predictions</h4>
            <ul className="compact-list">
              {predictions.slice(0, 5).map((p) => (
                <li key={p._id || `${p.cycle}-${p.innings}-${p.over}`}>
                  <span>
                    Inn {p.innings} Ov {p.over}: {p.bucket}
                  </span>
                  <span>
                    {p.scored ? `${p.actualRuns} runs (+${p.points} pts)` : 'Pending'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="card" aria-label="Leaderboard">
        <h3>Leaderboard</h3>
        {leaderboard.length === 0 ? (
          <p className="muted">No scored predictions yet.</p>
        ) : (
          <ol className="leaderboard-list">
            {leaderboard.map((row) => (
              <li key={row.userId} className="leaderboard-item">
                <span>
                  #{row.rank} {row.name}
                </span>
                <strong>{row.points} pts</strong>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
