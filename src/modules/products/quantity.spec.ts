import { cartonsToPieces } from './quantity.js';

describe('cartonsToPieces', () => {
  it('converts cartons at the boundary of the system', () => {
    expect(cartonsToPieces(3, 24)).toBe(72);
  });

  it('allows zero cartons', () => {
    expect(cartonsToPieces(0, 24)).toBe(0);
  });

  it.each([
    [-1, 24],
    [1.5, 24],
    [1, 0],
    [1, -2],
    [1, 2.5],
  ])('rejects invalid values: %s cartons, %s pieces', (cartons, piecesPerCarton) => {
    expect(() => cartonsToPieces(cartons, piecesPerCarton)).toThrow(RangeError);
  });
});
