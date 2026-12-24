import { useState } from 'react';
import { apiRequest } from '../api';

export default function ChatPanel({ matchId, token, messages, loading }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  async function handleSend(e) {
    e.preventDefault();
    if (!token) {
      setError('Log in to join the fan chat.');
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setError('');
    setSending(true);
    try {
      await apiRequest(`/api/matches/${matchId}/chat`, {
        method: 'POST',
        token,
        body: { text: trimmed },
      });
      setText('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card chat-panel" aria-label="Fan chat">
      <h3>Fan Chat</h3>
      {loading && messages.length === 0 ? (
        <p className="muted">Loading chat...</p>
      ) : messages.length === 0 ? (
        <p className="muted">No messages yet. Start the conversation!</p>
      ) : (
        <ul className="chat-list">
          {messages.map((m) => (
            <li key={m.id} className="chat-item">
              <strong>{m.userName}:</strong> <span>{m.text}</span>
            </li>
          ))}
        </ul>
      )}

      <form className="inline-form" onSubmit={handleSend}>
        <label htmlFor="chat-input" className="sr-only">
          Chat message
        </label>
        <input
          id="chat-input"
          type="text"
          placeholder={token ? 'Say something to the crowd...' : 'Log in to chat'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          disabled={sending}
        />
        <button type="submit" className="btn btn-primary" disabled={sending || !text.trim()}>
          {sending ? 'Sending...' : 'Send'}
        </button>
      </form>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
