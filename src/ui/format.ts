import type { ParamUnit } from "./catalog";

export function formatNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) {
    return "—";
  }
  if (Number.isInteger(value)) {
    return String(value);
  }
  const text = value.toFixed(digits);
  return text.replace(/\.?0+$/, "");
}

export function formatParamValue(value: number, unit: ParamUnit): string {
  if (unit === "courses") {
    return String(Math.trunc(value));
  }
  if (unit === "ratio") {
    return formatNumber(value, 4);
  }
  if (unit === "deg") {
    return formatNumber(value, 1);
  }
  if (unit === "frets") {
    return formatNumber(value, 3);
  }
  return formatNumber(value, 2);
}

export function unitLabel(unit: ParamUnit): string {
  if (unit === "courses") {
    return "courses";
  }
  if (unit === "ratio") {
    return "ratio";
  }
  if (unit === "deg") {
    return "deg";
  }
  if (unit === "frets") {
    return "frets";
  }
  return "mm";
}

export function formatDelta(delta: number, unit: ParamUnit): string {
  const sign = delta > 0 ? "+" : "";
  return `${sign}${formatParamValue(delta, unit)} ${unitLabel(unit)}`;
}

export function formatMm(value: number, digits = 1): string {
  return `${formatNumber(value, digits)} mm`;
}

export function humanAlias(alias: string): string {
  return alias.replaceAll("_", " ");
}
