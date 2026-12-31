import { dev } from "$app/environment";

/** Never register the store in the live site's navigation. */
export function shopPrototypeAvailable(url: URL) {
	return (
		dev &&
		process.env.IBC_SHOP_PROTOTYPE === "1" &&
		["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
	);
}
