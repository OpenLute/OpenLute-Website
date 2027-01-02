import { describe, expect, it } from "vitest";
import {
  OUTLINE_KNOT_VECTOR,
  OUTLINE_MULTS,
  OUTLINE_POLES,
  bsplinePoint,
  sampleOutline,
  sampleOutlineSide,
} from "./outline";

describe("outline B-spline", () => {
  it("expands the clamped knot vector to 12 knots", () => {
    expect(OUTLINE_KNOT_VECTOR).toHaveLength(12);
    expect(OUTLINE_MULTS.reduce((a, b) => a + b, 0)).toBe(12);
    expect(OUTLINE_POLES).toHaveLength(8);
  });

  it("hits the clamped endpoints", () => {
    expect(bsplinePoint(0)).toEqual({ x: 0, y: 0 });
    expect(bsplinePoint(1)).toEqual({ x: 1, y: 0.263649 });
    expect(bsplinePoint(-0.1)).toEqual({ x: 0, y: 0 });
    expect(bsplinePoint(1.1)).toEqual({ x: 1, y: 0.263649 });
  });

  it("matches a known interior de Boor sample", () => {
    const mid = bsplinePoint(0.5);
    expect(mid.x).toBeCloseTo(0.42363079082221006, 12);
    expect(mid.y).toBeCloseTo(0.9952498440721489, 12);
  });

  it("scales the side outline by body length and half-width", () => {
    const side = sampleOutlineSide(433.11, 291.6, 5);
    expect(side[0]).toEqual({ x: 0, y: 0 });
    const last = side[side.length - 1];
    expect(last?.x).toBeCloseTo(433.11, 10);
    expect(last?.y).toBeCloseTo(0.263649 * (291.6 / 2), 10);
  });

  it("widens the end for a wide neck and leaves the rest of the body alone", () => {
    const plain = sampleOutlineSide(433.11, 291.6, 401);
    const wide = sampleOutlineSide(433.11, 291.6, 401, 6);
    const shifts = plain.map((point, i) => (wide[i]?.y ?? NaN) - point.y);
    expect(wide.map((point) => point.x)).toEqual(plain.map((point) => point.x));
    expect(shifts[shifts.length - 1]).toBeCloseTo(6, 9);
    for (let i = 1; i < shifts.length; i += 1) {
      expect((shifts[i] ?? NaN) - (shifts[i - 1] ?? NaN)).toBeGreaterThanOrEqual(-1e-9);
    }
    plain.forEach((point, i) => {
      if (point.x < 200) {
        expect(shifts[i]).toBeLessThan(0.1);
      }
    });
    const closed = sampleOutline(433.11, 291.6, 401, 6);
    expect(closed.slice(0, 401)).toEqual(wide);
  });

  it("builds a closed outline that is symmetric about Y", () => {
    const n = 21;
    const closed = sampleOutline(433.11, 291.6, n);
    expect(closed[0]).toEqual({ x: 0, y: 0 });
    const plus = closed.slice(0, n);
    const minus = closed.slice(n);
    expect(minus).toHaveLength(n - 2);
    for (let i = 0; i < minus.length; i += 1) {
      const mirrored = minus[i];
      const source = plus[n - 2 - i];
      expect(mirrored?.x).toBeCloseTo(source?.x ?? NaN, 12);
      expect(mirrored?.y).toBeCloseTo(-(source?.y ?? NaN), 12);
    }
    const maxY = Math.max(...closed.map((p) => p.y));
    const minY = Math.min(...closed.map((p) => p.y));
    expect(maxY).toBeCloseTo(-minY, 10);
    expect(maxY).toBeGreaterThan(140);
    expect(maxY).toBeLessThan(150);
  });
});
