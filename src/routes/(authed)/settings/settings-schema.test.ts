import { describe, expect, it } from "vitest";
import { profileSchema } from "./settings-schema";

describe("profileSchema", () => {
	it("accepts its own output, so a profile with blank fields can be saved again", () => {
		const saved = profileSchema.parse({ name: "Sample Person", phone: "", address: " 1 Main St " });
		expect(saved).toMatchObject({ phone: null, address: "1 Main St", bio: null });
		expect(profileSchema.parse(saved)).toEqual(saved);
	});
});
