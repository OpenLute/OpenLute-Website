import overview from "../docs/ol-r1/README.md?raw";
import buildGuide from "../docs/ol-r1/Build_Guide.md?raw";
import hardware from "../docs/ol-r1/hardware_and_materials.md?raw";
import safety from "../docs/ol-r1/SAFETY.md?raw";
import { viteBaseUrl, withTrailingSlash } from "./preset-stl";

export const OPENLUTE_REPO_URL = "https://github.com/OpenLute/OpenLute";
const BLOB_URL = `${OPENLUTE_REPO_URL}/blob/main/`;
const OL_R1_PATH = "instruments/renaissance/OL-R1/7-course/";
export const OL_R1_SOURCE_URL = `${OPENLUTE_REPO_URL}/tree/main/${OL_R1_PATH}`;
/** CERN-OHL-S-2.0: hardware designs, STLs, and build documentation. */
export const OPENLUTE_LICENSE_URL = `${BLOB_URL}LICENSE`;
/** MIT: the source code of this web app. */
export const SITE_LICENSE_URL =
  "https://github.com/OpenLute/OpenLute-Website/blob/main/LICENSE";

/** Our own correction, shown after the upstream list that contains `afterItem`. */
export interface DocNote {
  readonly afterItem: string;
  readonly text: string;
}

export interface DocPage {
  readonly id: string;
  readonly label: string;
  readonly markdown: string;
  /** Upstream page; relative links in the Markdown resolve against it. */
  readonly sourceUrl: string;
  readonly note?: DocNote;
}

export const DOC_PAGES: readonly DocPage[] = [
  {
    id: "overview",
    label: "Overview (OL-R1)",
    markdown: overview,
    sourceUrl: `${BLOB_URL}${OL_R1_PATH}README.md`,
  },
  {
    id: "build-guide",
    label: "Build Guide",
    markdown: buildGuide,
    sourceUrl: `${BLOB_URL}${OL_R1_PATH}documentation/Build_Guide.md`,
    note: {
      afterItem: "SndBrd-Bot-Brace3 × 5",
      text: "Also print 5 × SndBrd-Bot-Brace4 (missing from the upstream list).",
    },
  },
  {
    id: "hardware",
    label: "Hardware & Materials",
    markdown: hardware,
    sourceUrl: `${BLOB_URL}${OL_R1_PATH}documentation/hardware_and_materials.md`,
  },
  {
    id: "safety",
    label: "Safety",
    markdown: safety,
    sourceUrl: `${BLOB_URL}SAFETY.md`,
  },
];

export interface DocImage {
  readonly file: string;
  readonly width: number;
  readonly height: number;
}

/** Images served from `public/docs/`, keyed by the `src` used upstream. */
export const DOC_IMAGES: ReadonlyMap<string, DocImage> = new Map([
  [
    "soundboard_braces.jpg",
    { file: "soundboard_braces.jpg", width: 814, height: 1086 },
  ],
]);

export function docsAssetUrl(file: string, baseUrl: string = viteBaseUrl()): string {
  return `${withTrailingSlash(baseUrl)}docs/${file}`;
}

/** Absolute https URL for a document link, or undefined when it is not safe. */
export function resolveDocLink(href: string, sourceUrl: string): string | undefined {
  // The upstream README is one `../` short of the repository root here.
  if (href === "../../../CONTRIBUTING.md") {
    return `${BLOB_URL}CONTRIBUTING.md`;
  }
  if (!URL.canParse(href, sourceUrl)) {
    return undefined;
  }
  const url = new URL(href, sourceUrl);
  return url.protocol === "https:" ? url.href : undefined;
}
