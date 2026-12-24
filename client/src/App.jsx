import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest, getWsUrl } from './api';
import AuthBar from './components/AuthBar';
import PushButton from './components/PushButton';
import Scoreboard from './components/Scoreboard';
import BallFeed from './components/BallFeed';
import PredictionsPanel from './components/PredictionsPanel';
import ChatPanel from './components/ChatPanel';
import AskPanel from './components/AskPanel';

const MATCH_ID = 'demo';
const TABS = [
  { id: 'feed', label: 'Live Feed' },
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask AI' },
];

function loadStoredAuth() {
  try {
    const token = localStorage.getItem('krikbuzz_token') || '';
    const rawUser = localStorage.getItem('krikbuzz_user');
    const user = rawUser ? JSON.parse(rawUser) : null;
    return { token, user };
  } catch {
    return { token: '', user: null };
  }
}

export default function App() {
  const initialAuth = loadStoredAuth();
  const [token, setToken] = useState(initialAuth.token);
  const [user, setUser] = useState(initialAuth.user);

  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [predictions, setPredictions] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);

  const [activeTab, setActiveTab] = useState('feed');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [wsStatus, setWsStatus] = useState('connecting');
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [summary, setSummary] = useState(null);

  const lastSeqRef = useRef(0);
  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const retryCountRef = useRef(0);

  function handleAuth(newToken, newUser) {
    setToken(newToken);
    setUser(newUser);
    localStorage.setItem('krikbuzz_token', newToken);
    localStorage.setItem('krikbuzz_user', JSON.stringify(newUser));
  }

  function handleLogout() {
    setToken('');
    setUser(null);
    setPredictions([]);
    localStorage.removeItem('krikbuzz_token');
    localStorage.removeItem('krikbuzz_user');
  }

  const applyBallToMatch = useCallback((ball) => {
    setMatch((prev) => {
      if (!prev) return prev;
      const inningsKey = ball.innings === 1 ? 'innings1' : 'innings2';
      const nextTarget =
        ball.innings === 1 && prev.currentInnings === 1
          ? prev.scoreboard.target
          : prev.scoreboard.target;
      return {
        ...prev,
        currentCycle: ball.cycle,
        currentInnings: ball.innings,
        lastSeq: Math.max(prev.lastSeq || 0, ball.seq),
        scoreboard: {
          ...prev.scoreboard,
          target: ball.innings === 2 && !nextTarget ? (prev.scoreboard.innings1?.runs || 0) + 1 : nextTarget,
          [inningsKey]: {
            ...prev.scoreboard[inningsKey],
            runs: ball.totalRuns,
            wickets: ball.totalWickets,
            legalBalls: ball.legalBalls,
            overs: ball.overs,
            runRate: ball.runRate,
          },
        },
      };
    });
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (match) {
      localStorage.setItem('krikbuzz_offline_match', JSON.stringify(match));
    }
  }, [match]);

  useEffect(() => {
    if (balls.length > 0) {
      localStorage.setItem('krikbuzz_offline_balls', JSON.stringify(balls.slice(-30)));
    }
  }, [balls]);

  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      setLoading(true);
      setError('');
      try {
        const [matchesRes, ballsRes, lbRes, chatRes] = await Promise.all([
          apiRequest('/api/matches'),
          apiRequest(`/api/matches/${MATCH_ID}/balls?since=0`),
          apiRequest(`/api/matches/${MATCH_ID}/leaderboard`),
          apiRequest(`/api/matches/${MATCH_ID}/chat`),
        ]);

        if (cancelled) return;

        const demo = (matchesRes.matches || []).find((m) => m.matchId === MATCH_ID) || null;
        setMatch(demo);

        const initialBalls = ballsRes.balls || [];
        setBalls(initialBalls.slice(-60));
        const maxSeq = initialBalls.reduce((max, b) => Math.max(max, b.seq), demo?.lastSeq || 0);
        lastSeqRef.current = maxSeq;

        setLeaderboard(lbRes.leaderboard || []);
        setChatMessages(chatRes.messages || []);
      } catch (err) {
        if (!cancelled) {
          try {
            const cachedMatch = localStorage.getItem('krikbuzz_offline_match');
            const cachedBalls = localStorage.getItem('krikbuzz_offline_balls');
            if (cachedMatch) setMatch(JSON.parse(cachedMatch));
            if (cachedBalls) setBalls(JSON.parse(cachedBalls));
          } catch {
            // ignore cache parse errors
          }
          setError(err.message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    apiRequest(`/api/matches/${MATCH_ID}/predictions`, { token })
      .then((data) => {
        if (!cancelled) setPredictions(data.predictions || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (loading) return;
    let unmounted = false;

    function connect() {
      if (unmounted) return;
      setWsStatus('connecting');
      const ws = new WebSocket(getWsUrl(MATCH_ID, lastSeqRef.current));
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) return;
        retryCountRef.current = 0;
        setWsStatus('open');
      };

      ws.onmessage = (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'ball') {
          if (msg.seq > lastSeqRef.current) {
            lastSeqRef.current = msg.seq;
          }
          setBalls((prev) => {
            if (prev.some((b) => b.seq === msg.seq)) return prev;
            const next = [...prev, msg];
            return next.slice(-60);
          });
          applyBallToMatch(msg);
        } else if (msg.type === 'commentary') {
          setBalls((prev) =>
            prev.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b))
          );
        } else if (msg.type === 'leaderboard') {
          setLeaderboard(msg.leaderboard || []);
          if (token) {
            apiRequest(`/api/matches/${MATCH_ID}/predictions`, { token })
              .then((data) => setPredictions(data.predictions || []))
              .catch(() => {});
          }
        } else if (msg.type === 'chat' && msg.message) {
          setChatMessages((prev) => {
            if (prev.some((m) => m.id === msg.message.id)) return prev;
            return [...prev, msg.message].slice(-50);
          });
        } else if (msg.type === 'innings_summary') {
          setSummary({ innings: msg.innings, highlights: msg.highlights || [] });
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        setWsStatus('reconnecting');
        const delay = Math.min(10000, 1000 * 2 ** retryCountRef.current);
        retryCountRef.current += 1;
        reconnectTimerRef.current = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [loading, applyBallToMatch, token]);

  function handleTabKeyDown(e, index) {
    if (e.key === 'ArrowRight') {
      const next = TABS[(index + 1) % TABS.length];
      setActiveTab(next.id);
    } else if (e.key === 'ArrowLeft') {
      const prev = TABS[(index - 1 + TABS.length) % TABS.length];
      setActiveTab(prev.id);
    }
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-dot" aria-hidden="true" />
          <h1>Krikbuzz Live</h1>
        </div>
        <div className="header-actions">
          <PushButton matchId={MATCH_ID} />
          <AuthBar user={user} onAuth={handleAuth} onLogout={handleLogout} />
        </div>
      </header>

      <main className="main-content">
        <Scoreboard
          match={match}
          balls={balls}
          wsStatus={wsStatus}
          isOffline={isOffline}
          loading={loading}
          summary={summary}
        />

        <nav className="tab-bar" role="tablist" aria-label="Match sections">
          {TABS.map((tab, idx) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={activeTab === tab.id}
              aria-controls={`panel-${tab.id}`}
              className={`tab-btn ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <div
          id={`panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
          className="tab-panel"
        >
          {activeTab === 'feed' && <BallFeed balls={balls} loading={loading} error={error} />}
          {activeTab === 'predict' && (
            <PredictionsPanel
              matchId={MATCH_ID}
              match={match}
              balls={balls}
              token={token}
              predictions={predictions}
              leaderboard={leaderboard}
              onPredictionCreated={(pred) => setPredictions((prev) => [pred, ...prev])}
            />
          )}
          {activeTab === 'chat' && (
            <ChatPanel matchId={MATCH_ID} token={token} messages={chatMessages} loading={loading} />
          )}
          {activeTab === 'ask' && <AskPanel matchId={MATCH_ID} />}
        </div>
      </main>
    </div>
  );
}
