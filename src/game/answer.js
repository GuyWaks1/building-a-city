// The one correct city. Row 0 = north, column 0 = west (next to the main road).
// Found by tools/solve.js and confirmed by tools/readings.js; tests check it stays the only answer.
export const ANSWER = {
  mall: [0, 0], sarah: [0, 1], kindergarten: [0, 2], field: [0, 3], school: [0, 4],
  train: [1, 0], pistuk: [1, 2], cityHall: [1, 4],
  synagogue: [2, 0], park: [2, 2], beach: [2, 4],
  police: [3, 0], grocery: [3, 2],
  bus: [4, 2],
};
