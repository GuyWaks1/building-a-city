// The cities that meet every clue. Row 0 = north, column 0 = west (next to the main road).
// Found by tools/solve.js and confirmed by tools/readings.js; tests check the list stays complete.
// The clues allow several cities on purpose, so players can find their own solution.

import { walkDistances } from './rules.js';

// The game sheet's own answer.
export const ANSWER = {
  mall: [0, 0], sarah: [0, 1], kindergarten: [0, 2], field: [0, 3], school: [0, 4],
  train: [1, 0], pistuk: [1, 2], cityHall: [1, 4],
  synagogue: [2, 0], park: [2, 2], beach: [2, 4],
  police: [3, 0], grocery: [3, 2],
  bus: [4, 2],
};

// All of them (the sheet's answer first). The top-left part is the same in every one:
// mall, Sarah, kindergarten, field, school in the north row; train, Pistuk below; synagogue and
// police down the west side. They differ in where city hall and the beach are (south or east of
// the school), and where the park is (south, east or west of Pistuk, with the grocery and bus below).
const base = { mall: [0, 0], sarah: [0, 1], kindergarten: [0, 2], field: [0, 3], school: [0, 4], train: [1, 0], pistuk: [1, 2], synagogue: [2, 0], police: [3, 0] };
const hallSouth = { cityHall: [1, 4], beach: [2, 4] };
const hallEast = { cityHall: [0, 5], beach: [1, 5] };
const hallEastBeachEast = { cityHall: [0, 5], beach: [0, 6] };
const parkSouth = { park: [2, 2], grocery: [3, 2], bus: [4, 2] };
const parkEast = { park: [1, 3], grocery: [2, 2], bus: [3, 2] };
const parkWest = { park: [1, 1], grocery: [2, 2], bus: [3, 2] };

export const ANSWERS = [
  ANSWER,
  { ...base, ...parkSouth, ...hallEast },
  { ...base, ...parkEast, ...hallSouth },
  { ...base, ...parkEast, ...hallEast },
  { ...base, ...parkEast, ...hallEastBeachEast },
  { ...base, ...parkWest, ...hallSouth },
  { ...base, ...parkWest, ...hallEast },
  { ...base, ...parkWest, ...hallEastBeachEast },
];

// The extra task on the sheet: the shortest walk from the park to the beach. Every city above is
// correct, but only one of them is the best city. The walk counts steps over sites only (never
// across empty squares), like every walk in the game.
export const parkToBeach = (layout) => walkDistances(layout, 'park').beach ?? Infinity;
export const BEST_STEPS = Math.min(...ANSWERS.map(parkToBeach));
export const BEST_INDEX = ANSWERS.findIndex((L) => parkToBeach(L) === BEST_STEPS);
