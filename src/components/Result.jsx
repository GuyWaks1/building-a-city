import { useMemo, useState } from 'react';
import { scoreLayout } from '../game/score.js';
import { ANSWER } from '../game/answer.js';
import { viewBounds } from '../game/board.js';
import CityGrid from './CityGrid.jsx';

// The check: score, the clues that don't hold, and (on request) a comparison with the answer.
export default function Result({ layout, onBack }) {
  const s = useMemo(() => scoreLayout(layout), [layout]);
  const [compare, setCompare] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const failed = s.clues.filter((c) => !c.ok);
  const right = new Set(s.correct);

  return (
    <main className="screen">
      <header className="bar">
        <button type="button" className="back" onClick={onBack} aria-label="חזרה ללוח">→</button>
        <h1 className="bar-title">תוצאה</h1>
      </header>

      <section className={'score' + (s.exact ? ' win' : '')} aria-live="polite">
        <div className="score-num"><bdi>{s.passed}/{s.total}</bdi></div>
        <div>
          <div className="score-title">{s.exact ? 'כל הכבוד! זו העיר הנכונה' : headline(failed.length)}</div>
          <div className="score-sub">{s.passed} מתוך {s.total} תנאים מתקיימים</div>
          <div className="score-sub">{s.correct.length} מתוך 14 קלפים במקום הנכון</div>
        </div>
      </section>

      {failed.length > 0 && (
        <section className="clue-list">
          <h2>תנאים שלא מתקיימים</h2>
          <ol>
            {failed.map((c) => (
              <li key={c.n} className="clue bad">
                <span className="clue-n">{c.n === 0 ? 'הערה' : c.n}</span>
                <span>{c.text}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {!s.exact && (
        <section className="compare">
          <button type="button" className="toggle" aria-expanded={compare} onClick={() => setCompare(!compare)}>
            {compare ? 'הסתרת ההשוואה' : 'השוואה לפתרון: אילו קלפים לא במקום?'}
          </button>
          {compare && (
            <>
              <p className="hint">ירוק – במקום הנכון. אדום – צריך לזוז.</p>
              <CityGrid layout={layout} mark={(id) => (right.has(id) ? 'right' : 'wrong')} label="העיר שלכם" small />
              <button type="button" className="toggle" aria-expanded={showAnswer} onClick={() => setShowAnswer(!showAnswer)}>
                {showAnswer ? 'הסתרת הפתרון' : 'הצגת הפתרון המלא'}
              </button>
              {showAnswer && <CityGrid layout={ANSWER} view={viewBounds(ANSWER)} label="הפתרון" small />}
            </>
          )}
        </section>
      )}

      <details className="clue-list passed">
        <summary>תנאים שמתקיימים ({s.passed})</summary>
        <ol>
          {s.clues.filter((c) => c.ok).map((c) => (
            <li key={c.n} className="clue good">
              <span className="clue-n">{c.n === 0 ? 'הערה' : c.n}</span>
              <span>{c.text}</span>
            </li>
          ))}
        </ol>
      </details>

      <footer className="board-foot">
        <button type="button" className="primary" onClick={onBack}>חזרה ללוח</button>
      </footer>
    </main>
  );
}

function headline(n) {
  if (n === 1) return 'כמעט! נשאר תנאי אחד';
  if (n <= 3) return `קרוב! עוד ${n} תנאים`;
  return `עוד ${n} תנאים לא מתקיימים`;
}
