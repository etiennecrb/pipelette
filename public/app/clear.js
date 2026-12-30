// The cross of a search field empties it, and one goes on typing.

for (const button of document.querySelectorAll("[data-clear]")) {
	button.addEventListener("click", () => {
		const field = button.parentElement.querySelector("input[type=search]");
		field.value = "";
		field.dispatchEvent(new Event("input", { bubbles: true }));
		field.focus();
	});
}
