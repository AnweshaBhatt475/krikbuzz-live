import { useState } from 'react';
import { apiRequest } from '../api';

export default function AuthBar({ user, onAuth, onLogout }) {
  const [mode, setMode] = useState('login');
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (user) {
    return (
      <div className="auth-bar">
        <span className="auth-user">
          {user.name} <span className="badge">{user.role}</span>
        </span>
        <button type="button" className="btn btn-secondary" onClick={onLogout}>
          Log out
        </button>
      </div>
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const path = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const body = mode === 'login' ? { email, password } : { email, password, name };
      const data = await apiRequest(path, { method: 'POST', body });
      onAuth(data.token, data.user);
      setOpen(false);
      setPassword('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-wrapper">
      {!open ? (
        <div className="auth-bar">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setMode('login');
              setOpen(true);
            }}
          >
            Log in
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setMode('signup');
              setOpen(true);
            }}
          >
            Sign up
          </button>
        </div>
      ) : (
        <form className="auth-form card" onSubmit={handleSubmit} aria-label="Authentication form">
          <div className="auth-form-header">
            <strong>{mode === 'login' ? 'Log in' : 'Create account'}</strong>
            <button
              type="button"
              className="btn-link"
              onClick={() => setOpen(false)}
              aria-label="Close authentication form"
            >
              Close
            </button>
          </div>
          {mode === 'signup' && (
            <div className="field">
              <label htmlFor="auth-name">Name</label>
              <input
                id="auth-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                autoComplete="name"
              />
            </div>
          )}
          <div className="field">
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>
          <div className="field">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
          </div>
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          <div className="auth-actions">
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Please wait...' : mode === 'login' ? 'Log in' : 'Sign up'}
            </button>
            <button
              type="button"
              className="btn-link"
              onClick={() => {
                setMode(mode === 'login' ? 'signup' : 'login');
                setError('');
              }}
            >
              {mode === 'login' ? 'Need an account? Sign up' : 'Have an account? Log in'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
