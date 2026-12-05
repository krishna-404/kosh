import { db } from "@backend/db/db";
import { auth } from "@backend/modules/auth/auth.config";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { describe, expect, it } from "vitest";

// Email and password sit beside Google. These check the one place the two
// meet: a Google login linked onto an existing password login.

const signInWorks = async (email: string, password: string) =>
	auth.api
		.signInEmail({ body: { email, password } })
		.then(() => true)
		.catch(() => false);

const linkGoogle = async (userId: string) => {
	const ctx = await auth.$context;
	await ctx.internalAdapter.linkAccount({
		userId,
		providerId: "google",
		accountId: `google-${userId}`,
	});
};

const providers = async (userId: string) =>
	(await db.accounts.where({ userId }).pluck("providerId")).sort();

describe("email and password beside Google", () => {
	it("signs up and in with a password", async () => {
		const { user } = await createUserAndLogin();
		expect(await providers(user.id)).toEqual(["credential"]);
		expect(await signInWorks(user.email as string, "password123")).toBe(true);
		expect(await signInWorks(user.email as string, "wrong-password")).toBe(
			false,
		);
	});

	it("drops a password set before the address was confirmed when Google is linked", async () => {
		// A stranger signs up with someone else's address and sets a password…
		const { user } = await createUserAndLogin();
		expect(user.emailVerified).toBe(false);

		// …then the real owner continues with Google.
		await linkGoogle(user.id);

		expect(await providers(user.id)).toEqual(["google"]);
		expect(await db.sessions.where({ userId: user.id }).count()).toBe(0);
		expect(await signInWorks(user.email as string, "password123")).toBe(false);
	});

	it("keeps the password of a confirmed address when Google is linked", async () => {
		const { user } = await createUserAndLogin();
		await db.users.where({ id: user.id }).update({ emailVerified: true });

		await linkGoogle(user.id);

		expect(await providers(user.id)).toEqual(["credential", "google"]);
		expect(await signInWorks(user.email as string, "password123")).toBe(true);
	});

	it("sets a new password from a reset link", async () => {
		const { user } = await createUserAndLogin();
		const email = user.email as string;

		await auth.api.requestPasswordReset({
			body: { email, redirectTo: "/auth/reset-password" },
		});
		const token = await db.verifications
			.where({ value: user.id })
			.order({ createdAt: "DESC" })
			.get("identifier");
		const resetToken = token.replace(/^reset-password:/, "");

		await auth.api.resetPassword({
			body: { token: resetToken, newPassword: "a-new-password" },
		});

		expect(await signInWorks(email, "password123")).toBe(false);
		expect(await signInWorks(email, "a-new-password")).toBe(true);
	});
});
