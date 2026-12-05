import { describe, expect, it } from "vitest";
import { scrollToShow } from "./use-focused-field-visible";

const band = { top: 72, bottom: 400 };

describe("scrollToShow", () => {
	it("leaves a field already in the visible band alone", () => {
		expect(scrollToShow({ top: 200, bottom: 248 }, band)).toBe(0);
	});

	it("brings a field under the keyboard up to the middle of the band", () => {
		expect(scrollToShow({ top: 600, bottom: 648 }, band)).toBe(388);
	});

	it("brings a field above the band down", () => {
		expect(scrollToShow({ top: 20, bottom: 68 }, band)).toBe(-192);
	});

	it("shows the top of a field taller than the band", () => {
		expect(scrollToShow({ top: 500, bottom: 1000 }, band)).toBe(428);
	});
});
