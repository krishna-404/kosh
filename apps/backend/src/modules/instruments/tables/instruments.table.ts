import { BaseTable } from "@backend/db/base_table";

/**
 * Layer 2 instrument master: one row per economic asset, stable across
 * name/symbol changes (renames land in instrument_aliases; identity across
 * corporate events lands in instrument_links, a later milestone). GLOBAL
 * reference data — deliberately not family-scoped.
 * See docs/kosh/02-domain-model.md §3.
 */
export class InstrumentTable extends BaseTable {
	readonly table = "instruments";

	columns = this.setColumns((t) => ({
		id: t.ulidWithDefault().primaryKey(),
		kind: t.instrumentKindEnum(),
		// Equities/ETFs/MF/bonds; null for crypto/index. ISIN wins over every
		// other resolution path.
		isin: t.string(12).unique().nullable(),
		// Current primary symbol (or coin ticker / index name).
		symbolCanonical: t.string(),
		name: t.string(),
		// Quote currency (INR; USD for US stocks; etc.).
		currency: t.string(3),
		// 'NSE', 'NYSE', '24x7' (crypto).
		exchangeCalendar: t.string().nullable(),
		amfiCode: t.string().nullable(),
		/** A fixed handle for the benchmarks: "nifty50", "gold". */
		slug: t.string(40).nullable(),
		/** Where its price comes from: `nse` (bhavcopy), `amfi` (fund NAV), or not known yet. */
		priceSource: t.string(16).nullable(),
		/** Prices are wanted from this day on; null while nothing holds it. */
		trackedSince: t.date().nullable(),
		/** The first and last day a price is held for. */
		pricedFrom: t.date().nullable(),
		pricedThrough: t.date().nullable(),
		/**
		 * The sector a broker's holdings statement files it under ("IT",
		 * "FMCG"), as the broker writes it; the newest statement wins. Null
		 * while no statement has named one (`imports/services/sectors.imports.service.ts`).
		 * The sector that counts is `sectorChosen ?? sector`.
		 */
		sector: t.string(120).nullable(),
		/**
		 * A superadmin's choice of sector, which wins over the broker's
		 * (`sectors/services/shares.sectors.service.ts`); cleared, the broker's
		 * applies again. No statement ever writes it.
		 */
		sectorChosen: t.string(120).nullable(),
		sectorChosenByUserId: t
			.uuid()
			.foreignKey("users", "id", { onUpdate: "RESTRICT", onDelete: "SET NULL" })
			.nullable(),
		sectorChosenAt: t.timestampNumber().nullable(),

		...t.timestampsAsNumbers(),
	}));
}
