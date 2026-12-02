import { useEffect, useState } from 'react';
import { TILES } from '../game/rules.js';
import { TILE_IDS, TILE_INFO, tileAt, placeCard, clearCell, cleanLayout } from '../game/board.js';
import { isComplete } from '../game/score.js';
import CityGrid from './CityGrid.jsx';
import { cardImage } from '../game/cards.js';

const STORE = 'board-v1';
function loadLayout() {
  try { return cleanLayout(JSON.parse(localStorage.getItem(STORE))); } catch { return {}; }
}
function saveLayout(L) {
  try { localStorage.setItem(STORE, JSON.stringify(L)); } catch { /* private mode: board just isn't kept */ }
}

// Manual board: tap a square, pick a card. The grid grows so there is always a free square around
// the city; the main road runs along the west (left) side, north is up.
export default function Board({ onBack, onCheck }) {
  const [layout, setLayout] = useState(loadLayout);
  const [cell, setCell] = useState(null); // square being edited
  useEffect(() => saveLayout(layout), [layout]);

  const placed = Object.keys(layout).length;

  const choose = (id) => { setLayout((L) => placeCard(L, id, cell)); setCell(null); };
  const clear = () => { setLayout((L) => clearCell(L, cell)); setCell(null); };
  const reset = () => { if (confirm('לנקות את כל הלוח?')) setLayout({}); };

  return (
    <main className="screen">
      <header className="bar">
        <button type="button" className="back" onClick={onBack} aria-label="חזרה למסך הבית">→</button>
        <h1 className="bar-title">בנייה ידנית</h1>
        <span className="count" aria-live="polite">{placed}/14</span>
      </header>

      <p className="hint">לוחצים על משבצת ובוחרים קלף. למעלה זה צפון.</p>

      <CityGrid layout={layout} onCell={setCell} />

      <footer className="board-foot">
        <button type="button" className="primary" disabled={!isComplete(layout)} onClick={() => onCheck(layout)}>
          בדיקת העיר
        </button>
        {!isComplete(layout) && <p className="foot-note">{14 - placed === 1 ? 'חסר עוד קלף אחד' : `חסרים עוד ${14 - placed} קלפים`}</p>}
        <button type="button" className="link-btn" onClick={reset} disabled={!placed}>ניקוי הלוח</button>
      </footer>

      {cell && (
        <Picker
          current={tileAt(layout, cell)}
          layout={layout}
          onChoose={choose}
          onClear={clear}
          onClose={() => setCell(null)}
        />
      )}
    </main>
  );
}

function Picker({ current, layout, onChoose, onClear, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="בחירת קלף" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{current ? TILES[current] : 'איזה קלף כאן?'}</h2>
          <button type="button" className="link-btn" onClick={onClose}>סגירה</button>
        </div>
        {current && <button type="button" className="clear-btn" onClick={onClear}>הוצאת הקלף מהמשבצת</button>}
        <ul className="cards">
          {TILE_IDS.filter((id) => id !== current).map((id) => (
            <li key={id}>
              <button type="button" className={`card k-${TILE_INFO[id].kind}`} onClick={() => onChoose(id)}>
                <img className="card-img" src={cardImage(id)} alt="" />
                <span className="card-name">{TILES[id]}</span>
                {layout[id] && <span className="on-board">{current ? 'החלפה' : 'הזזה'}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
