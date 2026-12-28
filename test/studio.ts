// The studio as a browser meets it, on made-up providers: what the tests of its pages ask with.
import assert from "node:assert/strict";
import type { Providers } from "../src/config.ts";
import { batchesOf, candidatesOf } from "../src/generate/batches.ts";
import { useStarterRecipe } from "../src/recipe/recipes.ts";
import { createApp } from "../src/server/app.tsx";
import type { Events } from "../src/server/http.ts";
import type { Services } from "../src/server/services.ts";
import type { Send } from "../src/shared/request.ts";
import { ADULTS, BY, fakeServices, SIBLINGS } from "./fixtures.ts";

export const HTML = { accept: "text/html", "accept-language": "en" };
export const WRITE = { "hx-request": "true", "accept-language": "en" };

type Start = {
	recipe?: boolean;
	person?: string;
	adults?: typeof ADULTS;
	providers?: Partial<Providers>;
	/** What answers in the place of the providers' own address. */
	send?: Send;
};
/** An app of its own, with the starter character unless `recipe` is false. */
export function start({ recipe = true, person = BY, adults = ADULTS, providers = {}, send }: Start = {}) {
	const services: Services = fakeServices(providers);
	if (recipe) {
		useStarterRecipe(services.db, BY, { adults, siblings: SIBLINGS });
	}
	const app = createApp(services, { identify: async () => person, owner: BY, send });
	const post = (path: string, fields: Record<string, string | string[] | Blob> = {}, headers = {}) => {
		const body = new FormData();
		for (const [name, value] of Object.entries(fields)) {
			for (const one of Array.isArray(value) ? value : [value]) {
				body.append(name, one);
			}
		}
		return app.request(path, { method: "POST", headers: { ...WRITE, ...headers }, body });
	};
	const get = async (path: string) => {
		const response = await app.request(path, { headers: HTML });
		return { status: response.status, text: await response.text(), response };
	};
	/** Orders `label` and waits for its pictures. */
	const make = async (label: string, fields: Record<string, string | string[] | Blob> = {}) => {
		const response = await post("/studio/upload/order", { label, ...fields });
		const path = response.headers.get("hx-redirect") ?? "";
		await services.harness.idle();
		const conceptId = Number(path.split("/").at(-1));
		const [batch] = batchesOf(services.db, conceptId);
		assert.ok(batch !== undefined, await response.text());
		return { path, conceptId, batch, candidates: candidatesOf(services.db, batch.id) };
	};
	return { ...services, app, post, get, make };
}

/** What an answer that draws nothing tells the page, whose body hears each event. */
export const told = (answer: Response): Events =>
	JSON.parse(answer.headers.get("hx-trigger") ?? "{}", (name, value) => (name === "target" ? undefined : value));
