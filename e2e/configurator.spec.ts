import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const ARTIFACT = process.env.UI_SCREENSHOT_PATH;
const ARTIFACT_DIR = process.env.ARTIFACT_DIR ?? "test-results/artifacts";

async function expectUnmodifiedPreset(page: Page, preset: string): Promise<void> {
  await expect(page.getByTestId(`preset-${preset}`)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByTestId("stl-download-zip")).toHaveAttribute(
    "href",
    preset === "R7"
      ? /\/OL-R1_fusion-original_all_stls\.zip$/
      : new RegExp(`/${preset}_all_stls\\.zip$`),
  );
  await expect(page.getByTestId("stl-custom-note")).toHaveCount(0);
}

async function expectCustomValue(
  page: Page,
  alias: string,
  value: string,
): Promise<void> {
  await expect(page.getByTestId(`num-${alias}`)).toHaveValue(value);
  await expect(page.getByTestId("stl-custom-note")).toBeVisible();
  await expect(page.getByTestId("stl-download-zip")).toHaveCount(0);
}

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
  await expectUnmodifiedPreset(page, "R7");
  await expect(page.getByTestId("availability-note")).toContainText(
    "only the presets can be downloaded",
  );
  await expect(page.getByTestId("metric-neck_length")).toHaveText("238.6 mm");
  await expect(page.getByTestId("metric-pegbox_length")).toHaveText("185 mm");
  await expect(page.getByTestId("outline-svg")).toBeVisible();
  await expect(page.getByTestId("bed-svg")).toBeVisible();
  await expect(page.getByTestId("check-peg_holes")).toContainText("pass");
  await expect(page.getByTestId("header-bed-pill")).toHaveText("Bed fit OK");
  await expect(page.getByTestId("single-piece-print")).toHaveText("Single-piece print");

  await page.getByTestId("preset-R6-travel").click();
  await expectUnmodifiedPreset(page, "R6-travel");
  await expect(page.getByTestId("metric-pegbox_length")).toHaveText("161.69 mm");
  await expect(page.getByTestId("num-courses")).toHaveValue("6");
  await expect(page.getByTestId("num-string_length")).toHaveValue("550");

  await page.getByTestId("preset-R8").click();
  await expectUnmodifiedPreset(page, "R8");
  await expect(page.getByTestId("metric-pegbox_length")).toHaveText("208.31 mm");
  await expect(page.getByTestId("num-courses")).toHaveValue("8");
  await expect(page.getByTestId("metric-string_spread_nut")).not.toHaveText("54.72 mm");

  await page.getByTestId("preset-R7").click();
  await page.getByTestId("slider-string_length").fill("560");
  await page.getByTestId("slider-string_length").dispatchEvent("input");
  await expectCustomValue(page, "string_length", "560");
  await expect(page.getByTestId("reset-preset")).toBeEnabled();

  await page.getByTestId("num-body_width").fill("200");
  await page.getByTestId("num-body_width").dispatchEvent("input");
  await expectCustomValue(page, "body_width", "200");
  await expect(page.getByTestId("issue-out_of_range")).toContainText("body_width");
  await expect(page.getByTestId("issue-out_of_range")).toContainText("Inlay");
  await expect(page.getByTestId("validation-pill")).toHaveText("Needs attention");

  await page.getByTestId("reset-preset").click();
  await expectUnmodifiedPreset(page, "R7");

  await page.getByTestId("slider-body_width").fill("400");
  await page.getByTestId("slider-body_width").dispatchEvent("input");
  await expectCustomValue(page, "body_width", "400");
  await expect(page.getByTestId("header-bed-pill")).toHaveText("Bed overflow");
  await expect(page.getByTestId("part-SoundboardBottom")).toContainText("overflow");

  await page.getByTestId("reset-preset").click();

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

async function dragCoursesSlider(page: Page, target: 6 | 7 | 8): Promise<void> {
  const slider = page.getByTestId("slider-courses");
  await slider.scrollIntoViewIfNeeded();
  const box = await slider.boundingBox();
  if (box === null) {
    throw new Error("courses slider has no bounding box");
  }
  const min = Number(await slider.getAttribute("min"));
  const max = Number(await slider.getAttribute("max"));
  const current = Number(await slider.inputValue());
  const y = box.y + box.height / 2;
  const pad = 10;
  const xFor = (value: number): number =>
    box.x + pad + ((value - min) / (max - min)) * (box.width - pad * 2);
  await page.mouse.move(xFor(current), y);
  await page.mouse.down();
  await page.mouse.move(xFor(target), y, { steps: 16 });
  await page.mouse.up();
}

test("drags the R7 courses slider off 7 and updates the build", async ({ page }) => {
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
  const slider = page.getByTestId("slider-courses");
  await expect(slider).toHaveAttribute("min", "6");
  await expect(slider).toHaveAttribute("max", "8");
  await expect(slider).toHaveAttribute("step", "1");
  await expect(slider).toHaveValue("7");
  await expect(page.getByTestId("num-courses")).toHaveValue("7");
  await expect(page.locator("#cur-courses")).toHaveText("7 courses");
  await expect(page.getByTestId("courses-ticks")).toHaveText("678");
  await expect(page.getByTestId("metric-pegbox_length")).toHaveText("185 mm");
  await expect(page.locator("#outline-svg .string-line")).toHaveCount(7);

  const row = page.getByTestId("param-courses");
  const rowBoxBefore = await row.boundingBox();
  const sliderBoxBefore = await slider.boundingBox();
  await dragCoursesSlider(page, 6);
  await expect(slider).toHaveValue("6");
  await expect(page.getByTestId("num-courses")).toHaveValue("6");
  await expect(page.locator("#cur-courses")).toHaveText("6 courses");
  await expectCustomValue(page, "courses", "6");
  await expect(page.getByTestId("metric-pegbox_length")).toHaveText("161.69 mm");
  await expect(page.getByTestId("metric-string_spread_nut")).toHaveText("45.6 mm");
  await expect(page.locator("#outline-svg .string-line")).toHaveCount(6);
  const rowBoxAfter = await row.boundingBox();
  const sliderBoxAfter = await slider.boundingBox();
  expect(rowBoxBefore).not.toBeNull();
  expect(rowBoxAfter).not.toBeNull();
  expect(sliderBoxBefore).not.toBeNull();
  expect(sliderBoxAfter).not.toBeNull();
  const offsetBefore = (sliderBoxBefore?.y ?? 0) - (rowBoxBefore?.y ?? 0);
  const offsetAfter = (sliderBoxAfter?.y ?? 0) - (rowBoxAfter?.y ?? 0);
  expect(Math.abs(offsetAfter - offsetBefore)).toBeLessThan(2);

  await dragCoursesSlider(page, 8);
  await expect(slider).toHaveValue("8");
  await expect(page.locator("#cur-courses")).toHaveText("8 courses");
  await expectCustomValue(page, "courses", "8");
  await expect(page.getByTestId("metric-pegbox_length")).toHaveText("208.31 mm");
  await expect(page.getByTestId("metric-string_spread_nut")).toHaveText("63.84 mm");
  await expect(page.locator("#outline-svg .string-line")).toHaveCount(8);

  await page.getByTestId("preset-R7-travel").click();
  await expect(page.getByTestId("num-courses")).toHaveValue("7");
  await dragCoursesSlider(page, 6);
  await expect(slider).toHaveValue("6");
  await expect(page.getByTestId("preset-R7-travel")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expectCustomValue(page, "courses", "6");

  await page.getByTestId("preset-R8").click();
  await expect(slider).toHaveValue("8");
  await dragCoursesSlider(page, 7);
  await expect(slider).toHaveValue("7");
  await expectCustomValue(page, "courses", "7");
  await expect(page.locator("#outline-svg .string-line")).toHaveCount(7);

  await page.getByTestId("preset-R6-travel").click();
  await expect(slider).toHaveValue("6");
  await dragCoursesSlider(page, 8);
  await expect(slider).toHaveValue("8");
  await expectCustomValue(page, "courses", "8");

  expect(pageErrors, pageErrors.join("\n")).toEqual([]);
  expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
});

const COMPARE_PRESET_TEST_IDS = [
  "compare-preset-none",
  "compare-preset-R7",
  "compare-preset-R8",
  "compare-preset-R6-travel",
  "compare-preset-R7-travel",
  "compare-preset-R7-slim",
] as const;

async function expectCompareBarHidden(page: Page): Promise<void> {
  await expect(page.getByTestId("compare-toggle")).toBeVisible();
  await expect(page.getByTestId("compare-toggle")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(page.getByTestId("compare-contents")).toBeHidden();
  await expect(page.getByTestId("compare-body")).toBeHidden();
  for (const testId of COMPARE_PRESET_TEST_IDS) {
    await expect(page.getByTestId(testId)).toBeHidden();
  }
}

async function expandCompareSection(page: Page): Promise<void> {
  await page.getByTestId("compare-toggle").click();
  await expect(page.getByTestId("compare-toggle")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(page.getByTestId("compare-contents")).toBeVisible();
  for (const testId of COMPARE_PRESET_TEST_IDS) {
    await expect(page.getByTestId(testId)).toBeVisible();
  }
}

test("keeps the Compare preset section collapsed until expanded", async ({ page }) => {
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
  await expect(page.getByTestId("preset-R7")).toBeVisible();
  await expectCompareBarHidden(page);
  await expect(page.getByTestId("compare-status-pill")).toBeHidden();
  await expect(page.getByTestId("compare-clear")).toBeHidden();
  await expect(page.getByTestId("compare-ghost")).toHaveCount(0);

  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.screenshot({
    path: `${ARTIFACT_DIR}/compare_section_collapsed_desktop.png`,
    fullPage: true,
  });

  await page.getByTestId("compare-toggle").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("compare-toggle")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(page.getByTestId("compare-preset-R7")).toBeVisible();
  await expect(page.getByTestId("compare-preset-none")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByTestId("compare-body")).toBeHidden();
  await expect(page.getByTestId("compare-ghost")).toHaveCount(0);

  await page.getByTestId("compare-preset-R8").click();
  await expect(page.getByTestId("compare-ghost")).toBeVisible();
  await expect(page.getByTestId("compare-table")).toBeVisible();
  await expect(page.getByTestId("compare-preset-R8")).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.screenshot({
    path: `${ARTIFACT_DIR}/compare_section_expanded_r8_desktop.png`,
    fullPage: true,
  });

  await page.getByTestId("compare-toggle").click();
  await expectCompareBarHidden(page);
  await expect(page.getByTestId("compare-status-pill")).toBeVisible();
  await expect(page.getByTestId("compare-status-pill")).toHaveText("vs R8");
  await expect(page.getByTestId("compare-clear")).toBeVisible();
  await expect(page.getByTestId("compare-ghost")).toBeVisible();

  await page.screenshot({
    path: `${ARTIFACT_DIR}/compare_section_collapsed_active_desktop.png`,
    fullPage: true,
  });

  await page.getByTestId("compare-clear").click();
  await expectCompareBarHidden(page);
  await expect(page.getByTestId("compare-status-pill")).toBeHidden();
  await expect(page.getByTestId("compare-clear")).toBeHidden();
  await expect(page.getByTestId("compare-ghost")).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expectCompareBarHidden(page);
  await page.screenshot({
    path: `${ARTIFACT_DIR}/compare_section_collapsed_mobile.png`,
    fullPage: true,
  });
  await expandCompareSection(page);
  await page.getByTestId("compare-preset-R6-travel").click();
  await expect(page.getByTestId("compare-ghost")).toBeVisible();
  await expect(page.getByTestId("compare-table")).toBeVisible();
  await page.screenshot({
    path: `${ARTIFACT_DIR}/compare_section_expanded_mobile.png`,
    fullPage: true,
  });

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
  await expectCompareBarHidden(page);
  await expandCompareSection(page);
  await page.getByTestId("compare-preset-R6-travel").click();
  await expect(page.getByTestId("compare-toggle")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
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

  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.screenshot({
    path: `${ARTIFACT_DIR}/comparison_overlay_desktop.png`,
    fullPage: true,
  });

  await page.getByTestId("apply-compare-preset").click();
  await expectUnmodifiedPreset(page, "R6-travel");
  await expect(page.getByTestId("num-courses")).toHaveValue("6");

  expect(pageErrors, pageErrors.join("\n")).toEqual([]);
  expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
});

test("starts in Simple view and reveals Advanced parameters on demand", async ({
  page,
}) => {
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
  await expect(page.getByTestId("params-panel")).toHaveAttribute(
    "data-param-view",
    "simple",
  );
  await expect(page.getByTestId("param-view-simple")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByTestId("advanced-params-toggle")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(page.getByTestId("advanced-params-toggle")).toContainText(
    "Advanced (46)",
  );
  await expect(page.getByTestId("advanced-modified-count")).toBeHidden();
  await expect(page.getByTestId("preset-panel")).toBeVisible();
  await expect(page.getByTestId("bed-width")).toBeVisible();
  await expect(page.getByTestId("bed-depth")).toBeVisible();
  await expect(page.getByTestId("bed-height")).toBeVisible();
  await expect(page.getByTestId("bed-margin")).toBeVisible();

  const coreAliases = [
    "courses",
    "string_length",
    "body_length",
    "body_width",
    "frets_to_body",
  ];
  for (const alias of coreAliases) {
    await expect(page.getByTestId(`slider-${alias}`)).toBeVisible();
    await expect(page.getByTestId(`num-${alias}`)).toBeVisible();
  }
  await expect(page.locator("#param-groups .param-row:visible")).toHaveCount(5);
  await expect(page.getByTestId("advanced-param-groups")).toBeHidden();
  await expect(page.getByTestId("slider-pegbox_depth")).toBeHidden();
  await expect(page.getByTestId("slider-rose_diameter")).toBeHidden();
  await expect(page.getByTestId("slider-strap_z")).toBeHidden();
  await expect(page.getByTestId("slider-bottom_brace1_angle")).toBeHidden();
  await expect(page.getByTestId("param-group-neck")).toBeHidden();
  await expect(page.getByTestId("param-group-strings")).toBeHidden();
  await expect(page.getByTestId("param-group-body")).toBeHidden();
  await expect(page.getByTestId("param-group-braces")).toBeHidden();

  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.screenshot({
    path: `${ARTIFACT_DIR}/simple_parameter_view_desktop.png`,
    fullPage: true,
  });

  await page.getByTestId("slider-string_length").fill("560");
  await page.getByTestId("slider-string_length").dispatchEvent("input");
  await expectCustomValue(page, "string_length", "560");

  await page.getByTestId("advanced-params-toggle").click();
  await expect(page.getByTestId("params-panel")).toHaveAttribute(
    "data-param-view",
    "advanced",
  );
  await expect(page.getByTestId("advanced-params-toggle")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(page.getByTestId("advanced-param-groups")).toBeVisible();
  await expect(page.locator("#param-groups .param-row:visible")).toHaveCount(51);
  await expect(page.getByTestId("param-group-neck")).toBeVisible();
  await expect(page.getByTestId("param-group-strings")).toBeVisible();
  await expect(page.getByTestId("param-group-body")).toBeVisible();
  await expect(page.getByTestId("param-group-braces")).toBeVisible();
  await expect(page.getByTestId("num-string_length")).toHaveValue("560");

  const advancedSlider = page.getByTestId("slider-pegbox_depth");
  await expect(advancedSlider).toBeVisible();
  await advancedSlider.fill("24");
  await advancedSlider.dispatchEvent("input");
  await expectCustomValue(page, "pegbox_depth", "24");
  await expect(page.getByTestId("num-pegbox_depth")).toHaveValue("24");

  await page.getByTestId("slider-rose_diameter").fill("80");
  await page.getByTestId("slider-rose_diameter").dispatchEvent("input");
  await expectCustomValue(page, "rose_diameter", "80");

  await page.screenshot({
    path: `${ARTIFACT_DIR}/advanced_parameter_view_desktop.png`,
    fullPage: true,
  });

  await page.getByTestId("param-view-simple").click();
  await expect(page.getByTestId("params-panel")).toHaveAttribute(
    "data-param-view",
    "simple",
  );
  await expect(page.getByTestId("advanced-param-groups")).toBeHidden();
  await expect(page.locator("#param-groups .param-row:visible")).toHaveCount(5);
  await expect(page.getByTestId("advanced-modified-count")).toBeVisible();
  await expect(page.getByTestId("advanced-modified-count")).toHaveText("2 modified");
  await expect(page.getByTestId("num-string_length")).toHaveValue("560");
  await expectCustomValue(page, "pegbox_depth", "24");
  await expectCustomValue(page, "rose_diameter", "80");

  await page.getByTestId("advanced-params-toggle").click();
  await expect(page.getByTestId("num-pegbox_depth")).toHaveValue("24");
  await expect(page.getByTestId("num-rose_diameter")).toHaveValue("80");
  await expect(page.getByTestId("num-string_length")).toHaveValue("560");

  await page.getByTestId("reset-preset").click();
  await expectUnmodifiedPreset(page, "R7");
  await expect(page.getByTestId("num-string_length")).not.toHaveValue("560");
  await expect(page.getByTestId("num-pegbox_depth")).toHaveValue("20");
  await expect(page.getByTestId("advanced-modified-count")).toBeHidden();
  await expect(page.getByTestId("reset-preset")).toBeDisabled();

  await page.getByTestId("param-view-simple").click();
  await expect(page.locator("#param-groups .param-row:visible")).toHaveCount(5);
  await expect(page.getByTestId("advanced-modified-count")).toBeHidden();

  expect(pageErrors, pageErrors.join("\n")).toEqual([]);
  expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
});

test("print-bed preview draws curved part silhouettes on every plate", async ({
  page,
}) => {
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
  await expect(page.getByTestId("bed-svg")).toBeVisible();
  // The real part shapes replace the estimates once the manifest is in.
  await expectUnmodifiedPreset(page, "R7");

  const seen = new Set<string>();
  const plateLabel = page.getByTestId("plate-label");
  const firstLabel = await plateLabel.textContent();
  const plateCount = Number((firstLabel ?? "Plate 1 / 1").split("/")[1]?.trim() ?? "1");

  for (let plate = 0; plate < plateCount; plate += 1) {
    await expect(plateLabel).toHaveText(`Plate ${plate + 1} / ${plateCount}`);
    const parts = page.locator("[data-testid^='bed-part-']");
    const count = await parts.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i += 1) {
      const part = parts.nth(i);
      const testId = await part.getAttribute("data-testid");
      const vertices = Number(await part.getAttribute("data-vertices"));
      if (testId !== null) {
        seen.add(testId.replace("bed-part-", ""));
      }
      if (
        testId === "bed-part-SoundboardBottom" ||
        testId === "bed-part-SoundboardTop" ||
        testId === "bed-part-BowlBottom" ||
        testId === "bed-part-BowlTop"
      ) {
        expect(vertices).toBeGreaterThan(8);
      }
    }
    if (plate < plateCount - 1) {
      await page.locator("#plate-next").click();
    }
  }

  expect([...seen].sort()).toEqual(
    [
      "BottomBrace1",
      "BottomBrace2",
      "BottomBrace3",
      "BottomBrace4",
      "BowlBottom",
      "BowlTop",
      "Fretboard",
      "Neck",
      "Nut",
      "Pegbox",
      "SoundboardBottom",
      "SoundboardConnector",
      "SoundboardTop",
      "StrapHandle",
      "TopBrace1",
      "TopBrace2",
    ].sort(),
  );

  while (((await plateLabel.textContent()) ?? "").startsWith("Plate 1 ") === false) {
    await page.locator("#plate-prev").click();
  }

  const soundboard = page.getByTestId("bed-part-SoundboardBottom");
  if ((await soundboard.count()) === 0) {
    for (let plate = 1; plate < plateCount; plate += 1) {
      await page.locator("#plate-next").click();
      if ((await page.getByTestId("bed-part-SoundboardBottom").count()) > 0) {
        break;
      }
    }
  }
  await expect(page.getByTestId("bed-polygon-SoundboardBottom")).toBeVisible();
  const path = await page.getByTestId("bed-polygon-SoundboardBottom").getAttribute("d");
  expect((path ?? "").split("L").length).toBeGreaterThan(8);

  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.getByTestId("bed-svg").screenshot({
    path: `${ARTIFACT_DIR}/print_bed_soundboard_bottom_curved.png`,
  });
  await page.screenshot({
    path: `${ARTIFACT_DIR}/print_bed_all_parts_desktop.png`,
    fullPage: true,
  });

  await page.getByTestId("slider-body_width").fill("400");
  await page.getByTestId("slider-body_width").dispatchEvent("input");
  await expect(page.getByTestId("split-banner")).toContainText(
    "Centreline split required",
  );
  const splitGuide = page.locator("[data-testid^='bed-split-']").first();
  if ((await splitGuide.count()) === 0) {
    const labels = Number(
      ((await plateLabel.textContent()) ?? "Plate 1 / 1").split("/")[1]?.trim() ?? "1",
    );
    for (let plate = 1; plate < labels; plate += 1) {
      await page.locator("#plate-next").click();
      if ((await page.locator("[data-testid^='bed-split-']").count()) > 0) {
        break;
      }
    }
  }
  await expect(page.locator("[data-testid^='bed-split-']").first()).toBeVisible();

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

  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.screenshot({
    path: `${ARTIFACT_DIR}/centreline_split_warning_desktop.png`,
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

  expect(pageErrors, pageErrors.join("\n")).toEqual([]);
  expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
});

async function canvasPaintedPixels(
  canvas: import("@playwright/test").Locator,
): Promise<number> {
  return canvas.evaluate((node) => {
    const canvasNode = node as HTMLCanvasElement;
    const width = canvasNode.width;
    const height = canvasNode.height;
    const gl =
      canvasNode.getContext("webgl2") ??
      canvasNode.getContext("webgl") ??
      canvasNode.getContext("experimental-webgl");
    if (gl !== null && "readPixels" in gl) {
      const data = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      let painted = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i] ?? 0;
        const g = data[i + 1] ?? 0;
        const b = data[i + 2] ?? 0;
        if (r !== 16 || g !== 14 || b !== 11) {
          painted += 1;
        }
      }
      return painted;
    }
    const ctx = canvasNode.getContext("2d");
    if (ctx === null) {
      return 0;
    }
    const { data } = ctx.getImageData(0, 0, width, height);
    let painted = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      if (r !== 16 || g !== 14 || b !== 11) {
        painted += 1;
      }
    }
    return painted;
  });
}

test("3D view orbits, applies camera presets, and follows parameter changes", async ({
  page,
}) => {
  test.setTimeout(120_000);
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
  await expect(page.getByTestId("outline-svg")).toBeVisible();
  await expect(page.getByTestId("outline-mode-2d")).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.getByTestId("outline-mode-3d").click();
  await expect(page.getByTestId("outline-mode-3d")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const canvas = page.getByTestId("body3d-canvas");
  await expect(canvas).toBeVisible();
  await canvas.scrollIntoViewIfNeeded();
  await expect(page.getByTestId("outline-svg")).toBeHidden();
  await expect(canvas).toHaveAttribute("data-render-mode", "stl", {
    timeout: 45_000,
  });
  await expect(page.getByTestId("cad-status-badge")).toHaveText("CAD STL (16 parts)");
  await expect.poll(async () => canvasPaintedPixels(canvas)).toBeGreaterThan(800);
  await expect(canvas).toHaveAttribute("data-rib-count", "11");

  const beforeYaw = Number(await canvas.getAttribute("data-yaw"));
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  if (box !== null) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2 + 24);
    await page.mouse.up();
  }
  const afterYaw = Number(await canvas.getAttribute("data-yaw"));
  expect(afterYaw).not.toBeCloseTo(beforeYaw, 3);
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await canvas.screenshot({
    path: `${ARTIFACT_DIR}/body3d_orbited.png`,
  });

  await page.getByTestId("camera-preset-top").click();
  await expect(canvas).toHaveAttribute("data-pitch", (Math.PI / 2).toFixed(4));
  await expect(canvas).toHaveAttribute("data-yaw", "0.0000");
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await canvas.screenshot({
    path: `${ARTIFACT_DIR}/body3d_preset_top.png`,
  });
  await page.getByTestId("camera-preset-side").click();
  await expect(canvas).toHaveAttribute("data-yaw", "0.0000");
  await expect(canvas).toHaveAttribute("data-pitch", "0.0000");
  await canvas.screenshot({
    path: `${ARTIFACT_DIR}/body3d_preset_side.png`,
  });
  await page.getByTestId("camera-preset-back").click();
  await expect(canvas).toHaveAttribute("data-pitch", (-Math.PI / 2).toFixed(4));
  await canvas.screenshot({
    path: `${ARTIFACT_DIR}/body3d_preset_back.png`,
  });
  await page.getByTestId("camera-preset-reset").click();
  await expect(canvas).toHaveAttribute("data-yaw", "0.7800");
  await expect(canvas).toHaveAttribute("data-pitch", "0.5000");
  await canvas.screenshot({
    path: `${ARTIFACT_DIR}/body3d_preset_three_quarter.png`,
  });
  await page.getByTestId("camera-preset-side").click();
  for (let i = 0; i < 5; i += 1) {
    await page.getByTestId("body3d-zoom-in").click();
  }
  const closeBox = await canvas.boundingBox();
  if (closeBox !== null) {
    const cx = closeBox.x + closeBox.width / 2;
    const cy = closeBox.y + closeBox.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(cx - 160, cy + 10, { steps: 12 });
    await page.mouse.up({ button: "right" });
  }
  await canvas.screenshot({
    path: `${ARTIFACT_DIR}/body3d_pegbox_bowl_neck_closeup.png`,
  });
  await page.getByTestId("camera-preset-reset").click();

  const beforeZoom = Number(await canvas.getAttribute("data-zoom"));
  await page.getByTestId("body3d-zoom-in").click();
  const afterZoom = Number(await canvas.getAttribute("data-zoom"));
  expect(afterZoom).toBeGreaterThan(beforeZoom);

  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.getByTestId("body3d-canvas").screenshot({
    path: `${ARTIFACT_DIR}/body3d_view_desktop.png`,
  });

  await page.getByTestId("preset-R6-travel").click();
  await expectUnmodifiedPreset(page, "R6-travel");
  await expect(canvas).toHaveAttribute("data-render-mode", "stl", {
    timeout: 45_000,
  });
  await expect(page.getByTestId("cad-status-badge")).toHaveText("CAD STL (16 parts)");
  await expect.poll(async () => canvasPaintedPixels(canvas)).toBeGreaterThan(800);

  await page.getByTestId("slider-body_width").fill("400");
  await page.getByTestId("slider-body_width").dispatchEvent("input");
  await expect(canvas).toHaveAttribute("data-render-mode", "parametric");
  await expect(page.getByTestId("cad-status-badge")).toHaveText("Live Preview");
  await expect(canvas).toHaveAttribute("data-rib-count", "9");
  await expect(page.getByTestId("split-banner")).toContainText(
    "Centreline split required",
  );
  await expect.poll(async () => canvasPaintedPixels(canvas)).toBeGreaterThan(800);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId("camera-preset-three-quarter").click();
  await canvas.scrollIntoViewIfNeeded();
  await expect(canvas).toBeVisible();
  await page.getByTestId("body3d-canvas").screenshot({
    path: `${ARTIFACT_DIR}/body3d_view_mobile.png`,
  });

  await page.getByTestId("outline-mode-2d").click();
  await expect(page.getByTestId("outline-svg")).toBeVisible();
  await expect(page.getByTestId("body3d-canvas")).toBeHidden();

  expect(pageErrors, pageErrors.join("\n")).toEqual([]);
  expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
});

test("R7 CAD STL assembly, downloads, and live-preview fallback", async ({ page }) => {
  test.setTimeout(90_000);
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
  await expect(page.getByTestId("stl-downloads")).toBeVisible();
  await expect(page.getByTestId("stl-download-zip")).toHaveAttribute(
    "href",
    /presets\/r7\/fusion\/OL-R1_fusion-original_all_stls\.zip$/,
  );
  await expect(page.getByTestId("stl-layout-fusion")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByTestId("stl-status")).toContainText(
    "Experimental. One lute has been built from these files.",
  );
  await expect(page.getByTestId("stl-download-zip")).toContainText(
    "Download all 16 STLs (.zip)",
  );
  const zipHref = await page.getByTestId("stl-download-zip").getAttribute("href");
  expect(zipHref).toBeTruthy();
  await expectWorkingDownload(page, zipHref ?? "");
  await page.getByTestId("stl-part-list").locator("summary").click();
  await expect(page.getByTestId("stl-part-BowlBottom")).toBeVisible();
  await expect(page.getByTestId("stl-part-StrapHandle")).toBeVisible();
  const bowlHref = await page
    .getByTestId("stl-part-BowlBottom")
    .locator("a")
    .getAttribute("href");
  expect(bowlHref).toMatch(/presets\/r7\/fusion\/OL_R1_Bowl-Bot\.stl$/);
  const strapHref = await page
    .getByTestId("stl-part-StrapHandle")
    .locator("a")
    .getAttribute("href");
  await expectWorkingDownload(page, strapHref ?? "");
  await expectWorkingDownload(page, bowlHref ?? "");
  const bowlResponse = await page.request.get(bowlHref ?? "");
  expect((await bowlResponse.body()).byteLength).toBe(84 + 14_480 * 50);
  await expect(page.getByTestId("stl-attribution")).toContainText("CERN-OHL-S-2.0");
  await expect(page.getByTestId("stl-attribution")).toContainText(
    "official OpenLute OL-R1 (R7) design",
  );
  const footer = page.getByTestId("app-footer");
  await expect(footer).toContainText("official website of the OpenLute project");
  await expect(footer.getByRole("link", { name: "OpenLute" })).toHaveAttribute(
    "href",
    "https://github.com/OpenLute/OpenLute",
  );
  await expect(footer.getByRole("link", { name: "MIT License" })).toHaveAttribute(
    "href",
    "https://github.com/OpenLute/OpenLute-Website/blob/main/LICENSE",
  );
  await expect(footer.getByRole("link", { name: "CERN-OHL-S-2.0" })).toHaveAttribute(
    "href",
    "https://github.com/OpenLute/OpenLute/blob/main/LICENSE",
  );
  await expect(page.locator("body")).not.toContainText(
    /not an official|independent companion|not granted/i,
  );
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.getByTestId("stl-downloads").screenshot({
    path: `${ARTIFACT_DIR}/stl_downloads_panel.png`,
  });

  await page.getByTestId("outline-mode-3d").click();
  const canvas = page.getByTestId("body3d-canvas");
  await expect(canvas).toBeVisible();
  await canvas.scrollIntoViewIfNeeded();
  await expect(canvas).toHaveAttribute("data-render-mode", "stl", {
    timeout: 45_000,
  });
  await expect(page.getByTestId("cad-status-badge")).toHaveText("CAD STL (16 parts)");
  await expect.poll(async () => canvasPaintedPixels(canvas)).toBeGreaterThan(800);

  await page.getByTestId("camera-preset-three-quarter").click();
  await canvas.screenshot({
    path: `${ARTIFACT_DIR}/r7_stl_three_quarter.png`,
  });
  await page.getByTestId("camera-preset-top").click();
  await canvas.screenshot({
    path: `${ARTIFACT_DIR}/r7_stl_top.png`,
  });
  await page.getByTestId("camera-preset-side").click();
  await canvas.screenshot({
    path: `${ARTIFACT_DIR}/r7_stl_side.png`,
  });
  await page.getByTestId("camera-preset-back").click();
  await canvas.screenshot({
    path: `${ARTIFACT_DIR}/r7_stl_back.png`,
  });

  await page.getByTestId("camera-preset-side").click();
  for (let i = 0; i < 5; i += 1) {
    await page.getByTestId("body3d-zoom-in").click();
  }
  const closeBox = await canvas.boundingBox();
  if (closeBox !== null) {
    const cx = closeBox.x + closeBox.width / 2;
    const cy = closeBox.y + closeBox.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(cx - 160, cy + 10, { steps: 12 });
    await page.mouse.up({ button: "right" });
  }
  await canvas.screenshot({
    path: `${ARTIFACT_DIR}/r7_stl_bowl_neck_pegbox_closeup.png`,
  });

  await page.getByTestId("camera-preset-reset").click();
  await page.getByTestId("slider-body_width").fill("280");
  await page.getByTestId("slider-body_width").dispatchEvent("input");
  await expect(canvas).toHaveAttribute("data-render-mode", "parametric");
  await expect(page.getByTestId("cad-status-badge")).toHaveText("Live Preview");
  await expect(page.getByTestId("stl-custom-note")).toContainText("headless FreeCAD");
  await expectCustomValue(page, "body_width", "280");
  await expect(page.getByTestId("stl-download-zip")).toHaveCount(0);

  await page.getByTestId("reset-preset").click();
  await expect(canvas).toHaveAttribute("data-render-mode", "stl", {
    timeout: 45_000,
  });
  await expect(page.getByTestId("cad-status-badge")).toHaveText("CAD STL (16 parts)");
  await expect(page.getByTestId("stl-download-zip")).toBeVisible();

  expect(pageErrors, pageErrors.join("\n")).toEqual([]);
  expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
});

const BAKED_PRESET_DOWNLOADS = [
  {
    preset: "R8",
    zip: "presets/r8/R8_all_stls.zip",
    bowl: "presets/r8/R8_BowlBottom.stl",
    screenshot: `${ARTIFACT_DIR}/r8_stl_three_quarter.png`,
  },
  {
    preset: "R6-travel",
    zip: "presets/r6-travel/R6-travel_all_stls.zip",
    bowl: "presets/r6-travel/R6-travel_BowlBottom.stl",
    screenshot: `${ARTIFACT_DIR}/r6_travel_stl_three_quarter.png`,
  },
  {
    preset: "R7-travel",
    zip: "presets/r7-travel/R7-travel_all_stls.zip",
    bowl: "presets/r7-travel/R7-travel_BowlBottom.stl",
    screenshot: `${ARTIFACT_DIR}/r7_travel_stl_three_quarter.png`,
  },
  {
    preset: "R7-slim",
    zip: "presets/r7-slim/R7-slim_all_stls.zip",
    bowl: "presets/r7-slim/R7-slim_BowlBottom.stl",
    screenshot: `${ARTIFACT_DIR}/r7_slim_stl_three_quarter.png`,
  },
] as const;

async function expectWorkingDownload(page: Page, href: string): Promise<void> {
  const response = await page.request.get(href);
  expect(response.ok(), `${href} -> ${response.status()}`).toBeTruthy();
  expect((await response.body()).byteLength).toBeGreaterThan(0);
}

test("baked CAD STL presets preview, download, and fall back after a tweak", async ({
  page,
}) => {
  test.setTimeout(180_000);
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
  await page.getByTestId("outline-mode-3d").click();
  const canvas = page.getByTestId("body3d-canvas");
  await expect(canvas).toBeVisible();
  await canvas.scrollIntoViewIfNeeded();
  mkdirSync(ARTIFACT_DIR, { recursive: true });

  for (const baked of BAKED_PRESET_DOWNLOADS) {
    await page.getByTestId(`preset-${baked.preset}`).click();
    await expectUnmodifiedPreset(page, baked.preset);
    await expect(page.getByTestId("stl-downloads")).toBeVisible();
    await expect(page.getByTestId("stl-download-zip")).toHaveAttribute(
      "href",
      new RegExp(`${baked.zip.replaceAll("/", "\\/")}$`),
    );
    await expect(page.getByTestId("stl-download-zip")).toContainText(
      "Download all 16 STLs (.zip)",
    );
    const zipHref = await page.getByTestId("stl-download-zip").getAttribute("href");
    expect(zipHref).toBeTruthy();
    await expectWorkingDownload(page, zipHref ?? "");

    const partList = page.getByTestId("stl-part-list");
    if ((await partList.getAttribute("open")) === null) {
      await partList.locator("summary").click();
    }
    await expect(page.getByTestId("stl-part-BowlBottom")).toBeVisible();
    await expect(page.getByTestId("stl-part-StrapHandle")).toBeVisible();
    const bowlHref = await page
      .getByTestId("stl-part-BowlBottom")
      .locator("a")
      .getAttribute("href");
    expect(bowlHref).toMatch(new RegExp(`${baked.bowl.replaceAll("/", "\\/")}$`));
    await expectWorkingDownload(page, bowlHref ?? "");
    await expect(page.getByTestId("stl-attribution")).toContainText("CERN-OHL-S-2.0");
    await expect(page.getByTestId("stl-attribution")).toContainText(
      "a parametric variant of the official OpenLute OL-R1 (R7) design",
    );

    await expect(canvas).toHaveAttribute("data-render-mode", "stl", {
      timeout: 45_000,
    });
    await expect(page.getByTestId("cad-status-badge")).toHaveText("CAD STL (16 parts)");
    await expect.poll(async () => canvasPaintedPixels(canvas)).toBeGreaterThan(800);
    await page.getByTestId("camera-preset-three-quarter").click();
    await canvas.screenshot({ path: baked.screenshot });
  }

  await page.getByTestId("slider-string_length").fill("560");
  await page.getByTestId("slider-string_length").dispatchEvent("input");
  await expect(canvas).toHaveAttribute("data-render-mode", "parametric");
  await expect(page.getByTestId("cad-status-badge")).toHaveText("Live Preview");
  await expect(page.getByTestId("stl-custom-note")).toContainText("headless FreeCAD");
  await expect(page.getByTestId("stl-download-zip")).toHaveCount(0);

  await page.getByTestId("reset-preset").click();
  await expect(canvas).toHaveAttribute("data-render-mode", "stl", {
    timeout: 45_000,
  });
  await expect(page.getByTestId("cad-status-badge")).toHaveText("CAD STL (16 parts)");
  await expect(page.getByTestId("stl-download-zip")).toBeVisible();

  expect(pageErrors, pageErrors.join("\n")).toEqual([]);
  expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
});

test("travel presets offer a split layout marked as not printed", async ({ page }) => {
  test.setTimeout(120_000);
  const zipRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith(".zip")) {
      zipRequests.push(request.url());
    }
  });
  await page.goto("/");
  await page.getByTestId("preset-R8").click();
  await expect(page.getByTestId("stl-layouts")).toHaveCount(0);

  for (const preset of ["R6-travel", "R7-travel"]) {
    await page.getByTestId(`preset-${preset}`).click();
    await page.getByTestId("stl-layout-full").click();
    await expectUnmodifiedPreset(page, preset);
    await expect(page.getByTestId("stl-download-zip")).toContainText("all 16 STLs");

    const split = page.getByTestId("stl-layout-split");
    await expect(split).toHaveText("Split (220 mm)");
    await split.click();
    await expect(split).toHaveAttribute("aria-pressed", "true");
    await expect(split).toBeFocused();
    await expect(page.getByTestId("stl-status")).toContainText("21 parts");
    await expect(page.getByTestId("stl-status")).toContainText("Not printed yet");
    const zip = page.getByTestId("stl-download-zip");
    await expect(zip).toContainText("Download all 21 STLs (.zip)");
    const href = (await zip.getAttribute("href")) ?? "";
    expect(href).toContain(`${preset}-split-220_all_stls.zip`);
    await expectWorkingDownload(page, href);
    await expect(
      page.getByTestId("stl-attribution").getByRole("link", { name: "Source files" }),
    ).toHaveAttribute("href", /\/tree\/[0-9a-f]{40}\/.*-course-travel\/.*\/bed-220$/);
  }

  // The model is a multi-MB download, so the 2D page must not fetch it.
  expect(zipRequests).toEqual([]);
  await page.getByTestId("outline-mode-3d").click();
  await expect(page.getByTestId("cad-status-badge")).toHaveText("CAD STL (21 parts)", {
    timeout: 45_000,
  });
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.getByTestId("body3d-canvas").screenshot({
    path: `${ARTIFACT_DIR}/r7_travel_split_stl.png`,
  });
  await page.getByTestId("stl-downloads").screenshot({
    path: `${ARTIFACT_DIR}/stl_split_panel.png`,
  });

  await page.getByTestId("stl-layout-full").click();
  await expect(page.getByTestId("cad-status-badge")).toHaveText("CAD STL (16 parts)", {
    timeout: 45_000,
  });

  await expect(page.locator(".ready-made-split")).toHaveCount(0);
  await page.locator("#bed-width").fill("220");
  await page.locator("#bed-depth").fill("220");
  const banner = page.getByTestId("split-banner");
  const pill = page.getByTestId("header-bed-pill");
  await expect(banner).toContainText("choose Split under STL Downloads");
  await expect(pill).toHaveText("Bed overflow");

  // The bed check follows the chosen layout, not the full-size parts.
  await page.getByTestId("stl-layout-split").click();
  await expect(pill).toHaveText("Bed fit OK");
  await expect(banner).toContainText("Split layout fits this bed");
  await expect(page.getByTestId("validation-split")).toContainText(
    "Split layout fits this bed",
  );
  await expect(page.getByTestId("split-parts")).toBeHidden();
  await expect(page.getByTestId("bed-fit-status")).toContainText("All 21 parts");
  await expect(page.getByTestId("part-list").locator("li.ok")).toHaveCount(21);
  await expect(page.getByTestId("part-list").locator("li.bad")).toHaveCount(0);
  await page.locator("#bed-width").fill("200");
  await page.locator("#bed-depth").fill("200");
  await expect(pill).toHaveText("Bed overflow");
  await expect(banner).toContainText("Split layout is too big");
  await page.locator("#bed-width").fill("220");
  await page.locator("#bed-depth").fill("220");

  await page.getByTestId("stl-layout-full").click();
  await expect(pill).toHaveText("Bed overflow");
  await expect(page.getByTestId("part-list").locator("li")).toHaveCount(16);

  // A changed parameter has no ready-made parts, so estimates take over.
  await page.getByTestId("stl-layout-split").click();
  await page.getByTestId("slider-string_length").fill("560");
  await page.getByTestId("slider-string_length").dispatchEvent("input");
  await expect(page.getByTestId("part-list").locator("li")).toHaveCount(16);
});
