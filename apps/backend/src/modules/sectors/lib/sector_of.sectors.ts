/** The sector that counts for a share: a superadmin's choice, else the broker's. */
export const sectorOf = (i: {
	sector: string | null;
	sectorChosen: string | null;
}): string | null => i.sectorChosen ?? i.sector;
