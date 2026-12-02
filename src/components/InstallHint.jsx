import { useEffect, useState } from 'react';

const KEY = 'install-hint-closed';
const closedBefore = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
const installed = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPadOS asks as a Mac

// "Add to home screen" tip, shown only in the browser (not once the app is installed).
// Android/Chrome offer their own install prompt, which the button opens; iPhone needs the Share menu.
export default function InstallHint() {
  const [prompt, setPrompt] = useState(null);
  const [hidden, setHidden] = useState(() => installed() || closedBefore());

  useEffect(() => {
    const onPrompt = (e) => { e.preventDefault(); setPrompt(e); };
    const onInstalled = () => setHidden(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (hidden || (!prompt && !isIOS())) return null;
  const close = () => { setHidden(true); try { localStorage.setItem(KEY, '1'); } catch { /* fine */ } };

  return (
    <aside className="install" aria-label="התקנה במסך הבית">
      <div>
        <strong>להוסיף למסך הבית?</strong>
        {prompt ? (
          <span> כך האפליקציה תיפתח כמו כל אפליקציה, גם בלי אינטרנט.</span>
        ) : (
          <span> בספארי: לוחצים על כפתור השיתוף <ShareIcon /> ואז על „הוספה למסך הבית”.</span>
        )}
      </div>
      <div className="install-actions">
        {prompt && (
          <button type="button" className="primary small" onClick={() => prompt.prompt().finally(() => setPrompt(null))}>
            התקנה
          </button>
        )}
        <button type="button" className="link-btn" onClick={close}>לא עכשיו</button>
      </div>
    </aside>
  );
}

function ShareIcon() {
  return (
    <svg className="share-icon" viewBox="0 0 20 20" width="16" height="16" aria-label="שיתוף" role="img">
      <path d="M10 2v11M6 6l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 9H4v9h12V9h-1" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}
