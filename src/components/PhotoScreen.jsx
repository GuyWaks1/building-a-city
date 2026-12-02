import { useEffect, useRef, useState } from 'react';

// Take a photo of the arranged cards (or pick one from the gallery) and preview it.
// Reading the cards from the photo comes in the next steps (3.2–3.4).
export default function PhotoScreen({ onBack }) {
  const [photo, setPhoto] = useState(null); // { url, name, width, height }
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);

  // free the previous object URL when the photo changes or the screen closes
  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);

  const onFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so picking the same file again still fires
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => setPhoto({ url, name: file.name, width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => { URL.revokeObjectURL(url); alert('לא הצלחנו לפתוח את התמונה. נסו תמונה אחרת.'); };
    img.src = url;
  };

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
            <li>מצלמים מלמעלה, כשהטלפון מקביל לשולחן.</li>
            <li>הצפון של העיר – בחלק העליון של התמונה.</li>
            <li>כל הקלפים בתוך התמונה, בלי אצבעות או צללים עליהם.</li>
            <li>משטח חלק בצבע אחיד מתחת לקלפים עוזר לזיהוי.</li>
          </ul>
        </section>
      )}

      {photo && (
        <figure className="photo">
          <img src={photo.url} alt="התמונה שצילמתם" />
          <figcaption>
            <bdi>{photo.width}×{photo.height}</bdi> · זיהוי הקלפים מהתמונה יגיע בקרוב. בינתיים אפשר לבנות את העיר בבנייה ידנית.
          </figcaption>
        </figure>
      )}

      <footer className="board-foot">
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
        <input ref={galleryRef} type="file" accept="image/*" hidden onChange={onFile} />
        <button type="button" className="primary" onClick={() => cameraRef.current.click()}>
          {photo ? 'צילום מחדש' : 'צילום'}
        </button>
        <button type="button" className="toggle" onClick={() => galleryRef.current.click()}>בחירת תמונה מהגלריה</button>
      </footer>
    </main>
  );
}
