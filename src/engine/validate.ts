/**
 * Pure validation of input overrides. Ported from OpenLute FreeCAD
 * `openlute.presets.validate`, with structured issues and limit failure reasons.
 */
import { TESTED_RANGES, outOfRangeReason, type TestedRange } from "./limits";
import {
  COURSES_MAX,
  COURSES_MIN,
  GEOMETRY_CHECKS,
  ParamError,
  computeParams,
  isCoursesCount,
} from "./params";
import { PARAM_KIND } from "./rows";

export type ValidationCode =
  | "unknown_key"
  | "derived_key"
  | "const_key"
  | "non_finite"
  | "courses_bounds"
  | "out_of_range"
  | "geometry"
  | "evaluation";

export interface ValidationIssue {
  readonly code: ValidationCode;
  readonly alias?: string;
  readonly message: string;
  readonly reason?: string;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function formatNumber(value: number): string {
  return String(Number(value.toPrecision(12)));
}

/**
 * Every problem with a set of input overrides. An empty array means the
 * overrides are buildable. Never throws.
 *
 * Geometry checks run only if nothing else was wrong, so a malformed value set
 * reports its own problems rather than an internal error.
 */
export function validateOverrides(
  overrides: Readonly<Record<string, unknown>>,
  limits: Readonly<Record<string, TestedRange>> = TESTED_RANGES,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const alias of Object.keys(overrides)) {
    const kind = PARAM_KIND[alias];
    if (kind === undefined) {
      issues.push({
        code: "unknown_key",
        alias,
        message: `${alias}: not a parameter`,
      });
    } else if (kind === "derived") {
      issues.push({
        code: "derived_key",
        alias,
        message: `${alias}: derived, set the rows it is computed from`,
      });
    } else if (kind === "const") {
      issues.push({
        code: "const_key",
        alias,
        message: `${alias}: fixed design value`,
      });
    }
  }

  for (const [alias, value] of Object.entries(overrides)) {
    if (!isFiniteNumber(value)) {
      issues.push({
        code: "non_finite",
        alias,
        message: `${alias}: not a number`,
      });
    }
  }

  if ("courses" in overrides && isFiniteNumber(overrides.courses)) {
    const courses = overrides.courses;
    if (!isCoursesCount(courses)) {
      issues.push({
        code: "courses_bounds",
        alias: "courses",
        message: `courses: must be a whole number from ${COURSES_MIN} to ${COURSES_MAX}`,
      });
    }
  }

  for (const [alias, value] of Object.entries(overrides)) {
    const range = limits[alias];
    if (range === undefined || PARAM_KIND[alias] !== "param") {
      continue;
    }
    if (!isFiniteNumber(value)) {
      continue;
    }
    if (value < range.low || value > range.high) {
      const reason = outOfRangeReason(alias, value);
      issues.push({
        code: "out_of_range",
        alias,
        message: `${alias}: ${formatNumber(value)} is outside the range checked in CAD, ${formatNumber(range.low)} to ${formatNumber(range.high)}`,
        ...(reason === undefined ? {} : { reason }),
      });
    }
  }

  if (issues.length > 0) {
    return issues;
  }

  const numeric: Record<string, number> = {};
  for (const [alias, value] of Object.entries(overrides)) {
    if (isFiniteNumber(value)) {
      numeric[alias] = value;
    }
  }

  try {
    const params = computeParams(numeric);
    for (const { name, check } of GEOMETRY_CHECKS) {
      try {
        check(params);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        issues.push({
          code: "geometry",
          message: error instanceof ParamError ? message : `${name}: ${message}`,
        });
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    issues.push({
      code: "evaluation",
      message,
    });
  }

  return issues;
}
