/**
 * What each screen says before it has anything to show. Written as the
 * lasting empty state for someone who has added nothing yet — not as a
 * note about what is still being built.
 */
export const EMPTY = {
	overview: {
		title: "Your money, in one place",
		body: "Add the people in your family, then their broker accounts. Once statements are in, you’ll see what it’s all worth and how it’s doing.",
		action: "Go to Accounts and people",
	},
	holdings: {
		title: "Nothing held yet",
		body: "Shares and funds appear here once an account has statements.",
		action: "Go to Accounts and people",
	},
	groups: {
		title: "No groups yet",
		body: "Put accounts together — the family, a fund manager’s, your own — and compare them. Only you see your groups.",
	},
	accounts: {
		title: "Start with one person",
		body: "Add the first person whose investments you want to see here — probably you. Then add their broker accounts.",
	},
	shared: {
		title: "Nothing is shared with you yet",
		body: "When someone shares an account with you, it appears here with what you can do with it. They need to use the email address you sign in with.",
	},
	access: {
		title: "Nobody else can see your accounts",
		body: "When you share an account, this page shows every person and exactly what they can see — account by account.",
	},
	activity: {
		title: "Nothing has happened yet",
		body: "Uploads, answers and sharing changes appear here, with who did each and when.",
	},
} as const;
