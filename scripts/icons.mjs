// Draws the icons a phone shows from public/icon.svg, into public/icons. Run by hand when that drawing changes, and
// commit what it makes: `node scripts/icons.mjs`.
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { launch } from "./browser.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const drawing = readFileSync(`${root}public/icon.svg`, "utf8");
/** The drawing to its edges: a phone cuts the corners its own way. The bird is inside the circle some of them keep. */
const whole = drawing.replace('rx="128"', "");
const ICONS = [
	{ name: "app-192", size: 192, svg: drawing },
	{ name: "app-512", size: 512, svg: drawing },
	{ name: "whole-180", size: 180, svg: whole },
	{ name: "whole-512", size: 512, svg: whole },
];

mkdirSync(`${root}public/icons`, { recursive: true });
const browser = await launch();
const page = await browser.newPage();
for (const { name, size, svg } of ICONS) {
	await page.setViewportSize({ width: size, height: size });
	await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`);
	await page.screenshot({ path: `${root}public/icons/${name}.png`, omitBackground: true });
}
await browser.close();
console.log(`icons: ${ICONS.map(({ name }) => name).join(", ")}`);
