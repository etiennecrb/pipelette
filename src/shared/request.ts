// A request to a provider: its key goes nowhere but the address the settings give, it is asked again only when the
// provider is busy, and what fails says the host and why, never what was sent, nor a key.

export type Send = typeof fetch;

/** Why a request got no answer the app can use. `unknown` may have been done, and billed, all the same. */
export type Failure = "key" | "credit" | "refused" | "busy" | "blocked" | "unreadable" | "unknown";

export class ProviderFailed extends Error {
	override name = "ProviderFailed";
	readonly failure: Failure;
	readonly status: number | undefined;

	constructor(host: string, failure: Failure, why: string, status?: number) {
		super(`${host}: ${why}`);
		this.failure = failure;
		this.status = status;
	}

	/** What the request cost all the same: nothing when the provider surely did nothing, or `undefined` when unknown. */
	get cost(): number | undefined {
		return ["key", "credit", "refused", "busy"].includes(this.failure) ? 0 : undefined;
	}
}

/** Whether `value`, which a provider answered, counts something. */
export const isCount = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value) && value >= 0;

const TRIES = 4;
const FIRST_WAIT_MS = 2_000;
const LONGEST_WAIT_MS = 60_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** What a provider says when the account may ask for nothing at all: OpenAI's code, or a Google quota of zero. */
const NO_CREDIT = /insufficient_quota|billing_hard_limit|\blimit: 0\b/;

/** What Gemini says of a key it does not know, under a plain 400. */
const WRONG_KEY = /\bAPI_KEY_INVALID\b/;

/** What a refusal's status and its `text` say is wrong. An account with no credit is answered 429 too. */
export function failureOf(status: number, text: string): Failure {
	if (status === 402 || (status === 429 && NO_CREDIT.test(text))) {
		return "credit";
	}
	if (status === 401 || status === 403 || WRONG_KEY.test(text)) {
		return "key";
	}
	return status === 429 || status >= 500 ? "busy" : "refused";
}

/** The provider's short name for what is wrong, such as `RESOURCE_EXHAUSTED`: never its message, which may quote. */
function codeOf(text: string): string {
	try {
		const body = JSON.parse(text) as Record<string, unknown> | null;
		const error = (body?.error ?? body) as Record<string, unknown> | null;
		const code = [error?.status, error?.code, error?.type].find(
			(value) => typeof value === "string" && /^[A-Za-z][\w.-]{1,60}$/.test(value),
		);
		return code === undefined ? "" : ` ${code}`;
	} catch {
		return "";
	}
}

/** How long to wait before try `next`: what the provider asks for, or twice as long each time, a little at random. */
function waitBefore(next: number, retryAfter: string | null): number {
	const asked = Number(retryAfter ?? "");
	const wait = asked > 0 ? asked * 1000 : FIRST_WAIT_MS * 2 ** (next - 2) * (0.8 + Math.random() * 0.4);
	return Math.min(wait, LONGEST_WAIT_MS);
}

export type Asked = {
	url: string;
	headers?: Record<string, string>;
	/** Built anew for each try. */
	body: () => NonNullable<RequestInit["body"]>;
	timeout: number;
	send?: Send | undefined;
	/** How often a busy provider is asked in all. */
	tries?: number;
	pause?: (ms: number) => Promise<void>;
};

/** The JSON a provider answers. Asked again on 429 and 5xx only: anything else would fail, or be billed, twice. */
export async function askJson(asked: Asked): Promise<unknown> {
	const { url, headers, body, timeout, send = fetch, tries = TRIES, pause = sleep } = asked;
	const host = new URL(url).host;
	for (let attempt = 1; ; attempt++) {
		let response: Response;
		try {
			response = await send(url, {
				method: "POST",
				headers: headers ?? {},
				body: body(),
				// The key goes to the address the settings give, and nowhere a redirect would send it.
				redirect: "error",
				signal: AbortSignal.timeout(timeout),
			});
		} catch (error) {
			throw new ProviderFailed(host, "unknown", (error as Error).name);
		}
		const { status } = response;
		if (response.ok) {
			try {
				return await response.json();
			} catch (error) {
				throw new ProviderFailed(host, "unknown", `HTTP ${status}, ${(error as Error).name}`, status);
			}
		}
		const text = await response.text().catch(() => "");
		const failure = failureOf(status, text);
		if (failure !== "busy" || attempt >= tries) {
			throw new ProviderFailed(host, failure, `HTTP ${status}${codeOf(text)}`, status);
		}
		await pause(waitBefore(attempt + 1, response.headers.get("retry-after")));
	}
}
