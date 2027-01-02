/**
 * Configurator session: preset + user overrides + printer bed.
 * Evaluation stays in src/engine/; this module only assembles a view model.
 */
import {
  DEFAULT_BED,
  DEFAULT_MARGIN,
  GEOMETRY_CHECKS,
  ParamError,
  analyzeCentrelineSplit,
  checkPrintability,
  compareConfigurations,
  computeParams,
  layoutPrintPlates,
  resolvePreset,
  sampleOutline,
  validateOverrides,
  type BedSize,
  type CentrelineSplitAnalysis,
  type ComparisonReport,
  type LuteParams,
  type OutlinePoint,
  type ParamOverrides,
  type PartBox,
  type PrintPlateLayout,
  type PrintabilityReport,
  type ValidationIssue,
} from "../engine";

export interface SessionState {
  readonly preset: string;
  readonly overrides: ParamOverrides;
  readonly bed: BedSize;
  readonly margin: number;
  readonly compareEnabled: boolean;
  readonly comparePreset: string;
}

export interface GeometryCheckStatus {
  readonly name: string;
  readonly ok: boolean;
  readonly message: string;
}

export interface SessionView {
  readonly state: SessionState;
  readonly presetDescription: string;
  readonly presetParams: LuteParams;
  readonly params: LuteParams | undefined;
  readonly issues: readonly ValidationIssue[];
  readonly geometry: readonly GeometryCheckStatus[];
  readonly printability: PrintabilityReport | undefined;
  readonly layout: PrintPlateLayout | undefined;
  readonly outline: readonly OutlinePoint[];
  readonly hasOverrides: boolean;
  readonly evaluationError: string | undefined;
  readonly split: CentrelineSplitAnalysis | undefined;
  readonly comparison: ComparisonReport | undefined;
  readonly compareParams: LuteParams | undefined;
  readonly compareOutline: readonly OutlinePoint[];
}

export const OUTLINE_SAMPLES = 96;

export function defaultSession(): SessionState {
  return {
    preset: "R7",
    overrides: {},
    bed: DEFAULT_BED,
    margin: DEFAULT_MARGIN,
    compareEnabled: false,
    comparePreset: "R6-travel",
  };
}

export function withCompareEnabled(
  state: SessionState,
  compareEnabled: boolean,
): SessionState {
  return { ...state, compareEnabled };
}

export function withComparePreset(
  state: SessionState,
  comparePreset: string,
): SessionState {
  return { ...state, comparePreset, compareEnabled: true };
}

export function withPreset(state: SessionState, preset: string): SessionState {
  return { ...state, preset, overrides: {} };
}

export function withOverride(
  state: SessionState,
  alias: string,
  value: number,
  presetValue: number,
): SessionState {
  const next = { ...state.overrides };
  if (value === presetValue) {
    delete next[alias];
  } else {
    next[alias] = value;
  }
  return { ...state, overrides: next };
}

export function withoutOverride(state: SessionState, alias: string): SessionState {
  if (!(alias in state.overrides)) {
    return state;
  }
  const next = { ...state.overrides };
  delete next[alias];
  return { ...state, overrides: next };
}

export function resetOverrides(state: SessionState): SessionState {
  return { ...state, overrides: {} };
}

function geometryStatus(params: LuteParams): GeometryCheckStatus[] {
  return GEOMETRY_CHECKS.map(({ name, check }) => {
    try {
      check(params);
      return { name, ok: true, message: "pass" };
    } catch (error) {
      const message =
        error instanceof ParamError
          ? error.message
          : error instanceof Error
            ? error.message
            : String(error);
      return { name, ok: false, message };
    }
  });
}

/**
 * `realParts` replaces the estimated parts in the bed check when the STLs of
 * this configuration exist. No centreline split is suggested for parts that
 * are already `cutToSize`.
 */
export function evaluateSession(
  state: SessionState,
  realParts?: readonly PartBox[],
  cutToSize: boolean = false,
): SessionView {
  const resolved = resolvePreset(state.preset);
  const presetParams = computeParams(resolved.overrides);
  const merged = resolvePreset(state.preset, state.overrides);
  const issues = validateOverrides(merged.overrides);

  let params: LuteParams | undefined;
  let evaluationError: string | undefined;
  try {
    params = computeParams(merged.overrides);
  } catch (error) {
    evaluationError = error instanceof Error ? error.message : String(error);
  }

  const geometry = params === undefined ? [] : geometryStatus(params);
  const printability =
    params === undefined
      ? undefined
      : checkPrintability(params, state.bed, state.margin, realParts, cutToSize);
  const layout =
    params === undefined
      ? undefined
      : layoutPrintPlates(params, state.bed, state.margin, undefined, realParts);
  const outline =
    params === undefined
      ? []
      : sampleOutline(
          params.body_length,
          params.body_width,
          OUTLINE_SAMPLES,
          params.body_end_widen,
        );
  const split =
    params === undefined || cutToSize
      ? undefined
      : analyzeCentrelineSplit(params, state.bed, state.margin);

  const compareResolved = resolvePreset(state.comparePreset);
  const compareParams = computeParams(compareResolved.overrides);
  const compareOutline = sampleOutline(
    compareParams.body_length,
    compareParams.body_width,
    OUTLINE_SAMPLES,
    compareParams.body_end_widen,
  );
  const comparison =
    params === undefined
      ? undefined
      : compareConfigurations(
          params,
          compareParams,
          state.bed,
          state.margin,
          realParts,
          cutToSize,
        );

  return {
    state,
    presetDescription: resolved.preset.description,
    presetParams,
    params,
    issues,
    geometry,
    printability,
    layout,
    outline,
    hasOverrides: Object.keys(state.overrides).length > 0,
    evaluationError,
    split,
    comparison,
    compareParams,
    compareOutline,
  };
}
