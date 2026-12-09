export function cartonsToPieces(cartons: number, piecesPerCarton: number): number {
  if (!Number.isInteger(cartons) || cartons < 0) {
    throw new RangeError('Cartons must be a non-negative integer');
  }

  if (!Number.isInteger(piecesPerCarton) || piecesPerCarton <= 0) {
    throw new RangeError('Pieces per carton must be a positive integer');
  }

  return cartons * piecesPerCarton;
}
