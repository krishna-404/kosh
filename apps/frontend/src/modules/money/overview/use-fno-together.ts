import { VIEW_KINDS } from "@connected-repo/zod-schemas/users/view.zod";
import { useCallback } from "react";
import { useSetView, useView } from "../view.queries";

/**
 * Whether shares and F&O are added up: the header's F&O choice, kept with the
 * login. Off by default (ADR-032).
 */
export const useFnoTogether = (): [boolean, (on: boolean) => void] => {
	const { view } = useView();
	const { set } = useSetView();
	const on = view.kinds.includes("fno");
	const toggle = useCallback(
		(next: boolean) => {
			const kinds = VIEW_KINDS.filter((k) => (k === "fno" ? next : view.kinds.includes(k)));
			// At least one kind always counts.
			if (kinds.length > 0) set({ kinds });
		},
		[set, view.kinds],
	);
	return [on, toggle];
};
