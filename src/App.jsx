import { useState } from 'react';
import Board from './components/Board.jsx';
import Result from './components/Result.jsx';
import PhotoScreen from './components/PhotoScreen.jsx';
import { saveBoard } from './game/storage.js';
import InstallHint from './components/InstallHint.jsx';

// Home screen: photo (reading the cards comes in phase 3) or manual board.
const ACTIONS = [
  { id: 'photo', title: 'צילום העיר', text: 'מצלמים את הקלפים המסודרים, והאפליקציה מזהה איזה קלף נמצא איפה.' },
  { id: 'manual', title: 'בנייה ידנית', text: 'מסדרים את הקלפים על לוח בטלפון, בלי צילום.' },
];

export default function App() {
  const [screen, setScreen] = useState('home');
  const [checked, setChecked] = useState(null); // layout sent to the result screen
  const [fromPhoto, setFromPhoto] = useState(false); // board holds a city read from a photo
  const [unsure, setUnsure] = useState([]); // cards from the photo still to check
  if (screen === 'result' && checked) return <Result layout={checked} onBack={() => setScreen('manual')} />;
  if (screen === 'photo') {
    const use = ({ layout, unsure: u }) => { saveBoard(layout); setUnsure(u); setFromPhoto(true); setScreen('manual'); };
    return <PhotoScreen onBack={() => setScreen('home')} onUse={use} />;
  }
  if (screen === 'manual') {
    return (
      <Board
        fromPhoto={fromPhoto}
        unsure={unsure}
        onUnsureChange={setUnsure}
        onBack={() => setScreen(fromPhoto ? 'photo' : 'home')}
        onCheck={(L) => { setChecked(L); setScreen('result'); }}
      />
    );
  }

  return (
    <main className="home">
      <header className="home-head">
        <MiniCity />
        <div>
          <h1>בניית עיר</h1>
          <p className="lead">בודקים אם העיר שבניתם עומדת בכל התנאים – ומה צריך לתקן.</p>
        </div>
      </header>

      <section className="actions" aria-label="מה עושים">
        {ACTIONS.map((a) => (
          <button key={a.id} className="action" type="button" disabled={!!a.phase} onClick={() => { setFromPhoto(false); setUnsure([]); setScreen(a.id); }}>
            <span className="action-title">{a.title}</span>
            <span className="action-text">{a.text}</span>
            {a.phase && <span className="tag">{a.phase}</span>}
          </button>
        ))}
      </section>

      <InstallHint />

      <footer className="foot">15 תנאים · 14 אתרים · פתרון אחד נכון</footer>
    </main>
  );
}

// Small picture of a city block: the main road on the west, tiles to the east.
function MiniCity() {
  const tiles = ['shop', 'home', 'learn', 'move', 'green', 'public', 'public', 'shop', 'sea'];
  return (
    <div className="mini" aria-hidden="true">
      <span className="mini-road" />
      <div className="mini-grid">
        {tiles.map((t, i) => <span key={i} className={`mini-tile k-${t}`} />)}
      </div>
    </div>
  );
}
