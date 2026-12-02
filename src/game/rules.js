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

// Each rule: { id, text (original Hebrew condition), check(layout, ctx) -> boolean }
export const RULES = [
  {
    id: 'connected',
    text: 'יש למקם כל אתר כך שיהיה צמוד לפחות לאתר אחד אחר (והעיר מחוברת)',
    check: (L) => Object.keys(walkDistances(L, 'mall')).length === Object.keys(L).length,
  },
  {
    id: 'fieldNorth',
    text: 'מגרש הכדורגל ממוקדם בחלק הצפוני ביותר בעיר',
    check: (L, x) => L.field[0] === x.b.minR,
  },
  {
    id: 'pistukPark',
    text: 'כשפיסטוק יוצא מהבית הוא אוהב לשבת על הספסל בפארק הסמוך ולהאכיל את היונים',
    check: (L) => adjacent(L.pistuk, L.park),
  },
  {
    id: 'sarahKindergarten',
    text: 'לשרה 3 ילדים, 2 מהם קטנים והולכים לגן ילדים הסמוך. בתחילת השנה שרה הייתה מודאגת ולכן הייתה מתצפתת מהחלון.',
    check: (L) => adjacent(L.sarah, L.kindergarten),
  },
  {
    id: 'cityHallSchool',
    text: 'ראש העיר היה בעברו מורה, ולכן חשוב לו שבית הספר יהיה צמוד לבית העירייה, ממש מצפון לו.',
    // city hall is directly south of the school
    check: (L) => L.cityHall[1] === L.school[1] && L.cityHall[0] === L.school[0] + 1,
  },
  {
    id: 'kindergartenBusEnds',
    text: 'גן הילדים ותחנת האוטובוס נמצאים בשני קצוות מרוחקים.',
    // one in the northernmost row and the other in the southernmost row, or westernmost/easternmost column
    check: (L, x) => {
      const k = L.kindergarten, b = L.bus, B = x.b;
      const ns = (k[0] === B.minR && b[0] === B.maxR) || (b[0] === B.minR && k[0] === B.maxR);
      const we = (k[1] === B.minC && b[1] === B.maxC) || (b[1] === B.minC && k[1] === B.maxC);
      return B.maxR > B.minR && ns || B.maxC > B.minC && we;
    },
  },
  {
    id: 'mallRoad',
    text: 'ממערב לעיר עובר כביש ראשי ארוך מאוד. לאחרונה נבנה קניון בסמוך לכביש הראשי.',
    check: (L, x) => L.mall[1] === x.b.minC,
  },
  {
    id: 'sarahQuiet',
    text: 'שרה ומשפחתה סבלו הרבה זמן מרעשים חזקים ואבק שנכנס הביתה, אבל לשמחתה לאחרונה זה נגמר.',
    // Sarah is not next to the main road, and the new mall sits between her and the road
    check: (L, x) => L.sarah[1] !== x.b.minC &&
      (!x.opts.sarahStrict || (L.mall[0] === L.sarah[0] && L.mall[1] === L.sarah[1] - 1)),
  },
  {
    id: 'straightLine',
    text: 'לאחר ששרה מורידה את הילדים בגן, היא ממשיכה בדרך ישרה ומלווה את בנה, שחקן הכדורגל לביה"ס. הוא תמיד מתפתה לעצור במגרש.',
    // Sarah, kindergarten, field, school: consecutive tiles in one straight line, in this order
    check: (L) => {
      const s = L.sarah, k = L.kindergarten, f = L.field, sc = L.school;
      const dr = k[0] - s[0], dc = k[1] - s[1];
      if (Math.abs(dr) + Math.abs(dc) !== 1) return false;
      return f[0] === k[0] + dr && f[1] === k[1] + dc && sc[0] === f[0] + dr && sc[1] === f[1] + dc;
    },
  },
  {
    id: 'synagogueNotField',
    text: 'הרב סירב לכך שיבנו את בית הכנסת ליד מגרש הכדורגל.',
    check: (L) => !adjacent(L.synagogue, L.field),
  },
  {
    id: 'policeSynagogue',
    text: 'הרבה שוטרים מכרו את מכוניתם כשעברו לעבוד בתחנה, ומרביתם עוצרים בדרך להניח תפילין.',
    // police come by train: train, synagogue, police in one straight line, in this order
    check: (L) => {
      const p = ['train', 'synagogue', 'police'].map((id) => L[id]);
      const dr = p[1][0] - p[0][0], dc = p[1][1] - p[0][1];
      return Math.abs(dr) + Math.abs(dc) === 1 && p[2][0] === p[1][0] + dr && p[2][1] === p[1][1] + dc;
    },
  },
  {
    id: 'policeFarCityHall',
    text: 'מפקד תחנת המשטרה זרק לאחרונה עקיצה לראש העיר: "רחוק מהעין, רחוק מהלב".',
    // "מקצה לקצה": opposite east/west edges, or opposite north/south edges
    check: (L, x) => {
      const p = L.police, a = L.cityHall, B = x.b;
      const we = (p[1] === B.minC && a[1] === B.maxC) || (a[1] === B.minC && p[1] === B.maxC);
      const ns = (p[0] === B.minR && a[0] === B.maxR) || (a[0] === B.minR && p[0] === B.maxR);
      return (B.maxC > B.minC && we) || (B.maxR > B.minR && ns);
    },
  },
  {
    id: 'groceryOnWay',
    text: 'בדרכו לתחנת האוטובוס פיסטוק הולך בדרך ישרה: קודם עובר בפארק ואז במכולת. הדרך מאוד מסוכנת לו, בעיקר בשל התמכרותו לממתקים.',
    // Pistuk, park, grocery, bus: consecutive tiles in one straight line, in this order
    check: (L) => {
      const p = ['pistuk', 'park', 'grocery', 'bus'].map((id) => L[id]);
      const dr = p[1][0] - p[0][0], dc = p[1][1] - p[0][1];
      if (Math.abs(dr) + Math.abs(dc) !== 1) return false;
      return p.every((q, i) => q[0] === p[0][0] + dr * i && q[1] === p[0][1] + dc * i);
    },
  },
  {
    id: 'trainSynagogue',
    text: 'הרב התלונן בפני מנהל תחנת הרכבת הקלה שהכריזה מפריעה לתפילות.',
    check: (L) => adjacent(L.train, L.synagogue),
  },
  {
    id: 'mallTrain',
    text: 'מאז שבנו את הקניון כמות הנוסעים ברכבת הקלה עלתה.',
    check: (L) => adjacent(L.mall, L.train),
  },
  {
    id: 'pistukKindergarten',
    text: 'כבר שנים שפיסטוק מתעורר לקולות בכי זאטוטים, זאת למרות בעיית השמיעה שלו',
    check: (L) => adjacent(L.pistuk, L.kindergarten),
  },
  {
    id: 'kindergartenFarBeach',
    text: 'הגננת מתעקשת לקחת את הילדים הגדולים בגן לטיולים רגליים בחוף הים, למרות שהרבה הורים התלוננו שהילדים חזרו מותשים מדיי.',
    // "a trip of at least 3 sites": walking distance >= 3 steps (whether or not the beach is counted,
    // the single answer has 4 steps; clues 5-6 already fix the beach's position)
    check: (L) => {
      const d = walkDistances(L, 'kindergarten').beach;
      return d === undefined || d >= 3;
    },
  },
  {
    id: 'cityHallBeach',
    text: 'בית העירייה בחורף סובל מרוחות ים מאוד חזקות.',
    // the beach is directly south of city hall
    check: (L) => L.beach[1] === L.cityHall[1] && L.beach[0] === L.cityHall[0] + 1,
  },
];

// The general note on the game sheet (checked by the 'connected' rule; walking is only between
// side-by-side tiles, which is how walkDistances and the straight-line rules work).
export const NOTE = 'כל אתר צמוד לפחות לאתר אחד אחר. הולכים רק מאתר לאתר צמוד – לא באלכסון ולא דרך משבצת ריקה.';

// The sentences players read. Each clue is checked by one or more rules above.
export const CLUES = [
  { text: 'מגרש הכדורגל נמצא בחלק הצפוני ביותר של העיר.', rules: ['fieldNorth'] },
  { text: 'ממערב לעיר עובר כביש ראשי ארוך מאוד, ולאחרונה נבנה קניון צמוד אליו.', rules: ['mallRoad'] },
  { text: 'שרה כבר לא סוגרת את חלונות הבית בגלל רעש המשאיות מהכביש, מאז שנפתחו הרבה חנויות חדשות ממש ליד הבית שלה.', rules: ['sarahQuiet'] },
  { text: 'שרה גרה צמוד לגן הילדים. כל בוקר היא מורידה שם את הקטנים וממשיכה באותו כיוון, בדרך ישרה, כדי ללוות את בנה הגדול לבית הספר. הבן, שחקן כדורגל, תמיד מתפתה לעצור במגרש שבדרך.', rules: ['sarahKindergarten', 'straightLine'] },
  { text: 'ראש העיר היה בעברו מורה, ולכן בית העירייה נבנה צמוד לבית הספר, ממש מדרום לו.', rules: ['cityHallSchool'] },
  { text: 'בחורף בית העירייה סובל מרוחות ים חזקות, כי חוף הים נמצא ממש מדרום לו.', rules: ['cityHallBeach'] },
  { text: 'הגננת מתעקשת לקחת את הילדים לטיולים רגליים בחוף הים, אבל ההורים מתלוננים שטיול זה, שהוא לפחות 3 אתרים, הוא ארוך מדי.', rules: ['kindergartenFarBeach'] },
  { text: 'פיסטוק גר צמוד לגן הילדים, ולמרות בעיית השמיעה שלו הוא מתעורר כל בוקר מבכי הזאטוטים.', rules: ['pistukKindergarten'] },
  { text: 'כשפיסטוק יוצא מהבית הוא הולך בדרך ישרה: קודם לפארק הסמוך כדי להאכיל את היונים, משם למכולת, ומשם לתחנת האוטובוס. הדרך מסוכנת לו בגלל ההתמכרות שלו לממתקים.', rules: ['pistukPark', 'groceryOnWay'] },
  { text: 'גן הילדים ותחנת האוטובוס נמצאים בשני קצוות מנוגדים של העיר.', rules: ['kindergartenBusEnds'] },
  { text: 'מאז שנבנה הקניון, יותר נוסעים משתמשים בתחנת הרכבת הקלה הצמודה אליו.', rules: ['mallTrain'] },
  { text: 'הרב התלונן בפני מנהל תחנת הרכבת הקלה שהכריזה מפריעה לתפילות בבית הכנסת הצמוד.', rules: ['trainSynagogue'] },
  { text: 'הרב סירב שבית הכנסת ייבנה ליד מגרש הכדורגל.', rules: ['synagogueNotField'] },
  { text: 'השוטרים מכרו את המכוניות שלהם ומגיעים לעבודה ברכבת הקלה. בדרך ישרה מהרכבת לתחנת המשטרה הם עוצרים בבית הכנסת להניח תפילין.', rules: ['policeSynagogue'] },
  { text: 'מפקד המשטרה אמר לראש העיר: "מדוע אנחנו מדברים מקצה לקצה של העיר?"', rules: ['policeFarCityHall'] },
];

// sarahStrict: clue 3 means the mall is right next to Sarah, west of her (false = only "not by the road")
export const DEFAULT_OPTS = { sarahStrict: true };

// Returns [{ text, ok, failed: [ruleIds] }] per clue, plus the general "connected" note
export function checkClues(layout, opts = DEFAULT_OPTS) {
  const byId = Object.fromEntries(checkLayout(layout, opts).map((r) => [r.id, r.ok]));
  const out = [{ text: NOTE, rules: ['connected'] }, ...CLUES];
  return out.map((c) => ({ text: c.text, failed: c.rules.filter((id) => !byId[id]), ok: c.rules.every((id) => byId[id]) }));
}

// Returns [{ id, text, ok }]
export function checkLayout(layout, opts = DEFAULT_OPTS) {
  const x = { b: bounds(layout), opts };
  return RULES.map((r) => ({ id: r.id, text: r.text, ok: !!r.check(layout, x) }));
}

