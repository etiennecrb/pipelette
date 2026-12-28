// The interface's languages, and what is written or read alike in each place.

export const LANGUAGES = ["en", "fr"] as const;
export type Language = (typeof LANGUAGES)[number];

/** Each language's name in English, as a request to a model names it. */
export const LANGUAGE_NAMES: Record<Language, string> = { en: "English", fr: "French" };

export function isLanguage(value: unknown): value is Language {
	return (LANGUAGES as readonly unknown[]).includes(value);
}

/** The preferred supported language in an Accept-Language header, falling back to English. */
export function preferredLanguage(header: string | undefined): Language {
	let preferred: Language | undefined;
	let bestQuality = 0;
	for (const part of (header ?? "").split(",")) {
		const [tagPart, ...params] = part.split(";");
		const tag = tagPart?.trim().toLowerCase() ?? "";
		const language = LANGUAGES.find((code) => tag === code || tag.startsWith(`${code}-`));
		if (language === undefined) {
			continue;
		}
		const quality = params
			.map((param) => param.trim())
			.find((param) => param.startsWith("q="))
			?.slice(2);
		const score = quality === undefined ? 1 : Number(quality);
		if (Number.isFinite(score) && score > bestQuality) {
			preferred = language;
			bestQuality = score;
		}
	}
	return preferred ?? "en";
}

/** `text` on one line, as it is kept and compared. */
export const onOneLine = (text: string): string => text.replaceAll(/\s+/g, " ").trim();

/** `text` without case or accents, as the words of a rule look for it. */
export const plain = (text: string): string =>
	text.toLowerCase().normalize("NFD").replaceAll(/\p{M}/gu, "").replaceAll("œ", "oe");

/** The locale dates and numbers are written in: French, or English with the day before the month. */
export function locale(language: Language): string {
	return language === "fr" ? "fr-FR" : "en-GB";
}

/** An amount in US dollars, to the cent, or to a tenth of a cent below ten cents, where a request's price is. */
export function dollars(amount: number, language: Language): string {
	const digits = amount > 0 && amount < 0.1 ? 3 : 2;
	return new Intl.NumberFormat(locale(language), {
		style: "currency",
		currency: "USD",
		currencyDisplay: "narrowSymbol",
		minimumFractionDigits: digits,
		maximumFractionDigits: digits,
	}).format(amount);
}

/** About how much `amount` is, to the cent: what something will cost is never known better than that. */
export const about = (amount: number, language: Language): string =>
	new Intl.NumberFormat(locale(language), {
		style: "currency",
		currency: "USD",
		currencyDisplay: "narrowSymbol",
	}).format(Math.max(amount, 0.01));
