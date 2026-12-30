import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, test } from "vitest";
import QuestionForm from "./QuestionForm.svelte";

const saved = {
	question: "Best beer?",
	options: ["Ale", "Lager", "Stout"],
	correct_option: 2,
	explanation: null
};
const submitted = (container: HTMLElement) => {
	const data = new FormData(container.querySelector("form")!);
	return { options: data.getAll("option"), correct: data.get("correct_option") };
};

describe("QuestionForm", () => {
	test("starts a new question with four blank answers and none marked correct", () => {
		const { container } = render(QuestionForm, { title: "Add", description: "" });
		expect(submitted(container)).toEqual({ options: ["", "", "", ""], correct: null });
	});

	test("keeps the right answer marked when an earlier one is removed", async () => {
		const { container } = render(QuestionForm, { title: "Edit", description: "", question: saved });
		expect(submitted(container)).toEqual({ options: ["Ale", "Lager", "Stout"], correct: "2" });
		await fireEvent.click(screen.getByRole("button", { name: "Remove answer 1" }));
		expect(submitted(container)).toEqual({ options: ["Lager", "Stout"], correct: "1" });
		expect(screen.getByRole("button", { name: "Remove answer 1" })).toBeDisabled();
	});

	test("makes the admin choose again when the correct answer is removed", async () => {
		const { container } = render(QuestionForm, { title: "Edit", description: "", question: saved });
		await fireEvent.click(screen.getByRole("button", { name: "Remove answer 3" }));
		await fireEvent.click(screen.getByRole("button", { name: "Add answer" }));
		expect(submitted(container)).toEqual({ options: ["Ale", "Lager", ""], correct: null });
	});

	test("shows why a save failed", () => {
		render(QuestionForm, { title: "Edit", description: "", question: saved, message: "Too long." });
		expect(screen.getByRole("alert")).toHaveTextContent("Too long.");
	});
});
