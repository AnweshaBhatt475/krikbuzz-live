import { useState } from 'react';
import { apiRequest } from '../api';

const QUICK_QUESTIONS = [
  'What is the score?',
  'Who is the top scorer?',
  'Who is the best bowler?',
  'What happened in the last over?',
];

export default function AskPanel({ matchId }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function submitQuestion(qText) {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        body: { question: trimmed },
      });
      setAnswer(data.answer);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    submitQuestion(question);
  }

  return (
    <section className="card" aria-label="Ask the match">
      <h3>Ask the Match</h3>
      <p className="muted">Answers are grounded strictly in live stored match data.</p>

      <div className="chip-row">
        {QUICK_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            className="chip"
            onClick={() => {
              setQuestion(q);
              submitQuestion(q);
            }}
          >
            {q}
          </button>
        ))}
      </div>

      <form className="inline-form" onSubmit={handleSubmit}>
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about the match
        </label>
        <input
          id="ask-input"
          type="text"
          placeholder="Ask about score, wickets, top scorer, best bowler..."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button type="submit" className="btn btn-primary" disabled={loading || !question.trim()}>
          {loading ? 'Asking...' : 'Ask'}
        </button>
      </form>

      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {answer && (
        <div className="ask-answer" role="status">
          <strong>Answer:</strong> {answer}
        </div>
      )}
    </section>
  );
}
