/**
 * Words for the Overview — the greeting, the hero, "how the money moved",
 * the scripts ahead of and behind the baseline, the groups card and the states
 * before there is anything to show. From the design's Overview and wording
 * boards; words every money page shares are in `money.copy.ts`.
 */

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

export const OVERVIEW = {
	// ─── Header ───────────────────────────────────────────────────────────
	greeting: {
		morning: "Good morning",
		afternoon: "Good afternoon",
		evening: "Good evening",
	},
	greet: (greeting: string, firstName: string): string => (firstName ? `${greeting}, ${firstName}` : greeting),
	/** The sentence under the greeting, by what is being looked at. */
	sub: {
		everything: "Here’s how all the money you can see is doing.",
		group: (name: string): string => `Here’s how the money in ${name} is doing.`,
		holder: (possessiveName: string): string => `Here’s how ${possessiveName} money is doing.`,
		account: (label: string): string => `Here’s how the money in ${label} is doing.`,
	},

	// ─── Chips ────────────────────────────────────────────────────────────
	/** After a chip's count, for screen readers only: "Everything · 6" reads "… 6 accounts". */
	chipUnit: (count: number): string => plural(count, " account", " accounts"),
	newGroup: "New group",

	// ─── Hero ─────────────────────────────────────────────────────────────
	valueToday: "Value today",
	people: (count: number): string => plural(count, "1 person", `${count} people`),
	sinceMonth: (month: string): string => `${month} – today`,
	yourReturn: "Your return (XIRR)",
	growthSoFar: "Growth so far",
	growthLower: "growth so far",
	notYearly: "not a yearly rate",
	today: "today",
	/** Under a figure the API could not give. */
	notWorkedOut: "not known yet",
	/** The phone's one line: "NIFTY on same money 12.8%". */
	onSameMoney: (name: string): string => `${name} on same money`,

	// Ahead of or behind each benchmark, drawn: one row each, the baseline first.
	standing: {
		title: "Same deposits and withdrawals, put in",
		level: "level",
	},

	// The ahead sentence (read out with the drawing). Amounts are set in bold by the screen.
	aheadOf: (name: string): string => ` of ${name}`,
	behindOf: (name: string): string => ` ${name}`,
	levelWith: (name: string): string => `Level with ${name}`,
	levelWithLower: (name: string): string => `level with ${name}`,
	and: " and ",
	comma: ", ",
	sameDeposits: ", on exactly the same deposits and withdrawals.",
	/** Why a benchmark has no figure here. */
	noFigureStartsLater: (name: string, date: string): string =>
		`Prices for ${name} start on ${date}, after this period begins, so it isn’t compared.`,
	noFigureLoading: (name: string): string => `Prices for ${name} are still coming in.`,
	noFigure: (name: string): string => `No ${name} prices yet, so it isn’t compared.`,
	pricesStart: (date: string): string => `its prices start ${date}`,

	// ─── How the money moved ──────────────────────────────────────────────
	moved: {
		title: "How the money moved",
		seeCashFlows: "Deposits and withdrawals",
		/** The answer, first: "You’ve made ₹7.02 L". */
		made: (amount: string): string => `You’ve made ${amount}`,
		lost: (amount: string): string => `You’re down ${amount}`,
		level: "No gain or loss so far",
		/** After the answer, when the period starts later than the beginning. */
		since: (date: string): string => `since ${date}`,
		nothing: "Nothing has gone in or come out yet.",
		/** The first bar: what went in. */
		putInRow: "You put in",
		/** …with a value already there when the period starts. */
		startRow: (date: string): string => `Worth on ${date}, plus what you put in`,
		start: (date: string): string => `Worth on ${date}`,
		putIn: "Put in",
		/** The second bar: what came of it. */
		backRow: "You took out, plus what it’s worth today",
		takenOut: "Taken out",
		/** F&O is kept apart: its losses left the shares' money, its gains came into it. */
		toFno: "Went to F&O",
		fromFno: "Came from F&O",
		today: "Worth today",
		/** The difference between the two bars, under them. */
		gained: (amount: string): string => `${amount} made`,
		short: (amount: string): string => `${amount} lost`,
		/** The third bar: the same deposits and withdrawals in the baseline. */
		versusRow: (name: string): string => `The same money in ${name}: taken out, plus worth today`,
		versusToday: (name: string): string => `${name} worth today`,
		/** Its lead: "+₹4.61 L ahead of NIFTY". */
		aheadOf: (amount: string, b: string): string => `${amount} ahead of ${b}`,
		behindOf: (amount: string, b: string): string => `${amount} behind ${b}`,
		/** The parts of the gain, in one line. */
		madeOf: "Made up of",
		sources: {
			priceGains: "Price gains",
			dividends: "Dividends",
			interest: "Interest",
			/** Only when F&O counts in the return. */
			fno: "F&O",
			fees: "Fees and charges",
		},
		/** The sum behind the answer, in the ⓘ. */
		sum: (today: string, takenOut: string, putIn: string, start: string | null, made: string): string =>
			start
				? `${today} + ${takenOut} − ${start} − ${putIn} = ${made}`
				: `${today} + ${takenOut} − ${putIn} = ${made}`,
	},

	// ─── What trading cost ────────────────────────────────────────────────
	charges: {
		title: "What trading cost",
		/** "₹1,240 on ₹8.4 L of buying and selling · 0.15%" */
		onTraded: (total: string, traded: string, share: string): string =>
			`${total} on ${traded} of buying and selling · ${share}`,
		total: (total: string): string => `${total} in all`,
		// The names brokers’ own bills use; each has an ⓘ.
		kinds: {
			brokerage: "Brokerage",
			stt: "STT",
			stamp_duty: "Stamp duty",
			exchange_txn: "Exchange fees",
			sebi_fee: "SEBI fee",
			gst: "GST",
			dp_charge: "DP charges",
			amc: "Demat AMC",
			other: "Other charges",
		},
		// The card shows what is set by law against what is the person's to cut.
		lawTitle: "Set by law",
		lawNote: "STT, stamp duty, GST, exchange and SEBI fees: the same at every broker",
		cutTitle: "Yours to cut",
		cutNote: "Brokerage, DP charges and the demat fee: they depend on your broker and how you trade",
		/** One honest line on each charge a person can do something about. */
		tips: {
			brokerage: "Many brokers charge ₹0 on shares bought to hold. Worth comparing your broker’s plan.",
			dp_charge:
				"Paid once for each script on each day you sell it. Selling a script in one go, not bit by bit, pays it once.",
			amc: "A Basic Services Demat Account, or a plan free for life, costs little or nothing a year on smaller holdings.",
			other: "See what these were on your broker’s bills. Some, like orders placed over the phone, can be avoided.",
		},
		nothingToCut: "All of it is taxes and exchange fees: nothing on these bills is yours to cut.",
		/** Opens the full breakdown: every kind, each financial year, each share. */
		seeEvery: "See every charge",
		everyTitle: "Every charge",
		/** Said once under the list when a part was estimated; its ⓘ says how. */
		worked: "≈ estimated",
		kindsTitle: "By kind",
		yearsTitle: "By financial year",
		year: (year: string): string => `FY ${year}`,
		sharesTitle: "On which shares",
		unassigned: "Not tied to a share",
		moreShares: (count: number): string => plural(count, "1 more share", `${count} more shares`),
		loadFailed: "Couldn’t load what trading cost.",
	},

	// ─── Scripts ahead of and behind the baseline (`b`: "NIFTY", "gold") ──
	scripts: {
		aheadTitle: (b: string): string => `Ahead of ${b}`,
		behindTitle: (b: string): string => `Behind ${b}`,
		sameMoney: "same money, same dates",
		/** Over the header's window: "same money, since 7 Dec 2025". */
		sameMoneySince: (when: string): string => `same money, ${when}`,
		all: (count: number): string => plural(count, "The 1 script", `All ${count} scripts`),
		accounts: (count: number): string => plural(count, "1 account", `${count} accounts`),
		nothingBehind: (b: string): string => `Nothing is behind ${b} right now`,
		nothingBehindAll: (b: string): string => `Everything here has done better than the same money in ${b}.`,
		nothingAhead: (b: string): string => `Nothing is ahead of ${b} right now`,
		nothingAheadAll: (b: string): string => `Everything here has done worse than the same money in ${b}.`,
		notCompared: (count: number, b: string): string =>
			plural(
				count,
				`1 script can’t be compared with ${b} yet.`,
				`${count} scripts can’t be compared with ${b} yet.`,
			),
		noneCompared: (b: string): string => `Nothing here can be compared with ${b} yet.`,
		loadFailed: "Couldn’t load the scripts.",
	},

	// ─── Recent moves ─────────────────────────────────────────────────────
	/** The value chart's own line, for a selection wider than one account. */
	chartYou: { name: "Your money", short: "You" },

	recentMoves: {
		title: "How it moved",
		/** "The last month, compared with the close on 6 Nov 2026" · "7 Dec 2026, compared with the close on 4 Dec 2026". */
		span: {
			"1w": "The last week",
			"1m": "The last month",
			"3m": "The last 3 months",
			"1y": "The last year",
			"3y": "The last 3 years",
			"5y": "The last 5 years",
			all: "Since you started",
			range: "The days you picked",
		},
		compared: (what: string, close: string): string => `${what}, compared with the close on ${close}`,
		/** The label over the rupees: "You made" or "You lost". */
		made: (lost: boolean): string => (lost ? "You lost" : "You made"),
		yourReturn: "Your return",
		baseline: (b: string): string => b,
		against: (b: string): string => `Against ${b}`,
		notCounted: "Money you put in or took out isn’t counted as made or lost.",
		scriptsTitle: "Your scripts, weakest first",
		/** "3 of 5 did worse than NIFTY 50", "All 5 …", "None did worse than NIFTY 50". */
		worse: (behind: number, total: number, b: string): string =>
			behind === 0
				? `None did worse than ${b}`
				: behind === total
					? `${total === 1 ? "It" : `All ${total}`} did worse than ${b}`
					: `${behind} of ${total} did worse than ${b}`,
		colMove: "Price change",
		colChange: "On your shares",
		showAll: (count: number): string => `Show all ${count}`,
		showFewer: "Show fewer",
		noScripts: "None of your scripts has a price to compare yet.",
		noMarket: (b: string): string => `${b}’s prices aren’t in yet, so there’s nothing to compare with.`,
		loadFailed: "Couldn’t load your recent moves. Try again.",
	},

	// ─── Your groups, compared ────────────────────────────────────────────
	groups: {
		title: "Your groups, compared",
		compareAll: "Compare all groups",
		colGroup: "Group",
		colMoney: "Money",
		colReturn: "Return",
		colVs: (b: string): string => `Against ${b}, same money`,
		colKind: "Kind",
		notEnoughHistory: "Not enough history yet",
		loadFailed: "Couldn’t load your groups.",
	},

	// ─── Nothing yet ──────────────────────────────────────────────────────
	noStatements: {
		title: "No statements yet",
		/** One account in view. */
		one: (broker: string): string =>
			`Upload a ${broker} statement to see holdings and returns. Tradebook, ledger or holdings work.`,
		/** Several accounts in view, none with a statement. */
		many: (first: string): string =>
			`None of these accounts has a statement yet. Upload a tradebook, ledger or holdings file to see holdings and returns — start with ${first}.`,
		/** A group saved with no accounts in it (or whose accounts are no longer shared). */
		noAccountsTitle: "No accounts here yet",
		noAccounts: "Add accounts to this group on Groups to see its figures.",
		goToGroups: "Go to Groups",
		/** Nothing here the person may upload to. */
		viewOnly: "Nothing uploaded yet. Figures appear once a statement is in.",
		upload: "Upload statement",
		uploadTo: (label: string): string => `Upload to ${label}`,
		goToAccounts: "Go to Accounts and people",
	},

	dismiss: "Dismiss",
} as const;
