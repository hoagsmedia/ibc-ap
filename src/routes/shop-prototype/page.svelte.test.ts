import { describe, test, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/svelte";
import Page from "./+page.svelte";

const data = {
	user: null,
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
		expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Good times.");
		const add = screen.getByRole("button", { name: "Add to bag" });
		await fireEvent.click(add);
		expect(add).toBeDisabled();
		expect(screen.getByRole("button", { name: "Preview checkout" })).toBeEnabled();
		expect(screen.getAllByText("$28.00").length).toBeGreaterThanOrEqual(2);
		await fireEvent.click(screen.getByRole("button", { name: "Remove one Club Tee" }));
		expect(screen.getByRole("button", { name: "Preview checkout" })).toBeDisabled();
	});
	test("opens the inventory editor for current product", async () => {
		render(Page, { data, form: null });
		await fireEvent.click(screen.getByRole("button", { name: "Manage inventory" }));
		expect(screen.getByRole("heading", { name: "Manage merchandise" })).toBeInTheDocument();
		await fireEvent.click(screen.getByRole("button", { name: "Edit" }));
		expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Club Tee");
		expect(screen.getByRole("button", { name: "Save product" })).toBeInTheDocument();
	});
});
