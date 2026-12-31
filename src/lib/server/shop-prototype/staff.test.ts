import { it, expect, vi, afterEach } from "vitest";
import { demoOrders, mayManage } from "./staff";
afterEach(() => vi.unstubAllEnvs());
it("requires an explicitly designated user in Stripe mode", () => {
	vi.stubEnv("IBC_STRIPE_TEST_SECRET", "sk_test_mock");
	vi.stubEnv("IBC_SHOP_MANAGER_ID", "shop");
	const locals = (id: string) => ({ user: { id } }) as App.Locals;
	expect(mayManage({ user: null, session: null })).toBe(false);
	expect(mayManage(locals("someone"))).toBe(false);
	expect(mayManage(locals("shop"))).toBe(true);
});
it("blocks pending, expired and stale updates", () => {
	const orders = demoOrders();
	for (const id of ["IBC-1002", "IBC-1001", "missing"])
		expect(() => orders.advance(id, "new")).toThrow();
	orders.advance("IBC-1004", "new");
	expect(() => orders.advance("IBC-1004", "new")).toThrow();
	orders.advance("IBC-1004", "packed");
	expect(orders.orders()[0].fulfillment).toBe("fulfilled");
});
