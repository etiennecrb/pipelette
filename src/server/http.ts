// What every route reads from a request, and how each answers. The live display uses it too: nothing here reaches the
// generation code.

import type { Context as HonoContext } from "hono";
import type { JSX } from "hono/jsx/jsx-runtime";
import type { Bytes, Picture } from "../bank/pictures.ts";
import { Refused } from "../bank/refused.ts";
import type { Settings } from "../bank/settings.ts";
import { t } from "../i18n.ts";
import type { Language } from "../shared/language.ts";

/**
 * What every request carries, set before any route runs (`app.tsx`): the person it is from, as SIGN_IN says
 * (`identity.ts`), whether they are the owner, the family's settings, and the language to answer in.
 */
export type Env = { Variables: { person: string; owner: boolean; settings: Settings; language: Language } };
export type Context = HonoContext<Env>;

/** The largest request body read at all, but a picture or a recording: a form of short texts. */
export const MAX_BODY = 64 * 1024;
/** The largest upload: a photo of a phone, as the page sends it, stays well under. */
export const MAX_UPLOAD = 12 * 1024 * 1024;
/** The largest recording: five minutes of what a page sends. */
export const MAX_RECORDING = 10 * 1024 * 1024;

/** A form field as text, trimmed: empty when absent, a file, or a list. */
export function field(form: Record<string, unknown>, name: string): string {
	const value = form[name];
	return typeof value === "string" ? value.trim() : "";
}

/** A row's id as a route or a form writes it, or `undefined` when it is not one. */
export function idOf(value: string | undefined): number | undefined {
	return value !== undefined && /^[1-9]\d{0,14}$/.test(value) ? Number(value) : undefined;
}

/** The id a route names, or the refusal of what is not there. */
export function pathId(c: Context): number {
	const id = idOf(c.req.param("id"));
	if (id === undefined) {
		throw new Refused("gone");
	}
	return id;
}

/** What a click may take back: cards it added, took out or put back, and concepts whose pictures it left aside. */
export type Undo = { readonly [name in "added" | "removed" | "restored" | "dropped"]?: readonly number[] };

/** What a page does with an answer that draws nothing: `public/app/studio.js` and `bank.js` listen for each. */
export type Events = {
	/** It says this, with a way to take back what was done when there is one. */
	tell?: { text: string; undo?: Undo };
	/** The bank changed: it draws itself again. */
	bank?: true;
	/** The card `was`, if it is open beside the bank, is `now` this one, or none. */
	card?: { was: number; now: number | null };
};

function sendEvents(c: Context, events: Events): void {
	// What asked may be gone from the page by then: the page itself is told.
	const told = Object.entries(events).map(([name, value]) => [name, { ...Object(value), target: "body" }]);
	if (told.length > 0) {
		// A header holds plain characters only.
		const plain = (one: string) => `\\u${one.charCodeAt(0).toString(16).padStart(4, "0")}`;
		c.header("HX-Trigger", JSON.stringify(Object.fromEntries(told)).replaceAll(/[^\x20-\x7e]/g, plain));
	}
}

/** An answer that draws nothing, but tells the page what happened. */
export function tell(c: Context, events: Events): Response {
	sendEvents(c, events);
	return c.body(null, 204);
}

/** Tells htmx to open `path`: it cannot follow a normal redirect from a fetch. What it is to say is said there. */
export function goTo(c: Context, path: string, events: Events = {}): Response {
	c.header("HX-Redirect", path);
	return tell(c, events);
}

/** A whole page: never cached, since a page shows the bank as it is. */
export async function page(c: Context, content: JSX.Element, status: 200 | 403 | 404 | 500 = 200): Promise<Response> {
	c.header("Cache-Control", "no-store");
	return c.html(`<!doctype html>${await content.toString()}`, status);
}

/** Tells htmx to draw the page again. What it is to say is said then. */
export function reload(c: Context, events: Events = {}): Response {
	c.header("HX-Refresh", "true");
	return tell(c, events);
}

/** What a page says once what someone changed is kept. */
export const saved = (c: Context): Events => ({ tell: { text: t(c.get("language"), "toldKept") } });

/** A picture's bytes. An id's picture never changes, so the browser keeps it. */
export function sendPicture(c: Context, picture: Picture | undefined): Response {
	if (picture === undefined) {
		return c.text("Not found", 404);
	}
	c.header("Cache-Control", "private, max-age=31536000, immutable");
	c.header("Content-Type", picture.type);
	return c.body(picture.data);
}

/** The file a form sends as `name`, or `undefined` when it sends none. */
export async function fileOf(form: Record<string, unknown>, name: string): Promise<Bytes | undefined> {
	const file = form[name];
	return file instanceof File && file.size > 0 ? new Uint8Array(await file.arrayBuffer()) : undefined;
}

/** Someone other than the owner asked for what only the owner does. */
export class OwnerOnly extends Error {
	override name = "OwnerOnly";
}

/** Refuses whoever is not the owner. */
export function ownerOnly(c: Context): void {
	if (!c.get("owner")) {
		throw new OwnerOnly("only the owner changes this");
	}
}
