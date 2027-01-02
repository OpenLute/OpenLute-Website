/** Public API of the pure OpenLute parameter engine. No DOM imports. */
export type { LuteParams, MutableLuteParams, ParamOverrides } from "./types";
export {
  PARAM_ROWS,
  PARAM_KIND,
  isEditableAlias,
  type ParamKind,
  type ParamRow,
} from "./rows";
export {
  ParamError,
  REFERENCE_PARAMS,
  COURSES_MIN,
  COURSES_MAX,
  isCoursesCount,
  computeParams,
  paramNames,
  editableNames,
  courseY,
  nutExpected,
  dowelHoles,
  pegHoles,
  nutStrings,
  bridgeHoles,
  roseSpan,
  GEOMETRY_CHECKS,
} from "./params";
export {
  PARAM_LIMITS,
  TESTED_RANGES,
  loadLimits,
  limitFor,
  outOfRangeReason,
  type ParamLimit,
  type LimitDirection,
  type TestedRange,
} from "./limits";
export {
  PRESETS,
  RENAMED,
  presetNames,
  loadPreset,
  resolvePreset,
  canonicalPresetName,
  renameNote,
  UnknownPresetError,
  type Preset,
  type ResolvedPreset,
} from "./presets";
export {
  validateOverrides,
  type ValidationIssue,
  type ValidationCode,
} from "./validate";
export {
  OUTLINE_END_POLES,
  OUTLINE_POLES,
  OUTLINE_KNOTS,
  OUTLINE_MULTS,
  OUTLINE_KNOT_VECTOR,
  DEGREE,
  bsplinePoint,
  sampleOutline,
  sampleOutlineSide,
  type OutlinePoint,
} from "./outline";
export {
  bowlDepthMm,
  luteRibCount,
  pegboxBendRad,
  buildLuteBodyMesh,
  type Point3D,
  type BodyPartTag,
  type ShadedFace,
  type Polyline3D,
  type BoundingBox3D,
  type EvaluationResult,
  type Body3dOptions,
  type LuteBodyMesh,
} from "./body3d";
export {
  DEFAULT_BED,
  DEFAULT_MARGIN,
  usableBed,
  hull,
  footprint,
  bestFootprint,
  estimateParts,
  bedProblems,
  needsCentrelineSplit,
  checkPrintability,
  layoutPrintPlates,
  type BedSize,
  type PartBox,
  type PartFit,
  type PlacedPart,
  type PrintPlateLayout,
  type PrintabilityReport,
} from "./printability";
export { generateBuildCommand, quoteShell, type BuildCommandOptions } from "./cli";
export {
  COMPARE_METRIC_KEYS,
  compareConfigurations,
  type CompareMetric,
  type CompareMetricKey,
  type CompareStatus,
  type CompareUnit,
  type ComparisonReport,
} from "./compare";
export {
  CENTRELINE_SPLIT_PARTS,
  LARGE_LUTE_STRING_LENGTH_MM,
  analyzeCentrelineSplit,
  minBedWidthUnsplit,
  type CentrelineSplitAnalysis,
  type CentrelineSplitPartName,
  type PartFitSnapshot,
  type SplitPartAnalysis,
} from "./split";
