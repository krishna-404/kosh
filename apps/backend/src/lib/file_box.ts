import {
	createCipheriv,
	createDecipheriv,
	hkdfSync,
	randomBytes,
} from "node:crypto";
import { env } from "@backend/configs/env.config";

/**
 * Seal and open whole files (uploaded statements, a broker's answers kept as
 * evidence) with AES-256-GCM, so a copy of the database or its backups alone
 * does not show anyone's statements. The key is `STATEMENTS_KEY` (32 bytes,
 * base64) when set, else derived from `BETTER_AUTH_SECRET`: changing that
 * secret without setting this one leaves the kept files unreadable (the
 * figures do not need them; they are the trail back to what was uploaded).
 *
 * Sealed form: version byte 1 ‖ iv (12) ‖ tag (16) ‖ ciphertext.
 */

const VERSION = 1;
let cached: Buffer | null = null;

function key(): Buffer {
	if (cached) return cached;
	const given = env.STATEMENTS_KEY;
	if (given) {
		const raw = Buffer.from(given, "base64");
		if (raw.length !== 32)
			throw new Error("STATEMENTS_KEY must be 32 bytes, base64");
		cached = raw;
	} else {
		cached = Buffer.from(
			hkdfSync("sha256", env.BETTER_AUTH_SECRET, "kosh", "statements v1", 32),
		);
	}
	return cached;
}

export function sealBytes(plain: Uint8Array): Buffer {
	const iv = randomBytes(12);
	const cipher = createCipheriv("aes-256-gcm", key(), iv);
	const body = Buffer.concat([cipher.update(plain), cipher.final()]);
	return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), body]);
}

/** The file as it was uploaded. Throws when the bytes were not sealed with this key. */
export function openBytes(sealed: Uint8Array): Buffer {
	const raw = Buffer.from(sealed);
	if (raw[0] !== VERSION) throw new Error("Unknown sealed file format");
	const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(1, 13));
	decipher.setAuthTag(raw.subarray(13, 29));
	return Buffer.concat([decipher.update(raw.subarray(29)), decipher.final()]);
}
