import { afterEach, expect, it, vi } from "vitest";
import { shopPrototypeAvailable } from "./availability";

const at = (host: string) => shopPrototypeAvailable(new URL(`https://${host}/shop-prototype`));

afterEach(() => vi.unstubAllEnvs());

it("is local only unless one exact hostname is named", () => {
	vi.stubEnv("IBC_SHOP_PROTOTYPE", "1");
	vi.stubEnv("IBC_SHOP_PROTOTYPE_HOST", undefined);
	expect(at("localhost:5173")).toBe(true);
	expect(at("mac.example.ts.net")).toBe(false);

	vi.stubEnv("IBC_SHOP_PROTOTYPE_HOST", "mac.example.ts.net");
	expect(at("mac.example.ts.net:8448")).toBe(true);
	expect(at("other.example.ts.net")).toBe(false);
	expect(at("evil.mac.example.ts.net")).toBe(false);
});

it("stays off without the prototype flag", () => {
	vi.stubEnv("IBC_SHOP_PROTOTYPE", "");
	vi.stubEnv("IBC_SHOP_PROTOTYPE_HOST", "mac.example.ts.net");
	expect(at("mac.example.ts.net")).toBe(false);
	expect(at("localhost")).toBe(false);
});
