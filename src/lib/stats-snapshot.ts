/** Totals shown on the stats pages, from the sum of all kegs' gallons. */
export function beerTotalsFromGallonSum(totalGallonsRaw: unknown) {
	const totalGallons = Number(totalGallonsRaw ?? 0);
	const g = Number.isFinite(totalGallons) ? totalGallons : 0;
	return {
		totalGallons: g,
		totalPintGlasses16oz: g * 8,
		totalBarrels55Gal: g / 55,
		sixPersonHotTubs450Gal: g / 450
	};
}

export type KegCreditsDisplay<Row> =
	| { mode: "all"; rows: Row[] }
	| { mode: "split"; top: Row[]; bottom: Row[] };

/** Top 5 + bottom 5 by `sort_order`; if there are 10 or fewer rows, returns a single list (no overlap). */
export function buildKegCreditsDisplay<Row extends { sort_order: number }>(
	allCredits: Row[]
): KegCreditsDisplay<Row> {
	const sorted = [...allCredits].sort((a, b) => a.sort_order - b.sort_order);
	const n = sorted.length;
	if (n === 0) return { mode: "all", rows: [] };
	if (n <= 10) return { mode: "all", rows: sorted };
	return {
		mode: "split",
		top: sorted.slice(0, 5),
		bottom: sorted.slice(-5)
	};
}
