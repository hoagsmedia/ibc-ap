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
type Order = Omit<StaffOrder, "items"> & {
	payment_intent: string | null;
	refund_id: string | null;
	refund_by: string | null;
	attempt: string;
	cart: string;
	origin: string;
	items: Item[];
	created_at: Date;
	session_id: string | null;
	state: "held" | "paid" | "expired";
};

export function localLedger(port: string, socketDir?: string) {
	if (port !== "55483") throw new Error("Expected a dedicated local sandbox port.");
	// The launcher supplies a private socket. Tests default to a separate disposable TCP cluster.
	if (socketDir !== undefined && !/^\/tmp\/ibc-shop-[a-zA-Z0-9]{6}$/.test(socketDir))
		throw new Error("Expected a private sandbox socket directory.");
	const sql = postgres({
		host: socketDir ?? "127.0.0.1",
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
	async function settle(
		attempt: string,
		id: string,
		state: "paid" | "expired",
		intent: string | null = null
	) {
		return sql.begin(async (tx) => {
			const [order] = await tx<
				Order[]
			>`select * from ibc_test_orders where attempt=${attempt} for update`;
			if (!order || (order.session_id && order.session_id !== id))
				throw new Error("Session mismatch");
			if (order.state === state) {
				if (intent && order.payment_intent && intent !== order.payment_intent)
					throw new Error("Payment mismatch");
				if (intent && !order.payment_intent)
					await tx`update ibc_test_orders set payment_intent=${intent} where attempt=${attempt}`;
				return false;
			}
			if (order.state !== "held") throw new Error("Conflicting terminal states");
			for (const { sku, quantity: q } of order.items.sort((a, b) => a.sku.localeCompare(b.sku))) {
				const changed =
					await tx`update ibc_test_stock set held=held-${q},available=available+${state === "expired" ? q : 0} where sku=${sku} returning sku`;
				if (!changed.length) throw new Error("Missing stock");
			}
			await tx`update ibc_test_orders set payment_intent=${intent},session_id=${id},state=${state},settled_at=now() where attempt=${attempt}`;
			return true;
		});
	}
	async function beginCreate(attempt: string) {
		const [row] = await sql`update ibc_test_orders set create_requests=create_requests+1
			where attempt=${attempt} and state='held' returning create_requests`;
		if (!row) throw new ShopError("Reservation already closed.");
		return row.create_requests;
	}
	async function rejectCreate(attempt: string) {
		return sql.begin(async (tx) => {
			const [order] = await tx<Order[]>`update ibc_test_orders set state='expired',settled_at=now()
				where attempt=${attempt} and state='held' and session_id is null and create_requests=1 returning *`;
			if (!order) return false;
			for (const item of order.items.sort((a, b) => a.sku.localeCompare(b.sku))) {
				const rows =
					await tx`update ibc_test_stock set held=held-${item.quantity},available=available+${item.quantity} where sku=${item.sku} returning sku`;
				if (!rows.length) throw new Error("Missing stock");
			}
			return true;
		});
	}
	async function due() {
		return sql<Order[]>`update ibc_test_orders set checked_at=now() where attempt in (
			select attempt from ibc_test_orders where ((state='held' and created_at < now()-interval '1 hour')
			or (refund_status='pending' and refund_id is not null)) and (checked_at is null or checked_at < now()-interval '1 minute')
			order by checked_at nulls first,created_at limit 5 for update skip locked) returning *`;
	}
	async function beginRefund(attempt: string, actor: string, stage: StaffOrder["fulfillment"]) {
		const [row] = await sql<Order[]>`update ibc_test_orders set refund_status='pending',
			refund_by=coalesce(refund_by,${actor}),refund_at=coalesce(refund_at,now())
			where attempt=${attempt} and state='paid' and payment_intent is not null and fulfillment=${stage}
			and (refund_status is null or refund_status='pending') returning *`;
		if (!row) throw new ShopError("Order changed or refund already processed. Refresh orders.");
		return row;
	}
	async function applyRefund(
		attempt: string,
		id: string,
		status: "pending" | "failed" | "succeeded"
	) {
		return sql.begin(async (tx) => {
			const [row] = await tx<
				Order[]
			>`select * from ibc_test_orders where attempt=${attempt} for update`;
			if (
				!row ||
				row.state !== "paid" ||
				!row.refund_status ||
				(row.refund_id && row.refund_id !== id)
			)
				throw new Error("Unexpected refund");
			if (row.refund_status !== "pending") return false;
			await tx`update ibc_test_orders set refund_id=${id},refund_status=${status},refund_at=now() where attempt=${attempt}`;
			if (status !== "succeeded" || row.fulfillment === "fulfilled") return false;
			for (const item of row.items.sort((a, b) => a.sku.localeCompare(b.sku))) {
				const rows =
					await tx`update ibc_test_stock set available=available+${item.quantity} where sku=${item.sku} returning sku`;
				if (!rows.length) throw new Error("Missing stock");
			}
			return true;
		});
	}
	async function orders() {
		return await sql<
			StaffOrder[]
		>`select attempt,created_at,items,state,fulfillment,refund_status,session_id is null as unbound from ibc_test_orders order by created_at desc,attempt desc`;
	}
	async function advance(id: string, from: "new" | "packed", actor: string) {
		z.string().uuid().parse(id);
		const changed =
			await sql`update ibc_test_orders set fulfillment=${nextStage(from)},updated_by=${actor},updated_at=now()
 where attempt=${id} and state='paid' and refund_status is null and fulfillment=${from} returning attempt`;
		if (!changed.length)
			throw new ShopError("Order unavailable or already updated. Refresh the list.");
	}
	async function held() {
		const rows = await sql`select sku,held from ibc_test_stock where held>0`;
		return Object.fromEntries(rows.map((r) => [r.sku, Number(r.held)])) as Record<string, number>;
	}
	return {
		beginCreate,
		rejectCreate,
		due,
		beginRefund,
		applyRefund,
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
	return (current ??= localLedger(
		process.env.IBC_SHOP_TEST_PORT ?? "",
		process.env.IBC_SHOP_SOCKET_DIR
	));
}
