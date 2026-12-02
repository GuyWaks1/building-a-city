// The card pictures (from the game's Word file), served from public/cards/.
// They are the reference pictures the photo reader compares against, and they show in the board.
import { TILE_IDS } from './board.js';

const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';

export const cardImage = (id) => `${base}cards/${id}.jpg`;
export const ROAD_IMAGE = `${base}cards/road.jpg`;
export const CARD_IMAGES = Object.fromEntries(TILE_IDS.map((id) => [id, cardImage(id)]));
