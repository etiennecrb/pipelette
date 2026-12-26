// Copies the browser libraries into public/vendor so the app serves them itself: no CDN at runtime, and versions stay
// pinned by package-lock.json. It copies into a folder of its own, then swaps it in whole, so that two instances
// starting at once never serve half a folder.
import { copyFileSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const vendor = `${root}public/vendor`;
const out = `${vendor}.${process.pid}`;
rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/fonts`, { recursive: true });

const files = {
	"htmx.min.js": "htmx.org/dist/htmx.min.js",
	"htmx-LICENSE": "htmx.org/LICENSE",
	"basecoat-LICENSE": "basecoat-css/LICENSE.md",
	"fonts/inter-latin.woff2": "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
	"fonts/inter-latin-ext.woff2": "@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2",
	"fonts/inter-LICENSE": "@fontsource-variable/inter/LICENSE",
};
for (const [name, path] of Object.entries(files)) {
	copyFileSync(`${root}node_modules/${path}`, `${out}/${name}`);
}

const old = `${vendor}.old.${process.pid}`;
try {
	renameSync(vendor, old);
} catch {
	// Nothing there yet, or another run moved it.
}
try {
	renameSync(out, vendor);
} catch {
	// Another run swapped in a copy as whole as this one.
	rmSync(out, { recursive: true, force: true });
}
rmSync(old, { recursive: true, force: true });
console.log(`vendor: ${Object.keys(files).join(", ")}`);
