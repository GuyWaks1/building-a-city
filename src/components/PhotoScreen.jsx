import { useEffect, useRef, useState } from 'react';
import { readPhoto } from '../vision/read.js';
import { mergeReadings } from '../vision/merge.js';
import { loadImageData, loadTemplates, drawDetection } from '../vision/image.js';
import { ROAD } from '../vision/grid.js';
import { loadCardModel, readWithModel } from '../vision/cardModel.js';

// share of a card washed out by glare that counts as "shiny" (see shine in vision/read.js)
const SHINY = 0.15;

// Reads the cards in a photo once it is chosen: null while reading, then { image, result, ms, by } or
// { error }. The card model names the cards (by: 'model'); if it can't be loaded, the picture search
// alone does (by: 'search'). The photo's object URL is freed when it changes or the screen closes.
function useReading(photo) {
  const [found, setFound] = useState(null);
  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);
  useEffect(() => {
    setFound(null);
    if (!photo) return;
    let live = true;
    Promise.all([loadImageData(photo.url), loadTemplates()])
      .then(([{ image }, templates]) => new Promise((done) => setTimeout(async () => {
        const t = performance.now();
        let result, by = 'model';
        try {
          result = await readWithModel(image, templates);
        } catch {
          result = readPhoto(image, templates);
          by = 'search';
        }
        done({ image, result, by, ms: Math.round(performance.now() - t) });
      }, 30)))
      .then((f) => live && setFound(f))
      .catch(() => live && setFound({ error: true }));
    return () => { live = false; };
  }, [photo]);
  return found;
}

// a chosen file -> setPhoto({ url, width, height })
const fileHandler = (setPhoto) => (e) => {
  const file = e.target.files?.[0];
  e.target.value = ''; // so picking the same file again still fires
  if (!file) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => setPhoto({ url, width: img.naturalWidth, height: img.naturalHeight });
  img.onerror = () => { URL.revokeObjectURL(url); alert('לא הצלחנו לפתוח את התמונה. נסו תמונה אחרת.'); };
  img.src = url;
};

// Take a photo of the arranged cards (or pick one from the gallery). The app finds the cards,
// recognises each one and shows its name on the photo, then puts the city on the board to check.
// When light shines off some cards, a second photo from a little to the side can be added: the
// glare moves, and the two readings are joined (vision/merge.js).
export default function PhotoScreen({ onBack, onUse }) {
  const [photo, setPhoto] = useState(null); // { url, width, height }
  const [second, setSecond] = useState(null); // the same, for the photo from the side
  // start downloading the card model while the photo is being taken
  useEffect(() => { loadCardModel().catch(() => {}); }, []);
  const found = useReading(photo);
  const found2 = useReading(second);
  const [showMask, setShowMask] = useState(false);
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);
  const secondRef = useRef(null);
  const canvasRef = useRef(null);
  const canvas2Ref = useRef(null);

  useEffect(() => {
    if (found?.result && canvasRef.current) drawDetection(canvasRef.current, found.image, found.result, { showMask });
  }, [found, showMask]);
  useEffect(() => {
    if (found2?.result && canvas2Ref.current) drawDetection(canvas2Ref.current, found2.image, found2.result, { showMask });
  }, [found2, showMask]);

  // a new first photo starts over
  const onFile = fileHandler((p) => { setSecond(null); setPhoto(p); });
  const onSecond = fileHandler(setSecond);
  // both photos read: the joined board (null when they don't line up)
  const merged = found?.result && found2?.result ? mergeReadings(found.result, found2.result) : null;
  const board = merged ?? found?.result?.placed;

  // the city's cards that were recognised (the main-road card and things that aren't cards don't count)
  const city = found?.result?.recognized.filter((c) => c.id && c.id !== ROAD) ?? [];
  const n = city.length;
  const guessed = city.filter((c) => c.guess).length;
  const unsure = city.filter((c) => !c.sure && !c.guess).length;
  // cards it couldn't read clearly because light shines off them: worth a photo from another angle
  const shiny = city.filter((c) => !c.sure && (c.shine ?? 0) >= SHINY).length;
  const canUse = Object.keys(board?.layout ?? {}).length > 0;
  const inMerged = merged ? Object.keys(merged.layout).length : 0;

  return (
    <main className="screen">
      <header className="bar">
        <button type="button" className="back" onClick={onBack} aria-label="חזרה למסך הבית">→</button>
        <h1 className="bar-title">צילום העיר</h1>
      </header>

      {!photo && (
        <section className="tips">
          <h2>איך מצלמים</h2>
          <ul>
            <li>מצלמים מלמעלה, כשהטלפון מקביל לרצפה או לשולחן, והעיר ממלאת את רוב התמונה.</li>
            <li>הצפון של העיר – בחלק העליון של התמונה.</li>
            <li>בלי ברק לבן של אור על הקלפים: אם רואים השתקפות, משנים מעט את הזווית.</li>
            <li>רק הקלפים בתמונה: דף ההוראות, נעליים וחפצים – מחוץ לתמונה. את קלף הכביש הראשי אפשר להשאיר.</li>
          </ul>
        </section>
      )}

      {photo && (
        <figure className="photo">
          {found?.result ? (
            <canvas ref={canvasRef} className="photo-canvas" role="img" aria-label={`התמונה עם ${n} קלפים מסומנים`} />
          ) : (
            <img src={photo.url} alt="התמונה שצילמתם" />
          )}
          <figcaption aria-live="polite">
            {!found && 'מזהים את הקלפים…'}
            {found?.error && 'לא הצלחנו לקרוא את התמונה. נסו לצלם שוב.'}
            {found?.result && (
              <>
                <strong className={n === 14 ? 'ok' : 'warn'}>
                  {n === 14 ? 'נמצאו כל 14 הקלפים' : n === 0 ? 'לא נמצאו קלפים' : `נמצאו ${n} קלפים מתוך 14`}
                </strong>
                {n !== 14 && <span> – אם כל הקלפים בתמונה, כדאי לצלם שוב: מלמעלה ובלי השתקפויות. את החסרים אפשר גם להוסיף בלוח.</span>}
                {n > 0 && !unsure && !guessed && <span> · כל הקלפים זוהו בביטחון</span>}
                {unsure > 0 && <span> · {unsure === 1 ? 'קלף אחד מסומן בכתום – כדאי לבדוק אותו' : `${unsure} קלפים מסומנים בכתום – כדאי לבדוק אותם`}</span>}
                {guessed > 0 && <span> · {guessed === 1 ? 'קלף אחד הוא ניחוש (מסגרת מקווקוות וסימן שאלה) – כדאי לבדוק אותו' : `${guessed} קלפים הם ניחוש (מסגרת מקווקוות וסימן שאלה) – כדאי לבדוק אותם`}</span>}
                <span className="tech"> <bdi>({found.ms} ms{found.by === 'search' ? ', בלי המודל' : ''})</bdi></span>
              </>
            )}
          </figcaption>
          {shiny >= 2 && !second && (
            <div className="shine-tip" role="note">
              <p>
                <strong>יש ברק של אור על כמה קלפים</strong>, ולכן קשה לזהות אותם. אפשר להוסיף תמונה
                שנייה, מצולמת מעט מהצד: הברק זז, והאפליקציה תשלב את שתי התמונות. אפשר גם לכבות את האור
                שמעל העיר ולצלם מחדש, או לתקן את הקלפים המסומנים בכתום בלוח.
              </p>
              <button type="button" className="primary" onClick={() => secondRef.current.click()}>צילום נוסף מהצד</button>
            </div>
          )}
          {second && (
            <>
              {found2?.result ? (
                <canvas ref={canvas2Ref} className="photo-canvas" role="img" aria-label="התמונה השנייה עם הקלפים מסומנים" />
              ) : (
                <img src={second.url} alt="התמונה השנייה" />
              )}
              <p className={merged ? 'merge-note' : 'shine-tip'} role="status" aria-live="polite">
                {!found2 && 'מזהים את הקלפים בתמונה השנייה…'}
                {found2?.error && 'לא הצלחנו לקרוא את התמונה השנייה. נסו לצלם שוב.'}
                {found2?.result && merged && (
                  <>
                    <strong>שולבו 2 התמונות</strong> · {inMerged === 14 ? 'נמצאו כל 14 הקלפים' : `נמצאו ${inMerged} קלפים מתוך 14`}
                    {merged.unsure.length > 0 && ` · ${merged.unsure.length === 1 ? 'קלף אחד לבדיקה' : `${merged.unsure.length} קלפים לבדיקה`} בלוח`}
                  </>
                )}
                {found2?.result && !merged && (
                  <>
                    <strong>לא הצלחנו להתאים בין שתי התמונות.</strong> ודאו שצילמתם את אותה עיר, מעט מהצד ולא
                    מזווית אחרת לגמרי. בינתיים הלוח לפי התמונה הראשונה.
                  </>
                )}
              </p>
              {found2 && (
                <button type="button" className="toggle" onClick={() => secondRef.current.click()}>צילום שני מחדש</button>
              )}
            </>
          )}
          {found?.result && (
            <label className="check">
              <input type="checkbox" checked={showMask} onChange={(e) => setShowMask(e.target.checked)} />
              תצוגת בדיקה: מה נחשב קלף (לבן) ומה שולחן (שחור)
            </label>
          )}
          
        </figure>
      )}

      <footer className="board-foot">
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
        <input ref={galleryRef} type="file" accept="image/*" hidden onChange={onFile} />
        <input ref={secondRef} type="file" accept="image/*" capture="environment" hidden onChange={onSecond} />
        {canUse && (
          <button type="button" className="primary" onClick={() => onUse(board)}>
            העברה ללוח ובדיקה
          </button>
        )}
        <button type="button" className={canUse ? 'toggle' : 'primary'} onClick={() => cameraRef.current.click()}>
          {photo ? 'צילום מחדש' : 'צילום'}
        </button>
        <button type="button" className="toggle" onClick={() => galleryRef.current.click()}>בחירת תמונה מהגלריה</button>
      </footer>
    </main>
  );
}
