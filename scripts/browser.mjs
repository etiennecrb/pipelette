// The Chromium the browser scripts drive: CHROMIUM_PATH, else the one Playwright installed for its own version, else
// one the machine already has. `node scripts/browser.mjs` says which, and exits 1 when there is none.
import { existsSync } from "node:fs";
import { chromium } from "playwright";

export function chromiumPath() {
	const { CHROMIUM_PATH, PLAYWRIGHT_BROWSERS_PATH } = process.env;
	const candidates = [
		CHROMIUM_PATH,
		chromium.executablePath(),
		PLAYWRIGHT_BROWSERS_PATH ? `${PLAYWRIGHT_BROWSERS_PATH}/chromium` : undefined,
		"/usr/bin/chromium",
		"/usr/bin/google-chrome",
	];
	return candidates.find((path) => path !== undefined && path !== "" && existsSync(path));
}

/** Chromium, headless, with `args`. A microphone that needs no person and no device is asked for in `args`. */
export async function launch(args = []) {
	const executablePath = chromiumPath();
	if (executablePath === undefined) {
		throw new Error("No Chromium found: run scripts/setup.sh, or set CHROMIUM_PATH");
	}
	return chromium.launch({ executablePath, args });
}

if (import.meta.main) {
	try {
		const browser = await launch();
		console.log(`Chromium ${browser.version()}: ${chromiumPath()}`);
		await browser.close();
	} catch (error) {
		console.error(error.message);
		process.exit(1);
	}
}
