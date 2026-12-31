import { dev } from "$app/environment";

/**
 * Never register the store in the live site's navigation.
 * Local only, plus one exact hostname if IBC_SHOP_PROTOTYPE_HOST names it (e.g. a private tailnet).
 */
export function shopPrototypeAvailable(url: URL) {
	return (
		dev &&
		process.env.IBC_SHOP_PROTOTYPE === "1" &&
		["localhost", "127.0.0.1", "[::1]", process.env.IBC_SHOP_PROTOTYPE_HOST].includes(url.hostname)
	);
}
