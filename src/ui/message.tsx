import { type Text, t } from "../i18n.ts";
import type { Language } from "../shared/language.ts";
import { Page } from "./page.tsx";

/** A page that only says something: nothing here, not in the family, or an error. */
export function MessagePage({
	language,
	title,
	text,
	values,
	home = false,
}: {
	language: Language;
	title: Text;
	text: Text;
	values?: Record<string, string>;
	home?: boolean;
}) {
	return (
		<Page title={t(language, title)} language={language} class="studio">
			<main class="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-4 p-6">
				<img class="size-12" src="/icon.svg" alt="" />
				<h1 class="text-2xl font-semibold tracking-tight">{t(language, title)}</h1>
				<p class="text-muted-foreground">{t(language, text, values)}</p>
				{home && (
					<a class="btn" href="/studio">
						{t(language, "home")}
					</a>
				)}
			</main>
		</Page>
	);
}
