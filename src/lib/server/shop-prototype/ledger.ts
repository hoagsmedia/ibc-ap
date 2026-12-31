import { nextStage, type StaffOrder } from "./staff";
import postgres from "postgres";
import { ShopError } from "./catalog";
import { z } from "zod";

export type Item = {
	name?: string;
	label?: string;
	sku: string;
	price: string;
	quantity: number;
	cents: number;
};
type Order = {
	attempt: string;
	cart: string;
	origin: string;
	items: Item[];
	created_at: Date;
	session_id: string | null;
	state: "held" | "paid" | "expired";
};

export function localLedger(port: string) {
	if (port !== "55483") throw new Error("Expected a dedicated local sandbox port.");
	const sql = postgres({
		host: "127.0.0.1",
		port: 55483,
		database: "postgres",
		user: "ibc_test",
		ssl: false,
		max: 5,
		onnotice: () => {}
	});
	async function find(attempt: string) {
		z.string().uuid().parse(attempt);
		return (await sql<Order[]>`select * from ibc_test_orders where attempt=${attempt}`)[0];
	}
	async function stock() {
		const rows = await sql`select sku, available from ibc_test_stock`;
		return new Map<string, number>(rows.map((r) => [r.sku, r.available]));
	}
	async function save(entries: Map<string, number>) {
		await sql.begin(async (tx) => {
			for (const [sku, n] of [...entries].sort()) {
				const rows = await tx`insert into ibc_test_stock(sku,available) values (${sku},${n})
 on conflict(sku) do update set available=excluded.available where ibc_test_stock.held=0 returning sku`;
				if (!rows.length)
					throw new ShopError("Stock is reserved. Retry this edit after checkout settles.");
			}
		});
	}
	async function reserve(attempt: string, cart: string, origin: string, items: Item[]) {
		z.string().uuid().parse(attempt);
		if (!items.length) throw new ShopError("Empty bag.");
		return sql.begin(async (tx) => {
			const [created] = await tx<
				Order[]
			>`insert into ibc_test_orders(attempt,cart,origin,items) values
 (${attempt},${cart},${origin},${tx.json(items)}) on conflict do nothing returning *`;
			if (!created) {
				const [prior] = await tx<Order[]>`select * from ibc_test_orders where attempt=${attempt}`;
				if (prior.cart !== cart || prior.origin !== origin)
					throw new ShopError("Checkout attempt changed.");
				return prior;
			}
			for (const { sku, quantity: q } of [...items].sort((a, b) => a.sku.localeCompare(b.sku))) {
				z.number().int().min(1).max(10).parse(q);
				const updated = await tx`update ibc_test_stock set available=available-${q}, held=held+${q}
 where sku=${sku} and available>=${q} returning sku`;
				if (!updated.length)
					throw new ShopError("An item is no longer available in that quantity.");
			}
			return created;
		});
	}
	async function bind(attempt: string, id: string) {
		const rows =
			await sql`update ibc_test_orders set session_id=${id} where attempt=${attempt} and state='held'
 and (session_id is null or session_id=${id}) returning attempt`;
		if (!rows.length) throw new ShopError("Checkout already settled or session mismatch.");
	}
	async function settle(attempt: string, id: string, state: "paid" | "expired") {
		return sql.begin(async (tx) => {
			const [order] = await tx<
				Order[]
			>`select * from ibc_test_orders where attempt=${attempt} for update`;
			if (!order || (order.session_id && order.session_id !== id))
				throw new Error("Session mismatch");
			if (order.state === state) return false;
			if (order.state !== "held") throw new Error("Conflicting terminal states");
			for (const { sku, quantity: q } of order.items.sort((a, b) => a.sku.localeCompare(b.sku))) {
				const changed =
					await tx`update ibc_test_stock set held=held-${q},available=available+${state === "expired" ? q : 0} where sku=${sku} returning sku`;
				if (!changed.length) throw new Error("Missing stock");
			}
			await tx`update ibc_test_orders set session_id=${id},state=${state},settled_at=now() where attempt=${attempt}`;
			return true;
		});
	}
	async function orders() {
		return await sql<
			StaffOrder[]
		>`select attempt,created_at,items,state,fulfillment from ibc_test_orders order by created_at desc,attempt desc`;
	}
	async function advance(id: string, from: "new" | "packed", actor: string) {
		z.string().uuid().parse(id);
		const changed =
			await sql`update ibc_test_orders set fulfillment=${nextStage(from)},updated_by=${actor},updated_at=now()
 where attempt=${id} and state='paid' and fulfillment=${from} returning attempt`;
		if (!changed.length)
			throw new ShopError("Order unavailable or already updated. Refresh the list.");
	}
	async function held() {
		const rows = await sql`select sku,held from ibc_test_stock where held>0`;
		return Object.fromEntries(rows.map((r) => [r.sku, Number(r.held)])) as Record<string, number>;
	}
	return {
		orders,
		advance,
		held,
		find,
		stock,
		save,
		reserve,
		bind,
		settle,
		close: () => sql.end()
	};
}
export type Ledger = ReturnType<typeof localLedger>;
let current: Ledger | undefined;
export function sandboxLedger() {
	return (current ??= localLedger(process.env.IBC_SHOP_TEST_PORT ?? ""));
}
