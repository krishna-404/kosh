import { z } from "zod";
import { accessTargetZod } from "./people.zod.js";

// Handing an account, or all of a holder's accounts, to someone who uses
// Kosh: the owner offers, the person it is for accepts or declines. Once
// accepted they are an owner and the giver steps off (keeping View if they
// chose to). Everyone else's access stays as it was.

export const HANDOVER_ENDS = [
	"accepted",
	"declined",
	"cancelled",
	"replaced",
	"void",
] as const;
export type HandoverEnd = (typeof HANDOVER_ENDS)[number];

export const handoverOfferZod = z.object({
	target: accessTargetZod,
	email: z.email().max(320),
	/** Keep View on it once they accept. */
	keepView: z.boolean().default(false),
});
export type HandoverOffer = z.infer<typeof handoverOfferZod>;

export const handoverZod = z.object({
	id: z.string(),
	/** `in`: offered to the caller; `out`: the caller offered it. */
	direction: z.enum(["in", "out"]),
	target: z.object({
		kind: z.enum(["account", "holder"]),
		id: z.string(),
		/** The account's name, or the holder's ("all of Asha's accounts" is the screen's to say). */
		label: z.string(),
	}),
	from: z.object({ userId: z.string(), name: z.string() }),
	to: z.object({ userId: z.string(), name: z.string(), email: z.string() }),
	keepView: z.boolean(),
	createdAt: z.number(),
	expiresAt: z.number(),
});
export type Handover = z.infer<typeof handoverZod>;

export const handoverIdZod = z.object({ handoverId: z.string() });
