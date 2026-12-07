import type { Scope } from "@connected-repo/zod-schemas/kosh/money.zod";
import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";
import { useSpan } from "./view.queries";

/**
 * Which accounts a money page is looking at. It lives in the address
 * (`?in=group:01H…`), so a selection can be bookmarked, opened in a new tab,
 * and kept when moving between Overview and Holdings. "Everything" is the
 * plain address. Over what time is the header's (`view.queries.ts`), kept
 * with the login rather than in the address.
 */
const SCOPE_PARAM = "in";

export const EVERYTHING: Scope = { kind: "everything" };

export const scopeToParam = (scope: Scope): string | null =>
	scope.kind === "everything" ? null : `${scope.kind}:${scope.id}`;

export const scopeFromParam = (raw: string | null): Scope => {
	const [kind, id] = (raw ?? "").split(":");
	return id && (kind === "group" || kind === "holder" || kind === "account") ? { kind, id } : EVERYTHING;
};

/** The query string that carries a scope to another money page ("" for everything). */
export const scopeSearch = (scope: Scope): string => {
	const param = scopeToParam(scope);
	return param ? `?${new URLSearchParams({ [SCOPE_PARAM]: param }).toString()}` : "";
};

export const sameScope = (a: Scope, b: Scope): boolean => scopeToParam(a) === scopeToParam(b);

/** The scope in the address and how to change it, with the header's period. */
export const useScope = () => {
	const [params, setParams] = useSearchParams();
	const scopeRaw = params.get(SCOPE_PARAM);
	const scope = useMemo(() => scopeFromParam(scopeRaw), [scopeRaw]);
	const span = useSpan();

	const set = useCallback(
		(key: string, value: string | null) =>
			setParams(
				(current) => {
					const next = new URLSearchParams(current);
					if (value === null) next.delete(key);
					else next.set(key, value);
					return next;
				},
				{ replace: true },
			),
		[setParams],
	);
	const setScope = useCallback((next: Scope) => set(SCOPE_PARAM, scopeToParam(next)), [set]);

	return { scope, span, period: span.period, setScope, search: scopeSearch(scope) };
};
