import { ShopError, type CheckoutLine } from "./catalog";
import { z } from "zod";

export type StaffOrder = {
	attempt: string;
	created_at: Date;
	state: "paid" | "held" | "expired";
	fulfillment: "new" | "packed" | "fulfilled";
	refund_status?: "pending" | "failed" | "succeeded" | null;
	unbound?: boolean;
	items: { name?: string; label?: string; sku: string; quantity: number; cents: number }[];
};
export const step = z.enum(["new", "packed"]);
export function nextStage(from: z.infer<typeof step>) {
	return from === "new" ? "packed" : "fulfilled";
}

export function demoOrders() {
	const orders: StaffOrder[] = [
		{
			attempt: "IBC-1004",
			state: "paid",
			fulfillment: "new",
			created_at: new Date(Date.now() - 3600000),
			items: [
				{ sku: "tee-m", name: "Club Tee", label: "Medium", quantity: 2, cents: 2800 },
				{ sku: "cap", name: "Club Cap", label: "One size", quantity: 1, cents: 2400 }
			]
		},
		{
			attempt: "IBC-1003",
			state: "paid",
			fulfillment: "packed",
			created_at: new Date(Date.now() - 7200000),
			items: [{ sku: "hoodie", name: "Club Hoodie", label: "Large", quantity: 1, cents: 5200 }]
		},
		{
			attempt: "IBC-1002",
			state: "held",
			fulfillment: "new",
			created_at: new Date(Date.now() - 1800000),
			items: [{ sku: "tee", name: "Club Tee", label: "Large", quantity: 1, cents: 2800 }]
		},
		{
			attempt: "IBC-1001",
			state: "expired",
			fulfillment: "new",
			created_at: new Date(Date.now() - 86400000),
			items: [{ sku: "cap", name: "Club Cap", label: "One size", quantity: 1, cents: 2400 }]
		}
	];
	function record(attempt: string, lines: CheckoutLine[]) {
		z.string().uuid().parse(attempt);
		if (orders.some((o) => o.attempt === attempt)) return;
		orders.unshift({
			attempt,
			state: "paid",
			fulfillment: "new",
			created_at: new Date(),
			items: lines.map((l) => ({
				name: l.product.name,
				label: l.variant.label,
				sku: l.variant.id,
				quantity: l.quantity,
				cents: l.product.priceCents
			}))
		});
	}
	function advance(id: string, from: z.infer<typeof step>) {
		const order = orders.find((o) => o.attempt === id);
		if (!order || order.state !== "paid" || order.fulfillment !== from)
			throw new ShopError("Order unavailable or already updated. Refresh the list.");
		order.fulfillment = nextStage(from);
	}
	return { record, advance, orders: () => structuredClone(orders) };
}
export const sample = demoOrders();
export function mayManage(locals: App.Locals) {
	return (
		!process.env.IBC_STRIPE_TEST_SECRET ||
		(!!locals.user?.id && locals.user.id === process.env.IBC_SHOP_MANAGER_ID)
	);
}
