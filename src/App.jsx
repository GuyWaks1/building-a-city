// Home screen. The board editor (phase 2) and photo reader (phase 3) plug into the two actions.
const ACTIONS = [
  { id: 'photo', title: 'צילום העיר', text: 'מצלמים את הקלפים המסודרים, והאפליקציה מזהה איזה קלף נמצא איפה.', phase: 'בקרוב' },
  { id: 'manual', title: 'בנייה ידנית', text: 'מסדרים את הקלפים על לוח בטלפון, בלי צילום.', phase: 'בקרוב' },
];

export default function App() {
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
          <button key={a.id} className="action" type="button" disabled>
            <span className="action-title">{a.title}</span>
            <span className="action-text">{a.text}</span>
            <span className="tag">{a.phase}</span>
          </button>
        ))}
      </section>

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
