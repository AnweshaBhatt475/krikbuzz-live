import { useEffect, useState } from 'react';
import { apiRequest } from '../api';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function PushButton({ matchId }) {
  const supported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  const [publicKey, setPublicKey] = useState(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supported) return;
    apiRequest('/api/push/vapid-public-key')
      .then((d) => setPublicKey(d.publicKey || null))
      .catch(() => {});
  }, [supported]);

  if (!supported || !publicKey) {
    return null;
  }

  async function handleEnable() {
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return;
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
      await apiRequest('/api/push/subscribe', {
        method: 'POST',
        body: { subscription: sub.toJSON(), matchId },
      });
      setSubscribed(true);
    } catch {
      // Ignore user cancellation or browser push errors
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      onClick={handleEnable}
      disabled={busy || subscribed}
    >
      {subscribed ? 'Wicket Alerts On' : busy ? 'Enabling...' : 'Wicket Alerts'}
    </button>
  );
}
