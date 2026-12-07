import type { Flow } from "@connected-repo/finance-math/flows";
import { xirr } from "@connected-repo/finance-math/xirr";

/** A money-weighted rate a year for these flows, or null when there is none to give. */
export const rate = (flows: Flow[]): number | null => {
	if (flows.length < 2) return null;
	try {
		const result = xirr(flows);
		return result.status === "converged" || result.status === "multiple_roots"
			? result.rate
			: null;
	} catch {
		return null;
	}
};
