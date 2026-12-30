import { browser } from "$app/environment";

/** Also read by the inline script in app.html, which applies the choice before the first paint. */
const STORAGE_KEY = "ibc-text-size";

let large = $state(!browser || document.documentElement.dataset.text !== "standard");

/** Large, bold text is the default. The choice is kept on this device only. */
export const textSize = {
	get large() {
		return large;
	},
	set large(value: boolean) {
		large = value;
		if (value) delete document.documentElement.dataset.text;
		else document.documentElement.dataset.text = "standard";
		try {
			if (value) localStorage.removeItem(STORAGE_KEY);
			else localStorage.setItem(STORAGE_KEY, "standard");
		} catch {
			// Storage can be blocked. The choice then lasts until the page is reloaded.
		}
	}
};
