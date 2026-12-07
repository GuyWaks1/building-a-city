import { useEffect, useRef, useState } from 'react';
import { detectCards } from '../vision/detect.js';
import { recognizeCards } from '../vision/recognize.js';
import { loadImageData, loadReferences, drawDetection } from '../vision/image.js';
import { placeOnGrid, ROAD } from '../vision/grid.js';

// Take a photo of the arranged cards (or pick one from the gallery). The app finds the cards,
// recognises each one and shows its name on the photo, then puts the city on the board to check.
export default function PhotoScreen({ onBack, onUse }) {
  const [photo, setPhoto] = useState(null); // { url, width, height }
  const [found, setFound] = useState(null); // { image, result, ms } | { error }
  const [showMask, setShowMask] = useState(false);
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);
  const canvasRef = useRef(null);

  // free the previous object URL when the photo changes or the screen closes
  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);

  // find the cards once a photo is chosen
  useEffect(() => {
    if (!photo) return;
    let live = true;
    setFound(null);
    Promise.all([loadImageData(photo.url), loadReferences()])
      .then(([{ image }, refs]) => new Promise((done) => setTimeout(() => {
        const t = performance.now();
        const result = detectCards(image);
        result.recognized = recognizeCards(image, result.cards, refs, result.groups);
        result.placed = placeOnGrid(result.recognized, result.card);
        done({ image, result, ms: Math.round(performance.now() - t) });
      }, 30)))
      .then((f) => live && setFound(f))
      .catch(() => live && setFound({ error: true }));
    return () => { live = false; };
  }, [photo]);

  useEffect(() => {
    if (found?.result && canvasRef.current) drawDetection(canvasRef.current, found.image, found.result, { showMask });
  }, [found, showMask]);

  const onFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so picking the same file again still fires
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => setPhoto({ url, width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => { URL.revokeObjectURL(url); alert('לא הצלחנו לפתוח את התמונה. נסו תמונה אחרת.'); };
    img.src = url;
  };

  // the city's cards that were recognised (the main-road card and things that aren't cards don't count)
  const city = found?.result?.recognized.filter((c) => c.id && c.id !== ROAD) ?? [];
  const n = city.length;
  const unsure = city.filter((c) => !c.sure).length;
  const canUse = Object.keys(found?.result?.placed?.layout ?? {}).length > 0;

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
            <li>משאירים רווח קטן (בערך אצבע) בין הקלפים. קלפים צמודים קשה להפריד.</li>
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
                {n !== 14 && <span> – כדאי לצלם שוב: מלמעלה, עם רווח קטן בין הקלפים ובלי השתקפויות. אפשר גם להוסיף את החסרים בלוח.</span>}
                {n > 0 && (unsure ? <span> · {unsure === 1 ? 'קלף אחד מסומן בכתום – כדאי לבדוק אותו' : `${unsure} קלפים מסומנים בכתום – כדאי לבדוק אותם`}</span> : <span> · כל הקלפים זוהו בביטחון</span>)}
                <span className="tech"> <bdi>({found.ms} ms)</bdi></span>
              </>
            )}
          </figcaption>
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
        {canUse && (
          <button type="button" className="primary" onClick={() => onUse(found.result.placed)}>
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
