import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const ARTIFACT = process.env.UI_SCREENSHOT_PATH;

test("configurator renders, switches presets, and updates live", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Parameter configurator" }),
  ).toBeVisible();
  await expect(page.getByTestId("cli-command")).toHaveText(
    "python3 -m openlute.build --preset R7 --out out",
  );
  await expect(page.getByTestId("metric-neck_length")).toHaveText("238.6 mm");
  await expect(page.getByTestId("metric-pegbox_length")).toHaveText("185 mm");
  await expect(page.getByTestId("outline-svg")).toBeVisible();
  await expect(page.getByTestId("bed-svg")).toBeVisible();
  await expect(page.getByTestId("check-peg_holes")).toContainText("pass");
  await expect(page.getByTestId("header-bed-pill")).toHaveText("Bed fit OK");
  await expect(page.getByTestId("single-piece-print")).toHaveText("Single-piece print");

  await page.getByTestId("preset-R6-travel").click();
  await expect(page.getByTestId("cli-command")).toHaveText(
    "python3 -m openlute.build --preset R6-travel --out out",
  );
  await expect(page.getByTestId("metric-pegbox_length")).toHaveText("161.69 mm");
  await expect(page.getByTestId("num-courses")).toHaveValue("6");
  await expect(page.getByTestId("num-string_length")).toHaveValue("550");

  await page.getByTestId("preset-R8").click();
  await expect(page.getByTestId("cli-command")).toHaveText(
    "python3 -m openlute.build --preset R8 --out out",
  );
  await expect(page.getByTestId("metric-pegbox_length")).toHaveText("208.31 mm");
  await expect(page.getByTestId("num-courses")).toHaveValue("8");
  await expect(page.getByTestId("metric-string_spread_nut")).not.toHaveText("54.72 mm");

  await page.getByTestId("preset-R7").click();
  await page.getByTestId("slider-string_length").fill("560");
  await page.getByTestId("slider-string_length").dispatchEvent("input");
  await expect(page.getByTestId("cli-command")).toContainText(
    "--set string_length=560",
  );
  await expect(page.getByTestId("reset-preset")).toBeEnabled();

  await page.getByTestId("num-body_width").fill("200");
  await page.getByTestId("num-body_width").dispatchEvent("input");
  await expect(page.getByTestId("cli-command")).toContainText("--set body_width=200");
  await expect(page.getByTestId("issue-out_of_range")).toContainText("body_width");
  await expect(page.getByTestId("issue-out_of_range")).toContainText("Inlay");
  await expect(page.getByTestId("validation-pill")).toHaveText("Needs attention");

  await page.getByTestId("reset-preset").click();
  await expect(page.getByTestId("cli-command")).toHaveText(
    "python3 -m openlute.build --preset R7 --out out",
  );

  await page.getByTestId("slider-body_width").fill("400");
  await page.getByTestId("slider-body_width").dispatchEvent("input");
  await expect(page.getByTestId("cli-command")).toContainText("--set body_width=400");
  await expect(page.getByTestId("header-bed-pill")).toHaveText("Bed overflow");
  await expect(page.getByTestId("part-SoundboardBottom")).toContainText("overflow");

  await page.getByTestId("reset-preset").click();
  await page.getByTestId("copy-cli").click();
  await expect(page.getByTestId("copy-cli")).toHaveText("Copied");

  await page.screenshot({
    path: "test-results/configurator_desktop.png",
    fullPage: true,
  });
  if (ARTIFACT !== undefined && ARTIFACT.length > 0) {
    mkdirSync(dirname(ARTIFACT), { recursive: true });
    await page.screenshot({ path: ARTIFACT, fullPage: true });
  }

  expect(pageErrors, pageErrors.join("\n")).toEqual([]);
  expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
});

test("compares R6-travel against the current R7 build", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  await page.goto("/");
  await expect(page.getByTestId("compare-body")).toBeHidden();
  await page.getByTestId("compare-toggle").click();
  await page.getByTestId("compare-preset-R6-travel").click();
  await expect(page.getByTestId("compare-toggle")).toHaveText("Hide comparison");
  await expect(page.getByTestId("compare-ghost")).toBeVisible();
  await expect(page.getByTestId("compare-table")).toBeVisible();
  await expect(page.getByTestId("compare-current-courses")).toHaveText("7 courses");
  await expect(page.getByTestId("compare-baseline-courses")).toHaveText("6 courses");
  await expect(page.getByTestId("compare-delta-courses")).toHaveText("+1 courses");
  await expect(page.getByTestId("compare-delta-string_length")).toHaveText("+46.32 mm");
  await expect(page.getByTestId("compare-delta-body_length")).toHaveText("+33.64 mm");
  await expect(page.getByTestId("compare-delta-body_width")).toHaveText("+22.65 mm");
  await expect(page.getByTestId("compare-current-bed_fit")).toHaveText("Bed fit OK");
  await expect(page.getByTestId("compare-baseline-bed_fit")).toHaveText("Bed fit OK");
  await expect(page.getByTestId("apply-compare-preset")).toHaveText(
    "Switch to R6-travel",
  );

  mkdirSync("/opt/cursor/artifacts", { recursive: true });
  await page.screenshot({
    path: "/opt/cursor/artifacts/comparison_overlay_desktop.png",
    fullPage: true,
  });

  await page.getByTestId("apply-compare-preset").click();
  await expect(page.getByTestId("cli-command")).toHaveText(
    "python3 -m openlute.build --preset R6-travel --out out",
  );
  await expect(page.getByTestId("num-courses")).toHaveValue("6");

  expect(pageErrors, pageErrors.join("\n")).toEqual([]);
  expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
});

test("warns when a centreline split is required", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  await page.goto("/");
  await expect(page.getByTestId("single-piece-print")).toBeVisible();

  await page.getByTestId("slider-body_width").fill("400");
  await page.getByTestId("slider-body_width").dispatchEvent("input");
  await expect(page.getByTestId("split-banner")).toContainText(
    "Centreline split required",
  );
  await expect(page.getByTestId("validation-split")).toContainText(
    "Centreline split required",
  );
  await expect(page.getByTestId("centreline-split-guide")).toBeVisible();
  await expect(page.getByTestId("split-part-SoundboardBottom")).toContainText(
    "half fits",
  );
  await expect(page.getByTestId("split-part-SoundboardTop")).toBeVisible();
  await expect(page.getByTestId("split-part-BowlBottom")).toBeVisible();
  await expect(page.getByTestId("split-part-BowlTop")).toBeVisible();
  await expect(page.getByTestId("split-halves-fit")).toContainText(
    "Every halved soundboard and bowl part fits",
  );

  mkdirSync("/opt/cursor/artifacts", { recursive: true });
  await page.screenshot({
    path: "/opt/cursor/artifacts/centreline_split_warning_desktop.png",
    fullPage: true,
  });

  await page.getByTestId("reset-preset").click();
  await expect(page.getByTestId("single-piece-print")).toBeVisible();

  await page.getByTestId("bed-width").fill("220");
  await page.getByTestId("bed-width").dispatchEvent("input");
  await page.getByTestId("bed-depth").fill("220");
  await page.getByTestId("bed-depth").dispatchEvent("input");
  await expect(page.getByTestId("split-banner")).toContainText(
    "Centreline split required",
  );
  await expect(page.getByTestId("centreline-split-guide")).toBeVisible();
  await expect(page.getByTestId("split-part-list")).toBeVisible();
  await expect(page.getByTestId("cli-command")).toContainText("--bed 220x220x280");

  expect(pageErrors, pageErrors.join("\n")).toEqual([]);
  expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
});
