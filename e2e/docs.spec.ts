import { expect, test } from "@playwright/test";

test("the build command is gone from the app", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("preset-panel")).toBeVisible();
  for (const id of [
    "cli-bar",
    "cli-command",
    "out-dir",
    "copy-cli",
    "stl-cli-command",
  ]) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
  await page.getByTestId("num-body_width").fill("280");
  await expect(page.getByTestId("stl-custom-note")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("openlute.build");
  await expect(page.locator(".lede")).not.toContainText("build command");
});

test("Build Guide & Docs renders the bundled OL-R1 documents", async ({
  page,
  baseURL,
}) => {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      problems.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    problems.push(err.message);
  });
  page.on("request", (request) => {
    if (/^https?:/.test(request.url()) && !request.url().startsWith(baseURL ?? "")) {
      problems.push(`external request: ${request.url()}`);
    }
  });

  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Build Guide & Docs" });
  await expect(page.getByTestId("docs-contents")).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");

  const overview = page.getByRole("tabpanel", { name: "Overview (OL-R1)" });
  await expect(overview).toContainText("Both versions are experimental");
  await expect(overview.locator("table tbody tr")).toHaveCount(2);
  await expect(overview).not.toContainText(/\*\*|`|\|/);
  await page
    .getByTestId("docs-panel")
    .screenshot({ path: "test-results/docs_overview_desktop.png" });
  await expect(page.getByRole("tabpanel")).toHaveCount(1);

  await page.getByRole("tab", { name: "Build Guide" }).click();
  const guide = page.getByRole("tabpanel", { name: "Build Guide" });
  await expect(overview).toBeHidden();
  await expect(guide.getByRole("heading", { name: "1. Bowl Assembly" })).toBeVisible();
  await expect(guide.locator("ul:has-text('SndBrd-Bot-Brace3 × 5') + *")).toHaveText(
    "Configurator note: Also print 5 × SndBrd-Bot-Brace4 (missing from the upstream list).",
  );
  const photo = guide.getByRole("img", { name: "Soundboard brace locations" });
  await photo.scrollIntoViewIfNeeded();
  await expect(photo).toBeVisible();
  await expect(photo).toHaveAttribute("src", "/docs/soundboard_braces.jpg");
  await expect
    .poll(() => photo.evaluate((node) => (node as HTMLImageElement).naturalWidth))
    .toBe(814);
  await expect(guide.locator("ol[start='5']")).toHaveCount(1);
  await expect(guide).not.toContainText("**");
  await page
    .getByTestId("docs-panel")
    .screenshot({ path: "test-results/docs_build_guide_desktop.png" });

  await page.getByRole("tab", { name: "Build Guide" }).press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Hardware & Materials" })).toBeFocused();
  await expect(
    page.getByRole("tabpanel", { name: "Hardware & Materials" }),
  ).toContainText("1/4-inch diameter steel rod");

  await page.getByRole("tab", { name: "Safety" }).click();
  await expect(page.getByRole("tabpanel", { name: "Safety" })).toContainText(
    "increase tension gradually",
  );

  const attribution = page.getByTestId("docs-attribution");
  await expect(attribution).toContainText("CERN-OHL-S-2.0");
  await expect(attribution).toContainText("official 7-course OL-R1 design (preset R7)");
  await expect(attribution).toContainText("OL-R1-derived variants");
  await expect(
    attribution.getByRole("link", { name: "OpenLute/OpenLute" }),
  ).toHaveAttribute("href", "https://github.com/OpenLute/OpenLute");

  expect(problems, problems.join("\n")).toEqual([]);
});
