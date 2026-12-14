import { useMemo, useState } from 'react';
import { scoreLayout } from '../game/score.js';
import { ANSWERS, BEST_INDEX, BEST_STEPS } from '../game/answer.js';
import { viewBounds } from '../game/board.js';
import { bounds } from '../game/rules.js';
import CityGrid from './CityGrid.jsx';

// The check: score, the clues that don't hold, and (on request) a comparison with the nearest
// correct city. The clues allow several cities; after a win the player can see all of them.
// Among the correct cities one is the best (the sheet's extra task: the shortest walk from the
// park to the beach). A correct city that isn't the best is a "good city" and gets a hint.
export default function Result({ layout, onBack }) {
  const s = useMemo(() => scoreLayout(layout), [layout]);
  const [compare, setCompare] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const failed = s.clues.filter((c) => !c.ok);
  const right = new Set(s.correct);

  return (
    <main className="screen">
      <header className="bar">
        <button type="button" className="back" onClick={onBack} aria-label="חזרה ללוח">→</button>
        <h1 className="bar-title">תוצאה</h1>
      </header>

      <section className={'score' + (s.best ? ' win' : s.exact ? ' good' : '')} aria-live="polite">
        <div className="score-num"><bdi>{s.passed}/{s.total}</bdi></div>
        <div>
          <div className="score-title">{s.best ? 'העיר הטובה ביותר!' : s.exact ? 'עיר טובה! העיר עומדת בכל התנאים' : headline(failed.length)}</div>
          <div className="score-sub">{s.passed} מתוך {s.total} תנאים מתקיימים</div>
          {s.best ? (
            <div className="score-sub">העיר עומדת בכל התנאים, והדרך מהפארק לחוף הים היא הקצרה ביותר – {BEST_STEPS} צעדים</div>
          ) : s.exact ? (
            <div className="score-sub">אבל זו לא העיר הטובה ביותר: אצלכם הדרך מהפארק לחוף הים היא {s.steps} צעדים – יש עיר שבה היא קצרה יותר.</div>
          ) : (
            <div className="score-sub">{s.correct.length} מתוך 14 קלפים במקום, לפי הפתרון הקרוב ביותר</div>
          )}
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
            {compare ? 'הסתרת ההשוואה' : 'השוואה לפתרון הקרוב: אילו קלפים לא במקום?'}
          </button>
          {compare && (
            <>
              <p className="hint">ירוק – במקום הנכון. אדום – צריך לזוז.</p>
              <CityGrid layout={layout} mark={(id) => (right.has(id) ? 'right' : 'wrong')} label="העיר שלכם" small />
              <button type="button" className="toggle" aria-expanded={showAnswer} onClick={() => setShowAnswer(!showAnswer)}>
                {showAnswer ? 'הסתרת הפתרון' : 'הצגת הפתרון הקרוב'}
              </button>
              {showAnswer && <CityGrid layout={s.answer} view={viewBounds(s.answer)} label="הפתרון הקרוב" small />}
            </>
          )}
        </section>
      )}

      {s.exact && (
        <section className="compare">
          <button type="button" className="toggle" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
            {showAll ? 'הסתרת הפתרונות' : `הצגת כל ${ANSWERS.length} הערים האפשריות`}
          </button>
          {showAll && (
            <ol className="answers">
              {ANSWERS.map((a, i) => (
                <li key={i} className={i === s.index ? 'mine' : undefined}>
                  <span className="answers-title">
                    {`פתרון ${i + 1}`}
                    {i === s.index && ' – העיר שלכם'}
                    {s.best && i === BEST_INDEX && ' – העיר הטובה ביותר'}
                  </span>
                  <CityGrid layout={a} view={bounds(a)} label={`פתרון ${i + 1}`} small />
                </li>
              ))}
            </ol>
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
