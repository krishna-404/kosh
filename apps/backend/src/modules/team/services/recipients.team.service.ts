import { db } from "@backend/db/db";
import { superAdminEmailList } from "@backend/procedures/super_admin.procedure";

/**
 * Kosh's team: the logins whose confirmed address is in `SUPER_ADMIN_EMAILS`.
 * An address with no Kosh login yet gets nothing until its owner signs up.
 */
export async function teamUserIds(): Promise<string[]> {
	const emails = superAdminEmailList();
	if (emails.length === 0) return [];
	return db.users
		.where({ emailVerified: true })
		.where((q) =>
			q
				.fn("lower", ["email"])
				.type((t) => t.text())
				.in(emails),
		)
		.pluck("id");
}
