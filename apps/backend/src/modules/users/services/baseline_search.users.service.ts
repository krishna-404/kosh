import { db } from "@backend/db/db";
import { NO_ROWS } from "@backend/lib/request-context";
import { searchFunds } from "@backend/modules/market-data/services/funds.market.service";
import { listBenchmarks } from "@backend/modules/market-data/services/prices.market.service";
import { requireAccess } from "@backend/modules/portfolio/services/access.portfolio.service";
import type { BaselineChoice } from "@connected-repo/zod-schemas/users/view.zod";
import { keyOf } from "./view.users.service";

// What can be picked to compare with, for a few typed letters: the indices
// Kosh tracks, the person's own accounts, people and groups, shares and funds
// Kosh prices, and funds from AMFI's list it does not price yet.

const LIMIT = 8;

const matches = (words: readonly string[], ...names: string[]) =>
	words.every((w) => names.some((n) => n.toLowerCase().includes(w)));

export async function searchBaselines(text: string): Promise<BaselineChoice[]> {
	const words = text.toLowerCase().split(/\s+/).filter(Boolean);
	const typed = words.join(" ");
	const out: BaselineChoice[] = [];

	for (const b of await listBenchmarks())
		if (matches(words, b.name, b.slug))
			out.push({
				ref: { kind: "benchmark", slug: b.slug },
				key: b.slug,
				name: b.name,
				kind: "index",
				waiting: false,
			});

	// The person's own money: everything, each person, account and group they can see.
	const visible = requireAccess().accountIds.filter((id) => id !== NO_ROWS);
	const [accounts, holders, groups] = await Promise.all([
		db.brokerAccounts
			.where({ id: { in: visible } })
			.order({ label: "ASC" })
			.select("id", "label", "personId"),
		db.persons.order({ displayName: "ASC" }).select("id", "displayName"),
		db.accountGroups.order({ name: "ASC" }).select("id", "name"),
	]);
	const own = [
		...groups.map((g) => ({ kind: "group" as const, id: g.id, name: g.name })),
		...holders
			.filter((h) => accounts.some((a) => a.personId === h.id))
			.map((h) => ({ kind: "holder" as const, id: h.id, name: h.displayName })),
		...accounts.map((a) => ({
			kind: "account" as const,
			id: a.id,
			name: a.label,
		})),
	];
	const yours: BaselineChoice[] = [
		{
			ref: { kind: "scope", scope: { kind: "everything" } },
			key: "s:everything",
			name: "Everything you can see",
			kind: "yours",
			waiting: false,
		},
		...own.map((s): BaselineChoice => {
			const ref = { kind: "scope" as const, scope: { kind: s.kind, id: s.id } };
			return {
				ref,
				key: keyOf(ref),
				name: s.name,
				kind: "yours",
				waiting: false,
			};
		}),
	];
	out.push(...yours.filter((c) => matches(words, c.name)).slice(0, LIMIT));

	if (typed.length < 2) return out;

	// Shares and funds Kosh already prices.
	const instruments = await db.instruments
		.where({ priceSource: { not: null }, slug: null })
		.whereOneOf(
			{ name: { contains: typed } },
			{ symbolCanonical: { contains: typed } },
			{ isin: typed.toUpperCase() },
		)
		.order({ name: "ASC" })
		.limit(LIMIT)
		.select(
			"id",
			"name",
			"symbolCanonical",
			"kind",
			"amfiCode",
			"pricedThrough",
		);
	for (const i of instruments)
		out.push({
			ref: { kind: "instrument", id: i.id },
			key: `i:${i.id}`,
			name: i.kind === "equity" ? `${i.name} (${i.symbolCanonical})` : i.name,
			kind: i.kind === "equity" ? "share" : "fund",
			waiting: i.pricedThrough === null,
		});

	// Funds from AMFI's list, index funds first; once picked, Kosh prices them.
	const priced = new Set(instruments.map((i) => i.amfiCode));
	for (const f of await searchFunds(typed, LIMIT))
		if (!priced.has(f.code))
			out.push({
				ref: { kind: "fund", code: f.code },
				key: `f:${f.code}`,
				name: f.name,
				kind: "fund",
				waiting: true,
			});
	return out;
}
