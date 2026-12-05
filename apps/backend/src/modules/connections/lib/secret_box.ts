import {
	createCipheriv,
	createDecipheriv,
	hkdfSync,
	randomBytes,
} from "node:crypto";
import { env } from "@backend/configs/env.config";

/**
 * Seal and open short secrets (a broker's API key, secret and access token)
 * with AES-256-GCM. The key is `BROKER_CREDENTIALS_KEY` (32 bytes, base64)
 * when set, else derived from `BETTER_AUTH_SECRET` — so changing that secret
 * without setting this one means every broker has to be set up again.
 *
 * Sealed form: "v1:" + base64(iv ‖ tag ‖ ciphertext).
 */

let cached: Buffer | null = null;

function key(): Buffer {
	if (cached) return cached;
	const given = env.BROKER_CREDENTIALS_KEY;
	if (given) {
		const raw = Buffer.from(given, "base64");
		if (raw.length !== 32)
			throw new Error("BROKER_CREDENTIALS_KEY must be 32 bytes, base64");
		cached = raw;
	} else {
		cached = Buffer.from(
			hkdfSync(
				"sha256",
				env.BETTER_AUTH_SECRET,
				"kosh",
				"broker credentials v1",
				32,
			),
		);
	}
	return cached;
}

export function seal(plain: string): string {
	const iv = randomBytes(12);
	const cipher = createCipheriv("aes-256-gcm", key(), iv);
	const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
	return `v1:${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64")}`;
}

export function open(sealed: string): string {
	if (!sealed.startsWith("v1:")) throw new Error("Unknown sealed format");
	const raw = Buffer.from(sealed.slice(3), "base64");
	const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
	decipher.setAuthTag(raw.subarray(12, 28));
	return Buffer.concat([
		decipher.update(raw.subarray(28)),
		decipher.final(),
	]).toString("utf8");
}
