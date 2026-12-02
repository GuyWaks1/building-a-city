import { TILES } from '../game/rules.js';
import { TILE_INFO, tileAt, viewBounds } from '../game/board.js';
import { cardImage } from '../game/cards.js';

// The city on a grid: main road on the west (left), north up. Used by the board editor and the result.
// onCell(cell) makes squares tappable; mark(id) can add a class per card (e.g. right/wrong place).
export default function CityGrid({ layout, view = viewBounds(layout), onCell, mark, label = 'לוח העיר', small }) {
  const rows = [], cols = [];
  for (let r = view.minR; r <= view.maxR; r++) rows.push(r);
  for (let c = view.minC; c <= view.maxC; c++) cols.push(c);

  return (
    <div className="board-wrap">
      <div className={'board' + (small ? ' small' : '')} style={{ '--cols': cols.length }}>
        <div className="road" aria-hidden="true"><span>כביש ראשי</span></div>
        <div className="grid" role="grid" aria-label={label}>
          {rows.map((r) => (
            <div className="grid-row" role="row" key={r}>
              {cols.map((c) => {
                const id = tileAt(layout, [r, c]);
                const cls = 'cell' + (id ? ` filled k-${TILE_INFO[id].kind}` : '') + (id && mark && mark(id) ? ' ' + mark(id) : '');
                const name = id ? TILES[id] : 'משבצת ריקה';
                return onCell ? (
                  <button key={c} type="button" role="gridcell" className={cls} onClick={() => onCell([r, c])} aria-label={name}>
                    {id ? <CellContent id={id} /> : null}
                  </button>
                ) : (
                  <div key={c} role="gridcell" className={cls} aria-label={name}>{id ? <CellContent id={id} /> : null}</div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function CellContent({ id }) {
  return (
    <>
      <img className="cell-img" src={cardImage(id)} alt="" draggable="false" />
      <span className="cell-label">{TILE_INFO[id].short}</span>
    </>
  );
}
