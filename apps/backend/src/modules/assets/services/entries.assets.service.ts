import { db } from "@backend/db/db";
import { onLedgerChanged } from "@backend/modules/metrics/services/ledger_changed";
import {
	requireAccess,
	requireAccountLevel,
} from "@backend/modules/portfolio/services/access.portfolio.service";
import type {
	AssetEntries,
	AssetEntryAdd,
} from "@connected-repo/zod-schemas/kosh/assets.zod";
import { ORPCError } from "@orpc/server";

// What a person enters for something no broker reports. Anyone who can see
// the account reads the entries; whoever can edit it adds or removes one.
// Every change is a change to the account's history: its figures are worked
// out again and everyone looking is told (`onLedgerChanged`).

const notFound = () =>
	new ORPCError("NOT_FOUND", { status: 404, message: "Not found" });

/** The account, if it is a hand-entered asset the caller can see. */
async function assetAccount(accountId: string) {
	const account = await db.brokerAccounts
		.where({ id: accountId })
		.select("id", "assetKind")
		.takeOptional();
	if (!account?.assetKind) throw notFound();
	return { id: account.id, assetKind: account.assetKind };
}

export async function listEntries(accountId: string): Promise<AssetEntries> {
	requireAccountLevel(accountId, "view");
	const account = await assetAccount(accountId);
	const rows = await db.assetEntries
		.where({ accountId })
		.order({ entryDate: "DESC", createdAt: "DESC" })
		.select(
			"id",
			"kind",
			"entryDate",
			"amount",
			"note",
			"createdAt",
			"createdByUserId",
		);
	const userIds = [
		...new Set(
			rows.flatMap((r) => (r.createdByUserId ? [r.createdByUserId] : [])),
		),
	];
	const names = new Map(
		userIds.length === 0
			? []
			: (
					await db.users.where({ id: { in: userIds } }).select("id", "name")
				).map((u) => [u.id, u.name]),
	);
	const entries = rows.map((r) => ({
		id: r.id,
		kind: r.kind,
		date: r.entryDate,
		amount: String(r.amount),
		note: r.note,
		byName: r.createdByUserId ? (names.get(r.createdByUserId) ?? null) : null,
		createdAt: r.createdAt,
	}));
	return {
		kind: account.assetKind,
		entries,
		valuedOn: entries.find((e) => e.kind === "value")?.date ?? null,
	};
}

export async function addEntry(input: AssetEntryAdd): Promise<{ id: string }> {
	const { userId } = requireAccess();
	requireAccountLevel(input.accountId, "edit");
	await assetAccount(input.accountId);
	const id = await db.$transaction(async () => {
		const entry = await db.assetEntries.create({
			accountId: input.accountId,
			kind: input.kind,
			entryDate: input.date,
			amount: input.amount.toFixed(2),
			note: input.note || null,
			createdByUserId: userId,
		});
		await onLedgerChanged(input.accountId);
		return entry.id;
	});
	return { id };
}

export async function removeEntry(entryId: string): Promise<void> {
	const entry = await db.assetEntries
		.where({ id: entryId })
		.select("id", "accountId")
		.takeOptional();
	if (!entry) throw notFound();
	requireAccountLevel(entry.accountId, "edit");
	await db.$transaction(async () => {
		await db.assetEntries.where({ id: entry.id }).delete();
		await onLedgerChanged(entry.accountId);
	});
}
