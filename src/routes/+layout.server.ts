import { shopPrototypeAvailable } from "$lib/server/shop-prototype/availability";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async (event) => {
	return {
		user: event.locals.user || null,
		shopPrototypeEnabled: shopPrototypeAvailable(event.url)
	};
};
