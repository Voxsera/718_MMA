import { useEffect, useState } from 'react';
import { useAuth } from '../auth.jsx';

// Shown on the website to signed-in members: "Get the 718 MMA app" (a web app added to the home screen).
// Android / desktop Chrome get the real install button; iPhone gets the Share → Add to Home Screen steps.
const DISMISS_KEY = 'app_prompt_dismissed_at';
const DISMISS_DAYS = 7;

const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

export default function AppInstallPrompt() {
  const { user } = useAuth();
  const [deferred, setDeferred] = useState(null);
  const [open, setOpen] = useState(false);
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const mobile = ios || /android|mobile/i.test(navigator.userAgent);

  useEffect(() => {
    if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    const onPrompt = (e) => { e.preventDefault(); setDeferred(e); };
    const onInstalled = () => { setOpen(false); setDeferred(null); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  }, []);

  useEffect(() => {
    if (!user || isStandalone()) return undefined;
    if (!mobile && !deferred) return undefined; // desktop without install support: don't nag
    let last = 0;
    try { last = Number(localStorage.getItem(DISMISS_KEY)) || 0; } catch { /* private mode */ }
    if (Date.now() - last < DISMISS_DAYS * 86400000) return undefined;
    const t = setTimeout(() => setOpen(true), 3500); // after the intro splash
    return () => clearTimeout(t);
  }, [user, deferred, mobile]);

  if (!open) return null;
  const close = () => { setOpen(false); try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* ignore */ } };
  const install = async () => {
    if (!deferred) { window.location.href = '/app'; return; }
    deferred.prompt();
    const { outcome } = await deferred.userChoice;
    setDeferred(null);
    if (outcome === 'accepted') setOpen(false); else close();
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="app-prompt-title" onClick={(e) => { if (e.target === e.currentTarget) close(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,.72)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: 16 }}>
      <div style={{ width: '100%', maxWidth: 420, background: '#0d0d0d', border: '1px solid #222', borderTop: '3px solid #e8112d', borderRadius: 14, padding: '22px 22px 18px', color: '#fff', fontFamily: 'var(--body, Inter, sans-serif)', marginBottom: 'env(safe-area-inset-bottom)' }}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <img src="/app-icons/icon-192.png" alt="" width="56" height="56" style={{ borderRadius: 12, flex: 'none' }} />
          <div>
            <h3 id="app-prompt-title" style={{ fontFamily: 'var(--display, Anton, sans-serif)', fontSize: 24, letterSpacing: 1, textTransform: 'uppercase', margin: 0, lineHeight: 1.1 }}>
              Get the <span style={{ color: '#e8112d' }}>718 App</span>
            </h3>
            <p style={{ margin: '4px 0 0', color: '#9a9a9a', fontSize: 14 }}>Points, leaderboard, meal scan and Coach 718. No app store needed.</p>
          </div>
        </div>
        {ios && !deferred ? (
          <ol style={{ margin: '16px 0 4px', paddingLeft: 20, color: '#ccc', fontSize: 14, lineHeight: 1.8 }}>
            <li>Open this site in <b style={{ color: '#fff' }}>Safari</b></li>
            <li>Tap the <b style={{ color: '#fff' }}>Share</b> button (square with an arrow)</li>
            <li>Choose <b style={{ color: '#fff' }}>Add to Home Screen</b></li>
          </ol>
        ) : null}
        <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
          <button type="button" onClick={close}
            style={{ flex: 1, padding: '13px 0', background: 'transparent', color: '#ccc', border: '1px solid #333', borderRadius: 8, fontWeight: 700, cursor: 'pointer' }}>Later</button>
          <button type="button" onClick={install}
            style={{ flex: 1.4, padding: '13px 0', background: '#e8112d', color: '#fff', border: 0, borderRadius: 8, fontWeight: 800, letterSpacing: 1, textTransform: 'uppercase', cursor: 'pointer' }}>
            {deferred ? 'Install app' : 'Open app'}
          </button>
        </div>
      </div>
    </div>
  );
}
