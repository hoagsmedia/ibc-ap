import { describe, test, expect } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/svelte";
import Page from "./+page.svelte";

const data = {
	user: null,
	manager: true,
	orders: [],
	reserved: {},
	shopPrototypeEnabled: true,
	products: [
		{
			id: "tee",
			name: "Club Tee",
			description: "Example",
			priceCents: 2800,
			category: "Apparel" as const,
			image: "",
			variants: [
				{ id: "s", label: "Small", stock: 1 },
				{ id: "l", label: "Large", stock: 0 }
			]
		}
	],
	stripeConfigured: false,
	checkout: null
};

describe("merchandise prototype interface", () => {
	test("adds a product, updates subtotal, and caps quantity at available stock", async () => {
		render(Page, { data, form: null });
		expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Club shop");
		const add = screen.getByRole("button", { name: "Add to bag" });
		await fireEvent.click(add);
		expect(add).toBeDisabled();
		expect(screen.getByRole("button", { name: "Preview checkout" })).toBeEnabled();
		expect(screen.getAllByText("$28.00").length).toBeGreaterThanOrEqual(2);
		await fireEvent.click(screen.getByRole("button", { name: "Remove one Club Tee, Small" }));
		expect(screen.getByRole("button", { name: "Preview checkout" })).toBeDisabled();
	});
	test("opens the inventory editor for current product", async () => {
		render(Page, { data, form: null });
		await fireEvent.click(screen.getByRole("button", { name: "Manage inventory" }));
		expect(screen.getByRole("heading", { name: "Manage merchandise" })).toBeInTheDocument();
		await fireEvent.click(screen.getByRole("button", { name: "Edit Club Tee" }));
		expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Club Tee");
		expect(screen.getByRole("button", { name: "Save product" })).toBeInTheDocument();
	});
});

test("hides both staff screens for a storefront visitor", () => {
	render(Page, { data: { ...data, manager: false, stripeConfigured: true }, form: null });
	expect(screen.queryByRole("button", { name: "Manage inventory" })).toBeNull();
	expect(screen.queryByRole("button", { name: "Orders" })).toBeNull();
});
test("adds structured option rows and filters to sold-out items", async () => {
	render(Page, { data, form: null });
	await fireEvent.click(screen.getByRole("button", { name: "Manage inventory" }));
	await fireEvent.click(screen.getByRole("button", { name: "Low stock 1" }));
	await fireEvent.click(screen.getByRole("button", { name: "Sold out 1" }));
	await fireEvent.click(screen.getByRole("button", { name: "Edit Club Tee" }));
	await fireEvent.click(screen.getByRole("button", { name: "Add option" }));
	expect(screen.getByLabelText("Option 3")).toHaveValue("");
	expect(screen.getAllByLabelText("Available")).toHaveLength(3);
});

test.each(["held", "paid"] as const)(
	"requires explicit confirmation for %s sandbox operations",
	async (state) => {
		const order = {
			attempt: "abcd1234",
			state,
			created_at: new Date(),
			fulfillment: "new" as const,
			items: [{ sku: "tee", quantity: 1, cents: 1200 }]
		};
		render(Page, { data: { ...data, stripeConfigured: true, orders: [order] }, form: null });
		await fireEvent.click(screen.getByRole("button", { name: "Orders" }));
		await fireEvent.click(screen.getByRole("button", { name: /ABCD1234/ }));
		const button = screen.getByRole("button", {
			name: state === "paid" ? "Refund $12.00" : "Expire checkout"
		});
		expect(button).toHaveAttribute("type", "button");
		await fireEvent.click(button);
		const confirm = screen.getByRole("button", {
			name: state === "paid" ? "Confirm refund $12.00" : "Confirm expiry"
		});
		expect(confirm).toHaveAttribute("value", state === "paid" ? "refund" : "expire");
		const dialog = within(screen.getByRole("dialog"));
		expect(dialog.getByText("Order #ABCD1234")).toBeInTheDocument();
		await fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
		await waitFor(() => expect(confirm).not.toBeInTheDocument());
	}
);

test("marks sold-out options and blocks products with nothing left", () => {
	const [tee] = data.products;
	const cap = {
		...tee,
		id: "cap",
		name: "Club Cap",
		variants: [{ id: "one", label: "One size", stock: 0 }]
	};
	render(Page, { data: { ...data, products: [tee, cap] }, form: null });
	expect(screen.getByRole("radio", { name: "Small" })).toBeChecked();
	expect(screen.getByRole("radio", { name: /Large\s*, sold out/ })).toBeDisabled();
	expect(screen.getByText("Only 1 left")).toBeInTheDocument();
	expect(screen.getByRole("button", { name: "Sold out" })).toBeDisabled();
});

test("falls back to an illustration when a product photo fails", async () => {
	const products = [{ ...data.products[0], image: "https://example.test/tee.jpg" }];
	render(Page, { data: { ...data, products }, form: null });
	await fireEvent.error(screen.getByRole("img", { name: "Club Tee" }));
	expect(screen.getByRole("img", { name: "Club Tee, illustration" })).toBeInTheDocument();
});

test("explains a bag line whose stock dropped and lets the shopper lower it", async () => {
	const stocked = (stock: number) => ({
		...data,
		products: [{ ...data.products[0], variants: [{ id: "s", label: "Small", stock }] }]
	});
	const { rerender } = render(Page, { data: stocked(3), form: null });
	for (let i = 0; i < 3; i++)
		await fireEvent.click(screen.getByRole("button", { name: "Add to bag" }));
	await rerender({ data: stocked(1) });
	expect(screen.getByText(/Only 1 left. Lower the quantity/)).toBeInTheDocument();
	expect(screen.getByRole("button", { name: "Preview checkout" })).toBeDisabled();
	const less = screen.getByRole("button", { name: "Remove one Club Tee, Small" });
	await fireEvent.click(less);
	await fireEvent.click(less);
	expect(screen.getByRole("button", { name: "Preview checkout" })).toBeEnabled();
});

test("lets the shopper drop an item the shop no longer sells", async () => {
	const { rerender } = render(Page, { data, form: null });
	await fireEvent.click(screen.getByRole("button", { name: "Add to bag" }));
	await rerender({ data: { ...data, products: [] } });
	expect(screen.getByRole("button", { name: "Preview checkout" })).toBeDisabled();
	await fireEvent.click(screen.getByRole("button", { name: "Remove from bag" }));
	expect(screen.getByText(/Your bag is empty/)).toBeInTheDocument();
});

test("shows empty states for shoppers and staff", async () => {
	render(Page, { data: { ...data, products: [] }, form: null });
	expect(screen.getByRole("heading", { name: "Nothing on the shelf yet" })).toBeInTheDocument();
	await fireEvent.click(screen.getByRole("button", { name: "Manage inventory" }));
	expect(screen.getByText(/No merchandise yet/)).toBeInTheDocument();
	await fireEvent.click(screen.getByRole("button", { name: "Orders" }));
	expect(screen.getByText(/No orders yet/)).toBeInTheDocument();
});

test("filters orders by status and confirms before fulfilling", async () => {
	const order = (attempt: string, fulfillment: "new" | "packed") => ({
		attempt,
		state: "paid" as const,
		created_at: new Date(),
		fulfillment,
		items: [{ sku: "tee", name: "Club Tee", quantity: 2, cents: 2800 }]
	});
	render(Page, {
		data: { ...data, orders: [order("aaaa1111", "new"), order("bbbb2222", "packed")] },
		form: null
	});
	await fireEvent.click(screen.getByRole("button", { name: "Orders" }));
	await fireEvent.click(screen.getByRole("button", { name: "Packed 1" }));
	expect(screen.queryByRole("button", { name: /AAAA1111/ })).toBeNull();
	await fireEvent.click(screen.getByRole("button", { name: /BBBB2222/ }));
	expect(screen.queryByRole("button", { name: /Refund/ })).toBeNull();
	await fireEvent.click(screen.getByRole("button", { name: "Mark fulfilled" }));
	expect(screen.getByRole("button", { name: "Confirm fulfillment" })).toHaveAttribute(
		"type",
		"submit"
	);
});
