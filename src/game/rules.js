// Rules of "תרגיל בניית עיר" as code.
// A layout is { tileId: [row, col] }. Row 0 = north (top of photo), col 0 = west.
// The main road (כביש מהיר) is not a tile: it runs along the west edge, next to column 0.
// This module is shared by the app's checker and the tools in tools/.

export const TILES = {
  mall: 'קניון',
  sarah: 'הבית של שרה',
  kindergarten: 'גן ילדים',
  field: 'מגרש כדורגל',
  school: 'בית ספר',
  train: 'תחנת רכבת',
  pistuk: 'פיסטוק',
  cityHall: 'בית עירייה',
  synagogue: 'בית כנסת',
  park: 'פארק',
  beach: 'חוף הים',
  police: 'משטרה',
  grocery: 'מכולת',
  bus: 'תחנת אוטובוס',
};

const key = (r, c) => r + ',' + c;
const manhattan = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
const adjacent = (a, b) => manhattan(a, b) === 1;

export function bounds(layout) {
  let minR = Infinity, maxR = -Infinity, minC = Infinity, maxC = -Infinity;
  for (const [r, c] of Object.values(layout)) {
    if (r < minR) minR = r; if (r > maxR) maxR = r;
    if (c < minC) minC = c; if (c > maxC) maxC = c;
  }
  return { minR, maxR, minC, maxC };
}

// Walking distance: steps from tile to tile, only up/down/left/right, only over tiles.
export function walkDistances(layout, from, skip) {
  const occ = new Map();
  for (const [id, p] of Object.entries(layout)) if (id !== skip) occ.set(key(p[0], p[1]), id);
  const dist = { [from]: 0 };
  const queue = [from];
  while (queue.length) {
    const id = queue.shift();
    const [r, c] = layout[id];
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = occ.get(key(r + dr, c + dc));
      if (n !== undefined && dist[n] === undefined) { dist[n] = dist[id] + 1; queue.push(n); }
    }
  }
  return dist;
}

// Each rule: { id, check(layout, ctx) -> boolean }. Readings of the sentences are explained per rule;
// tools/readings.js checks how many cities other readings would allow.
export const RULES = [
  {
    // the note: every site touches at least one other site, side by side (not diagonally). The city
    // need not be one piece by this rule alone (the clues tie all 14 sites together anyway).
    id: 'touching',
    check: (L) => Object.entries(L).every(([id, p]) => Object.entries(L).some(([o, q]) => o !== id && adjacent(p, q))),
  },
  { id: 'fieldNorth', check: (L, x) => L.field[0] === x.b.minR },
  // the road runs along the west, and the mall touches it: the mall is in the westernmost column
  { id: 'mallRoad', check: (L, x) => L.mall[1] === x.b.minC },
  {
    id: 'sarahQuiet',
    // Sarah isn't next to the road any more (not in the west column), and the new shops (the mall)
    // are right next to her house
    check: (L, x) => L.sarah[1] !== x.b.minC && adjacent(L.mall, L.sarah),
  },
  { id: 'sarahKindergarten', check: (L) => adjacent(L.sarah, L.kindergarten) },
  {
    id: 'straightLine',
    // Sarah, kindergarten, field, school: side by side in one straight line, in this order
    check: (L) => line(L, ['sarah', 'kindergarten', 'field', 'school']),
  },
  {
    id: 'cityHallEducation',
    // close to education: city hall touches the school or the kindergarten
    check: (L) => adjacent(L.cityHall, L.school) || adjacent(L.cityHall, L.kindergarten),
  },
  { id: 'cityHallBeach', check: (L) => adjacent(L.cityHall, L.beach) }, // sea winds: the beach touches city hall
  {
    id: 'kindergartenFarBeach',
    // the walk from the kindergarten to the beach is at least 3 steps
    check: (L) => {
      const d = walkDistances(L, 'kindergarten').beach;
      return d === undefined || d >= 3;
    },
  },
  { id: 'pistukKindergarten', check: (L) => adjacent(L.pistuk, L.kindergarten) },
  { id: 'pistukPark', check: (L) => adjacent(L.pistuk, L.park) },
  {
    id: 'busStraight',
    // the straight way from Pistuk to the bus stop, over sites only, passes the grocery (sweets)
    check: (L) => {
      const a = L.pistuk, b = L.bus;
      if (a[0] !== b[0] && a[1] !== b[1]) return false;
      const n = manhattan(a, b), dr = Math.sign(b[0] - a[0]), dc = Math.sign(b[1] - a[1]);
      const at = new Map(Object.entries(L).map(([id, p]) => [key(p[0], p[1]), id]));
      let grocery = false;
      for (let i = 1; i < n; i++) {
        const id = at.get(key(a[0] + dr * i, a[1] + dc * i));
        if (!id) return false;
        if (id === 'grocery') grocery = true;
      }
      return grocery;
    },
  },
  {
    id: 'kindergartenBusEnds',
    // one in the northernmost row and the other in the southernmost, or westernmost/easternmost column
    check: (L, x) => oppositeEnds(L.kindergarten, L.bus, x.b),
  },
  { id: 'mallTrain', check: (L) => adjacent(L.mall, L.train) },
  { id: 'trainSynagogue', check: (L) => adjacent(L.train, L.synagogue) },
  { id: 'synagogueNotField', check: (L) => !adjacent(L.synagogue, L.field) },
  {
    id: 'policeTrain',
    // the train is near the police, and on the way the police stop at the synagogue: the walk from
    // the train to the police is 2 steps, through the synagogue
    check: (L) => adjacent(L.synagogue, L.police) && walkDistances(L, 'train').police === 2,
  },
  { id: 'policeFarCityHall', check: (L, x) => oppositeEnds(L.police, L.cityHall, x.b) }, // "מקצה לקצה"
];

// a and b at opposite edges of the city: north and south rows, or west and east columns
function oppositeEnds(a, b, B) {
  const ns = B.maxR > B.minR && ((a[0] === B.minR && b[0] === B.maxR) || (b[0] === B.minR && a[0] === B.maxR));
  const we = B.maxC > B.minC && ((a[1] === B.minC && b[1] === B.maxC) || (b[1] === B.minC && a[1] === B.maxC));
  return ns || we;
}

// the sites side by side in one straight line, in the given order
function line(L, ids) {
  const p = ids.map((id) => L[id]);
  const dr = p[1][0] - p[0][0], dc = p[1][1] - p[0][1];
  if (Math.abs(dr) + Math.abs(dc) !== 1) return false;
  return p.every((q, i) => q[0] === p[0][0] + dr * i && q[1] === p[0][1] + dc * i);
}

// The general note on the game sheet, in its words (checked by the 'touching' rule; sites are near
// or side by side only up/down/left/right, which is how adjacent, walkDistances and the
// straight-line rules work). The sheet also says the order of the clues means nothing and the city
// need not have any set or symmetric shape: nothing to check.
export const NOTE = 'כאשר אתרים קרובים או צמודים הם נדרשים להיות אנכיים או אופקיים אחד לשני. האנשים בעיר לא יכולים ללכת ב"אלכסון" בין מבנים. יש למקם כל אתר כך שיהיה צמוד לפחות לאתר אחר אחר.';

// The sentences players read, in the order and words of the game sheet (December 2026). Each is checked by one or more rules.
// They allow 8 different cities (src/game/answer.js), so players can find their own solution.
export const CLUES = [
  { text: 'מגרש הכדורגל נמצא בחלק הצפוני ביותר של העיר.', rules: ['fieldNorth'] },
  { text: 'שרה כבר לא סוגרת את חלונות הבית בגלל רעש המשאיות מהכביש, מאז שנפתחו הרבה חנויות חדשות ממש ליד הבית שלה.', rules: ['sarahQuiet'] },
  { text: 'ראש העיר היה בעברו מורה, ולכן חשוב לו להיות קרוב לעשייה החינוכית.', rules: ['cityHallEducation'] },
  { text: 'כשפיסטוק יוצא מהבית הוא אוהב לשבת על הספסל בפארק הסמוך ולהאכיל את היונים.', rules: ['pistukPark'] },
  { text: 'הרב התלונן בפני מנהל תחנת הרכבת הקלה שהכריזה מפריעה לתפילות בבית הכנסת הצמוד.', rules: ['trainSynagogue'] },
  { text: 'לאחר ששרה מורידה את הילדים בגן, היא ממשיכה בדרך ישרה ומלווה את בנה, שחקן הכדורגל לביה"ס. הוא תמיד מתפתה לעצור במגרש.', rules: ['straightLine'] },
  { text: 'בחורף, בית העירייה סובל מרוחות ים חזקות.', rules: ['cityHallBeach'] },
  { text: 'לאחרונה נבנה קניון צמוד לכביש הראשי.', rules: ['mallRoad'] },
  { text: 'הגננת מתעקשת לקחת את הילדים לטיולים רגליים בחוף הים, אבל ההורים מתלוננים שטיול שאורכו לפחות 3 אתרים הוא ארוך מדי.', rules: ['kindergartenFarBeach'] },
  { text: 'כבר שנים שפיסטוק מתעורר לקולות בכי זאטוטים, זאת למרות בעיית השמיעה שלו.', rules: ['pistukKindergarten'] },
  { text: 'לשרה 3 ילדים, 2 מהם קטנים והולכים לגן ילדים הסמוך. בתחילת השנה שרה הייתה מודאגת ולכן הייתה מתצפתת מהחלון.', rules: ['sarahKindergarten'] },
  // where the road runs (west of the city, the only main road): a fact the other clues use, not
  // something a city can break
  { text: 'ממערב לעיר עובר כביש ראשי ארוך מאוד. לא עובר עוד כביש ראשי בעיר. יתר הכבישים בעיר הם יחסית שקטים ולרוב לא עוברות שם כמעט מכוניות.', rules: [] },
  { text: 'מפקד תחנת המשטרה זרק לאחרונה עקיצה לראש העיר: "רחוק מהעין, רחוק מהלב. כמה נוח לשים אותנו בקצוות שונים"', rules: ['policeFarCityHall'] },
  { text: 'הדרך הישרה לתחנת האוטובוס מהבית של פיסטוק מסוכנת לו מאוד, בעיקר בשל התמכרותו לממתקים.', rules: ['busStraight'] },
  { text: 'גן הילדים ותחנת האוטובוס נמצאים בשני קצוות מנוגדים של העיר.', rules: ['kindergartenBusEnds'] },
  { text: 'מאז שנבנה הקניון, יותר נוסעים משתמשים בתחנת הרכבת הקלה הצמודה אליו.', rules: ['mallTrain'] },
  { text: 'הרב סירב שבית הכנסת ייבנה ליד מגרש הכדורגל.', rules: ['synagogueNotField'] },
  { text: 'הרבה שוטרים מכרו את מכוניתם לאחרונה בזכות תחנת הרכבת הקלה הקרובה, ומרביתם עוצרים בדרך להניח תפילין.', rules: ['policeTrain'] },
];

// Returns [{ text, ok, failed: [ruleIds] }] per clue, plus the general "connected" note
export function checkClues(layout) {
  const byId = Object.fromEntries(checkLayout(layout).map((r) => [r.id, r.ok]));
  const out = [{ text: NOTE, rules: ['touching'] }, ...CLUES];
  return out.map((c) => ({ text: c.text, failed: c.rules.filter((id) => !byId[id]), ok: c.rules.every((id) => byId[id]) }));
}

// Returns [{ id, ok }]
export function checkLayout(layout) {
  const x = { b: bounds(layout) };
  return RULES.map((r) => ({ id: r.id, ok: !!r.check(layout, x) }));
}

