// Disposition des pastilles de tampons, partagée par le serveur (image) et l'aperçu (SVG).

export const STRIP_W = 1125; // strip Apple @3x (375 × 123 pt)
export const STRIP_H = 369;

/** Grille des pastilles : 1 rangée jusqu'à 6, 2 jusqu'à 14, 3 au-delà (30 au plus). */
export function stampLayout(n: number) {
  const rows = n <= 6 ? 1 : n <= 14 ? 2 : 3;
  const cols = Math.ceil(n / rows);
  const gapRatio = 0.3;
  const padX = 70;
  const padY = 46;
  const d = Math.min(150, (STRIP_W - 2 * padX) / (cols + (cols - 1) * gapRatio), (STRIP_H - 2 * padY) / (rows + (rows - 1) * gapRatio));
  const gap = d * gapRatio;
  const top = (STRIP_H - (rows * d + (rows - 1) * gap)) / 2;
  const slots: { cx: number; cy: number }[] = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols);
    const inRow = Math.min(cols, n - r * cols); // dernière rangée éventuellement incomplète, centrée
    const left = (STRIP_W - (inRow * d + (inRow - 1) * gap)) / 2;
    const c = i - r * cols;
    slots.push({ cx: left + c * (d + gap) + d / 2, cy: top + r * (d + gap) + d / 2 });
  }
  return { d, slots };
}
