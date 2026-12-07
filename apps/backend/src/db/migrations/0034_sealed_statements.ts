import { change } from "../db_script";

// Uploaded statements are kept sealed (AES-256-GCM, lib/file_box.ts). Files
// kept before then are marked unsealed; the server seals them at start.

change(async (db) => {
	await db.changeTable("import_files", (t) => ({
		sealed: t.add(t.boolean().default(false)),
	}));
});
