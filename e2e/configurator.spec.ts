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
