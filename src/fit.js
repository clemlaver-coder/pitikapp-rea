// Adaptation du tableau de bord a l'ecran du telephone.
// Choisit le nombre de colonnes et la hauteur des cartes pour que tous les widgets
// tiennent sur l'ecran, sans defilement. Si l'ecran est trop petit, la grille entiere
// est reduite (scale).

export const FIT_GAP = 10;
export const FIT_MIN_COL = 128; // largeur mini d'une carte pour rester lisible
export const FIT_MIN_ROW = 108; // hauteur mini d'une carte compacte
export const FIT_MAX_ROW = 210; // au-dela, la grille reste centree verticalement
export const FIT_MAX_COLS = 6;

// Range les widgets (1 case, ou 2 cases pour un widget large) dans une grille de
// « cols » colonnes, sans trou : renvoie le nombre de lignes necessaires.
export function placeRows(slots, cols) {
  const rows = [];
  for (const span of slots) {
    const s = Math.min(span, cols);
    let placed = false;
    for (let r = 0; r < rows.length && !placed; r++) {
      for (let c = 0; c + s <= cols; c++) {
        let free = true;
        for (let k = 0; k < s; k += 1) if (rows[r][c + k]) free = false;
        if (free) {
          for (let k = 0; k < s; k += 1) rows[r][c + k] = true;
          placed = true;
          break;
        }
      }
    }
    if (!placed) {
      const row = new Array(cols).fill(false);
      for (let k = 0; k < s; k += 1) row[k] = true;
      rows.push(row);
    }
  }
  return rows.length;
}

/**
 * Calcule la disposition du tableau de bord pour une zone de width x availH pixels.
 * Renvoie null si la zone est trop petite ; sinon :
 *   cols, rows, gridH (hauteur de la grille), boxH (hauteur de la zone),
 *   naturalW (largeur de mise en page avant reduction), scale (1 = pas de reduction).
 */
export function computeFit(widgets, width, availH) {
  const W = Math.max(0, Math.floor(width));
  const H = Math.max(40, Math.floor(availH));
  const items = Array.isArray(widgets) ? widgets : [];
  if (W < 120 || H < 40 || items.length === 0) return null;
  const gap = FIT_GAP;
  const slots = items.map((w) => (w && w.wide ? 2 : 1));
  let maxCols = Math.min(FIT_MAX_COLS, Math.max(1, Math.floor((W + gap) / (FIT_MIN_COL + gap))));
  if (maxCols < 2 && W >= 2 * FIT_MIN_COL + gap) maxCols = 2;
  const minCols = items.length === 1 ? 1 : Math.min(2, maxCols);
  let best = null;
  let fallback = null;
  for (let cols = minCols; cols <= maxCols; cols += 1) {
    if (cols === 1 && maxCols >= 2) continue;
    const rows = placeRows(slots, cols);
    const needed = rows * FIT_MIN_ROW + (rows - 1) * gap;
    const occupied = slots.reduce((a, b) => a + Math.min(b, cols), 0);
    const cand = { cols, rows, needed, empty: rows * cols - occupied };
    if (needed <= H) {
      const gridH = Math.min(H, rows * FIT_MAX_ROW + (rows - 1) * gap);
      cand.gridH = gridH;
      cand.rowH = (gridH - (rows - 1) * gap) / rows;
      // Le moins de cases vides, puis les plus grandes cartes, puis le plus de colonnes.
      if (
        !best ||
        cand.empty < best.empty ||
        (cand.empty === best.empty && cand.rowH > best.rowH + 6) ||
        (cand.empty === best.empty && Math.abs(cand.rowH - best.rowH) <= 6 && cand.cols > best.cols)
      ) {
        best = cand;
      }
    }
    if (!fallback || cand.rows < fallback.rows || (cand.rows === fallback.rows && cand.cols > fallback.cols)) {
      fallback = cand;
    }
  }
  if (best) {
    return {
      cols: best.cols,
      rows: best.rows,
      gridH: Math.round(best.gridH),
      boxH: H,
      naturalW: W,
      scale: 1,
    };
  }
  // Trop de widgets pour l'ecran : on reduit toute la grille pour que tout tienne.
  const f = fallback;
  const scale = Math.min(1, H / f.needed);
  return {
    cols: f.cols,
    rows: f.rows,
    gridH: f.needed,
    boxH: H,
    naturalW: Math.round(W / scale),
    scale,
  };
}
