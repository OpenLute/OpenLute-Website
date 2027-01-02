import { describe, expect, it } from "vitest";
import {
  COURSES_MAX,
  COURSES_MIN,
  REFERENCE_PARAMS,
  bridgeHoles,
  computeParams,
  dowelHoles,
  isCoursesCount,
  nutStrings,
  pegHoles,
  roseSpan,
} from "./params";
import { sampleOutlineSide } from "./outline";
import { resolvePreset } from "./presets";

describe("computeParams OL-R1 reference", () => {
  it("matches the measured OL-R1 derived values", () => {
    const p = REFERENCE_PARAMS;
    expect(p.string_length).toBe(596.32);
    expect(p.body_length).toBe(433.11);
    expect(p.body_width).toBe(291.6);
    expect(p.string_nut_x).toBeCloseTo(647.63, 10);
    expect(p.string_bridge_x).toBeCloseTo(51.31, 10);
    expect(p.neck_length).toBeCloseTo(238.6, 10);
    expect(p.string_spread_nut).toBeCloseTo(54.72, 10);
    expect(p.string_spread_bridge).toBeCloseTo(85.0002, 10);
    expect(p.pegbox_length).toBeCloseTo(185.0, 10);
    expect(p.soundboard_split_x).toBeCloseTo(200.0, 10);
    expect(p.bowl_split_x).toBeCloseTo(217.0, 10);
    expect(p.rose_x).toBeCloseTo(260.0, 10);
    expect(p.neck_width_heel).toBeCloseTo(78.01, 8);
    expect(p.neck_width_end).toBeCloseTo(64.17, 8);
    expect(p.pegbox_width).toBeCloseTo(56.72, 8);
    expect(p.bridge_length).toBeCloseTo(100.0, 8);
    expect(p.frets_to_body).toBeCloseTo(7.719235457250597, 12);
  });

  it("passes the pure geometry checks at the reference", () => {
    const p = REFERENCE_PARAMS;
    expect(pegHoles(p)).toHaveLength(13);
    expect(nutStrings(p)).toHaveLength(13);
    expect(bridgeHoles(p)).toHaveLength(13);
    const rose = roseSpan(p);
    expect(rose.lo).toBeCloseTo(217.6115, 4);
    expect(rose.hi).toBeCloseTo(302.3885, 4);
  });

  it("derives pegbox length from courses", () => {
    expect(computeParams({ courses: 6 }).pegbox_length).toBeCloseTo(161.69, 10);
    expect(computeParams({ courses: 8 }).pegbox_length).toBeCloseTo(208.31, 10);
  });

  it("treats courses as a whole number from 6 to 8", () => {
    expect(COURSES_MIN).toBe(6);
    expect(COURSES_MAX).toBe(8);
    expect(isCoursesCount(6)).toBe(true);
    expect(isCoursesCount(7)).toBe(true);
    expect(isCoursesCount(8)).toBe(true);
    expect(isCoursesCount(5)).toBe(false);
    expect(isCoursesCount(9)).toBe(false);
    expect(isCoursesCount(7.5)).toBe(false);
    expect(computeParams({ courses: 6 }).courses).toBe(6);
    expect(computeParams({ courses: 8 }).courses).toBe(8);
    expect(computeParams({ courses: 6 }).string_spread_nut).toBeCloseTo(45.6, 10);
    expect(computeParams({ courses: 8 }).string_spread_nut).toBeCloseTo(63.84, 10);
  });

  it("rejects derived and unknown overrides", () => {
    expect(() => computeParams({ neck_length: 200 })).toThrow(/derived/);
    expect(() => computeParams({ not_a_param: 1 })).toThrow(/not a parameter/);
  });
});

describe("preset derived geometry", () => {
  it("computes travel-preset body and string values", () => {
    const { overrides } = resolvePreset("R6-travel");
    const p = computeParams(overrides);
    expect(p.courses).toBe(6);
    expect(p.string_length).toBe(550);
    expect(p.body_length).toBe(399.47);
    expect(p.body_width).toBe(268.95);
    expect(p.pegbox_length).toBeCloseTo(161.69, 10);
  });

  it("lowers the neck dowels only on the thin 6-course neck", () => {
    for (const name of ["R7", "R7-slim", "R7-travel", "R8"]) {
      const p = computeParams(resolvePreset(name).overrides);
      expect(dowelHoles(p)).toEqual([
        { y: -8.67, z: 14.17 },
        { y: 8.67, z: 14.17 },
      ]);
    }
    const p = computeParams(resolvePreset("R6-travel").overrides);
    expect(p.dowel_z).toBeCloseTo(11.06, 2);
    expect(() => dowelHoles(p)).not.toThrow();
  });

  it("keeps the dovetail's share of the neck width", () => {
    expect(REFERENCE_PARAMS.dovetail_half_heel).toBeCloseTo(37.93, 9);
    expect(REFERENCE_PARAMS.dovetail_half_shoulder_pos).toBeCloseTo(18.44, 9);
    expect(REFERENCE_PARAMS.dovetail_half_shoulder_neg).toBeCloseTo(20.19, 9);
    for (const courses of [6, 8]) {
      const p = computeParams({ courses });
      const scale = p.neck_width_heel / 78.01;
      expect(p.dovetail_half_heel).toBeCloseTo(37.93 * scale, 9);
      expect(p.dovetail_half_shoulder_pos).toBeCloseTo(18.44 * scale, 9);
      expect(p.dovetail_half_shoulder_neg).toBeCloseTo(20.19 * scale, 9);
    }
  });

  it.each([
    [{}, 0],
    [{ courses: 6 }, 0],
    [{ courses: 8 }, 5.47],
    [{ body_width: 267 }, 3.24],
  ])("widens the body's end only for a wider neck: %j", (overrides, widen) => {
    const p = computeParams(overrides);
    expect(Math.abs(p.body_end_widen - widen)).toBeLessThan(0.01);
    expect(p.bowl_tip_r).toBeCloseTo(
      p.soundboard_half * 0.198354 + p.body_end_widen,
      9,
    );
    const side = sampleOutlineSide(p.body_length, p.body_width, 5, p.body_end_widen);
    const neck = p.neck_half_heel - p.neck_taper * p.neck_heel_inset;
    const end = side[side.length - 1]?.y ?? NaN;
    if (widen > 0) {
      expect(end).toBeCloseTo(neck + p.body_end_lip, 9);
    } else {
      expect(end).toBeCloseTo(p.soundboard_half * 0.263649, 9);
    }
  });

  it("refuses a neck too thin for the dowels", () => {
    const thin = computeParams({ courses: 6, nut_course_pitch: 8.21 });
    expect(() => dowelHoles(thin)).toThrow(/too thin for the dowels/);
  });
});
