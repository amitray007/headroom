/**
 * Build the public site into dist-site/: the landing page (site/index.html) at the root and the demo build at demo/.
 *
 * The landing page embeds the demo and shows a skeleton of its first screen until the demo is ready. This script
 * makes that skeleton from the fresh demo build in a real browser, in both colour schemes and at both embed sizes,
 * so the demo replaces it without a shift. Run with `mise run site:build`, which builds the demo first.
 * Needs Google Chrome, or a Chromium at CHROME_PATH.
 */
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser } from "playwright-core";

const repo = join(import.meta.dir, "..");
const demoBuild = join(repo, "apps/web/dist-demo");
const out = join(repo, "dist-site");

/** The logical sizes the landing page renders the embed at (`--iw` and `--ih` in site/index.html). */
const layouts = [
  { id: "d", width: 1200, height: 750 },
  { id: "m", width: 390, height: 800 },
] as const;

type Item =
  | {
      k: "svg";
      x: number;
      y: number;
      w: number;
      h: number;
      op?: number;
      color: string;
      html: string;
    }
  | {
      k: "text";
      x: number;
      y: number;
      w: number;
      h: number;
      op?: number;
      text: string;
      size: string;
      weight: string;
      ls: string;
      color: string;
    }
  | {
      k: "box";
      x: number;
      y: number;
      w: number;
      h: number;
      op?: number;
      sk: boolean;
      radius: string;
      bg?: string | null;
      borders?: (string | null)[];
      shadow?: string | null;
    };

/** Serve dist-site/ so the demo runs from an http origin, as it will on GitHub Pages. */
function serve(): ReturnType<typeof Bun.serve> {
  return Bun.serve({
    port: 0,
    async fetch(request) {
      const path = decodeURIComponent(new URL(request.url).pathname);
      const file = Bun.file(join(out, path.endsWith("/") ? `${path}index.html` : path));
      return (await file.exists())
        ? new Response(file)
        : new Response("not found", { status: 404 });
    },
  });
}

/**
 * What one layout, scheme and mode looks like. "boot" holds the session request open, so the app stays on its
 * loading frame and the probe reads its bars. "app" lets the demo render and reads everything else.
 * A fixed Math.random gives the same synthetic accounts in every run.
 */
async function probe(
  browser: Browser,
  origin: string,
  layout: (typeof layouts)[number],
  scheme: "light" | "dark",
  mode: "boot" | "app",
): Promise<Item[]> {
  const page = await browser.newPage({
    viewport: { width: layout.width, height: layout.height },
    colorScheme: scheme,
  });
  try {
    await page.addInitScript((holdSession: boolean) => {
      Math.random = () => 0.42;
      if (!holdSession) return;
      let inner = window.fetch;
      const held: typeof fetch = (input, init) =>
        String(input instanceof Request ? input.url : input).includes("/api/auth/get-session")
          ? new Promise<Response>(() => {})
          : inner(input, init);
      Object.defineProperty(window, "fetch", {
        configurable: true,
        get: () => held,
        set: (value: typeof fetch) => {
          inner = value;
        },
      });
    }, mode === "boot");
    await page.goto(`${origin}/demo/?embed=1#/`);
    await page.waitForSelector(mode === "boot" ? ".page .sk" : ".page .panel .value");
    await page.evaluate(() => document.fonts.ready);
    // Let entrance animations and count-ups settle.
    await page.waitForTimeout(2500);
    const source = await Bun.file(join(repo, "site/skeleton-probe.js")).text();
    const items = (await page.evaluate(
      `${source}\nglobalThis.headroomSkeletonProbe(${layout.width}, ${layout.height}, "${mode}")`,
    )) as Item[];
    if (items.length === 0) throw new Error(`the ${mode} probe found nothing at ${layout.width}px`);
    return items;
  } finally {
    await page.close();
  }
}

const escape = (text: string): string => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

/** Run git in the repository and return its trimmed output. */
const git = (...args: string[]): string =>
  Bun.spawnSync(["git", ...args], { cwd: repo })
    .stdout.toString()
    .trim();

/**
 * The maker badge's strip: one bar per day for the last 28 days, darker on days with more commits. Returns "" in a
 * shallow clone, where the history is missing; the Pages workflow checks out the full history.
 */
function commitStrip(): string {
  if (git("rev-parse", "--is-shallow-repository") !== "false") return "";
  const perDay = new Map<string, number>();
  for (const day of git("log", "--since=28 days ago", "--format=%cs").split("\n")) {
    if (day) perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  const days = Array.from({ length: 28 }, (_, i) =>
    new Date(Date.now() - (27 - i) * 86_400_000).toISOString().slice(0, 10),
  );
  const most = Math.max(1, ...perDay.values());
  return days
    .map((day) => {
      const share = Math.sqrt((perDay.get(day) ?? 0) / most);
      return `<i style="opacity:${(0.12 + 0.88 * share).toFixed(2)}"></i>`;
    })
    .join("");
}

/**
 * The repository's star count for the open source badge, or "" when GitHub does not answer. The page asks GitHub
 * again in the visitor's browser, so a miss here only means the badge shows "-" until that answer arrives.
 * GITHUB_TOKEN, when set (the Pages workflow sets it), avoids the anonymous rate limit on shared runners.
 */
async function starCount(): Promise<string> {
  const token = process.env["GITHUB_TOKEN"];
  try {
    const response = await fetch("https://api.github.com/repos/amitray007/headroom", {
      headers: {
        accept: "application/vnd.github+json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return "";
    const body = (await response.json()) as { stargazers_count?: unknown };
    return typeof body.stargazers_count === "number" ? String(body.stargazers_count) : "";
  } catch {
    return "";
  }
}

/** One colour for both schemes: light-dark() when they differ. */
const both = (dark: string, light: string): string =>
  dark === light ? dark : `light-dark(${light}, ${dark})`;

/** A border such as "1px solid oklch(...)" with its colour for both schemes. */
const colourOf = (border: string): string =>
  border.slice(border.indexOf(" solid ") + " solid ".length);
const border = (dark: string, light: string): string =>
  `${dark.slice(0, dark.indexOf(" solid "))} solid ${both(colourOf(dark), colourOf(light))}`;

/** Markup for one layout. The light run must have the same items, in the same order, as the dark run. */
function markup(dark: Item[], light: Item[], label: string): string {
  if (dark.length !== light.length) {
    throw new Error(`${label}: ${dark.length} items in dark, ${light.length} in light`);
  }
  return dark
    .map((d, i) => {
      const l = light.at(i);
      if (l === undefined || l.k !== d.k)
        throw new Error(`${label}: item ${i} differs between schemes`);
      let style = `left:${d.x}px;top:${d.y}px;width:${d.w}px;height:${d.h}px`;
      if (d.op !== undefined) style += `;opacity:${d.op}`;
      if (d.k === "svg" && l.k === "svg")
        return `<i style="${style};color:${both(d.color, l.color)}">${d.html}</i>`;
      if (d.k === "text" && l.k === "text") {
        style += `;line-height:${d.h}px;font-size:${d.size};font-weight:${d.weight};color:${both(d.color, l.color)}`;
        if (d.ls !== "normal") style += `;letter-spacing:${d.ls}`;
        return `<b style="${style}">${escape(d.text)}</b>`;
      }
      if (d.k !== "box" || l.k !== "box")
        throw new Error(`${label}: item ${i} has an unknown kind`);
      if (d.radius !== "0px") style += `;border-radius:${d.radius}`;
      if (d.sk) return `<s style="${style};--x:${d.x}px"></s>`;
      if (d.bg && l.bg) style += `;background:${both(d.bg, l.bg)}`;
      const sides = d.borders ?? [];
      const lightSides = l.borders ?? [];
      const first = sides[0];
      const lightFirst = lightSides[0];
      if (
        first &&
        lightFirst &&
        sides.every((b) => b === first) &&
        lightSides.every((b) => b === lightFirst)
      ) {
        style += `;border:${border(first, lightFirst)}`;
      } else {
        ["top", "right", "bottom", "left"].forEach((side, j) => {
          const b = sides[j];
          if (b) style += `;border-${side}:${border(b, lightSides[j] ?? b)}`;
        });
      }
      if (d.shadow) style += `;box-shadow:${d.shadow}`;
      return `<u style="${style}"></u>`;
    })
    .join("");
}

if (!existsSync(join(demoBuild, "index.html"))) {
  throw new Error("No demo build. Run `mise run demo:build` first, or use `mise run site:build`.");
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
cpSync(demoBuild, join(out, "demo"), { recursive: true });
// The launch film, its poster and captions.
cpSync(join(repo, "site/media"), join(out, "media"), { recursive: true });
// The installer, served at /install (for `curl -fsSL https://headroom.theblank.club/install | sh`) and /install.sh.
cpSync(join(repo, "site/install.sh"), join(out, "install"));
cpSync(join(repo, "site/install.sh"), join(out, "install.sh"));
// The link preview image (og:image).
cpSync(join(repo, "site/og.png"), join(out, "og.png"));

const server = serve();
const browser = await chromium.launch(
  process.env["CHROME_PATH"]
    ? { executablePath: process.env["CHROME_PATH"] }
    : { channel: "chrome" },
);
let html = await Bun.file(join(repo, "site/index.html")).text();
try {
  const origin = `http://localhost:${server.port}`;
  for (const layout of layouts) {
    let fragment = "";
    // The bars come last, since a phone's tab bar covers the end of the page.
    for (const mode of ["app", "boot"] as const) {
      const dark = await probe(browser, origin, layout, "dark", mode);
      const light = await probe(browser, origin, layout, "light", mode);
      fragment += markup(dark, light, `${layout.width}px ${mode}`);
      console.log(`skeleton ${layout.width}px ${mode}: ${dark.length} items`);
    }
    const slot = `<div class="skel-${layout.id}"></div>`;
    if (!html.includes(slot)) throw new Error(`site/index.html has no ${slot}`);
    html = html.replace(slot, () => `<div class="skel-${layout.id}">${fragment}</div>`);
  }
} finally {
  await browser.close();
  await server.stop(true);
}
// The badges beside the hero: the star count and the maker's commit strip.
const starsSlot = '<span id="stars">-</span>';
if (!html.includes(starsSlot)) throw new Error(`site/index.html has no ${starsSlot}`);
const stars = await starCount();
if (stars) html = html.replace(starsSlot, `<span id="stars">${stars}</span>`);
const stripSlot = '<div class="strip" title="Commits to Headroom per day, last 28 days"></div>';
if (!html.includes(stripSlot)) throw new Error(`site/index.html has no ${stripSlot}`);
const strip = commitStrip();
html = html.replace(stripSlot, () => stripSlot.replace("></div>", `>${strip}</div>`));
console.log(`${stars || "no"} stars, ${strip ? "commit strip" : "no history for the strip"}`);
writeFileSync(join(out, "index.html"), html);
console.log(`site written to ${out}`);
