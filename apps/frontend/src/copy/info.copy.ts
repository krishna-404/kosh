/**
 * The notes behind the ⓘ buttons. The screens keep the proper names (XIRR,
 * Sharpe ratio, ex-date, STT…); the ⓘ beside one says what it means in plain
 * words, with a small worked example, and how Kosh works it out. One place,
 * so the same thing is explained the same way wherever it appears.
 *
 * Every example's sum is checked: a note that teaches a figure must get it right.
 * An ⓘ goes only where a person would ask "what is this?" — not on every label.
 */

/** One note. Only `title` and `body` are needed. */
export interface Note {
	/** The heading: the name as it appears on the screen. */
	title: string;
	/** The button's name when "What is <title>?" would read badly. */
	ask?: string;
	/** What it is, in a sentence or two of plain words. */
	body: string;
	/** A tiny worked example, one line each. */
	example?: readonly string[];
	/** This page's own figures, worked through. */
	here?: string;
	/** How Kosh works it out, in plain words. */
	how?: string;
}

/** A benchmark named in a note: as a title ("Gold") and mid-sentence ("gold"). */
export interface BaselineWords {
	name: string;
	mid: string;
}

/** The headings inside a note. */
export const NOTE_PARTS = {
	example: "For example",
	here: "Here",
	how: "How Kosh works it out",
} as const;

/** "What is XIRR?" — the button's name for a screen reader. */
export const whatIs = (name: string): string => `What is ${name}?`;

/** The default safe rate (the server's `DEFAULT_SAFE_RATE`); each person may set their own in Profile. */
const SAFE_RATE = "6.5%";

export const INFO = {
	// ─── Returns ─────────────────────────────────────────────────────────
	xirr: {
		title: "XIRR",
		body: "Your return as a yearly rate, like the interest rate on a fixed deposit. It allows for when each rupee went in and came out, so money added last month isn’t judged as if it had been there for years.",
		example: [
			"You put in ₹1,00,000 on 1 Jan 2023, and another ₹1,00,000 on 1 Jan 2024.",
			"On 1 Jan 2025 it’s all worth ₹2,40,000.",
			"XIRR: 12.8% a year. A fixed deposit at 12.8% would also have turned those two deposits into ₹2,40,000.",
			"A plain total would say 20%, but the second ₹1 lakh was in for only one year.",
		],
		how: "Every deposit and withdrawal on its own date, and today’s value, are linked by one yearly rate, counting the actual days in between. When money goes in only once, XIRR is the same as CAGR (compound annual growth rate): ₹1 lakh that became ₹2 lakh in 5 years is 14.9% a year either way.",
		/** The page's own figures, for `here`. */
		hereFor: (putIn: string, takenOut: string, value: string, since: string, rate: string): string =>
			`Since ${since}, ${putIn} went in and ${takenOut} came out, and today it’s worth ${value}. ${rate} a year is the one rate at which every deposit, from its own date, grows into what came out plus today’s value.`,
	},
	growth: {
		title: "Growth so far",
		body: "How much the money has grown in total. With less than a year of history, a yearly rate would mislead, so Kosh shows this until a year has passed and then switches to XIRR.",
		example: [
			"₹1,00,000 grows to ₹1,05,000 in two months: growth so far is 5%.",
			"As a yearly rate that would read 34% a year — far more than two months can tell you.",
		],
	},
	windowChange: {
		title: "Change",
		ask: "What is Change?",
		body: "How much the money in a script grew over the days you picked, in total. Over less than a month a yearly rate would mislead, so Kosh shows this instead.",
		example: [
			"60 shares worth ₹9,300 on 24 Dec are worth ₹9,600 on 31 Dec: a change of 3.2%.",
			"As a yearly rate that would read over 400% a year — far more than a week can tell you.",
		],
		how: "What the script was worth at the start, plus what was bought since, is the money in. What that money made — its value at the end, plus sales and dividends, less the money in — is divided by the money in. The same money in the baseline is worked out the same way.",
	},
	valueToday: {
		title: "Value today",
		body: "What everything is worth at the latest prices: the shares and funds held, plus any cash in the accounts.",
		/** For `how`: the day the prices are from, and any days an older price stood in. */
		howFor: (pricesAsOf: string | null, daysOnOldPrices: number): string =>
			[
				pricesAsOf
					? `Each holding is valued at its closing price on ${pricesAsOf}, the latest Kosh has.`
					: "Each holding is valued at its latest closing price.",
				daysOnOldPrices > 0
					? `On ${daysOnOldPrices === 1 ? "1 day" : `${daysOnOldPrices.toLocaleString("en-IN")} days`} in this period a holding had no price yet, so its last known price stood in.`
					: "",
			]
				.filter(Boolean)
				.join(" "),
	},
	/** `b`: the baseline's name for a title ("NIFTY 50", "Gold") and mid-sentence ("NIFTY 50", "gold"). */
	sameMoney: (b: BaselineWords): Note => ({
		title: `Same money in ${b.name}`,
		ask: "What is this comparison?",
		body: `What you’d have if every rupee had gone into ${b.mid} instead, on the same days, and come out on the same days. Only where the money went changes.`,
		example: [
			"You put in ₹1,00,000 on 1 Jan and took out ₹20,000 on 1 Jun. Today it’s worth ₹1,10,000.",
			`Kosh puts ₹1,00,000 into ${b.mid} on 1 Jan and takes ₹20,000 out on 1 Jun. That is worth ₹1,05,000 today.`,
			`You are ₹5,000 ahead of ${b.mid}.`,
		],
		how: "NIFTY 50 is measured with the NAV of a NIFTY 50 index fund, and gold with a gold fund’s. NAV (net asset value) is a fund’s price for one unit, with dividends kept in, so it is what you could really have earned. What you compare with first is yours to choose, in Profile or beside the comparison on the Overview.",
	}),
	/** Recent moves: a return over a few days against the baseline's over the same days. */
	recentGap: (b: BaselineWords): Note => ({
		title: `Against ${b.name}`,
		ask: "What are pts?",
		body: `How your return compares with ${b.mid}’s over the same days. The gap is in percentage points (pts): one percentage less the other.`,
		example: ["Your scripts went up 2% this month.", `${b.name} went up 3%.`, `You are 1 pt behind ${b.mid}.`],
	}),
	turningWeaker: (b: BaselineWords): Note => ({
		title: "Turning weaker",
		ask: "What does turning weaker mean?",
		body: `A script is turning weaker when it is ahead of ${b.mid} over the long run, but behind it over both the last 3 months and the last month. Each figure is how far its price moved ahead of or behind ${b.mid}’s over the same days, in percentage points (pts).`,
		example: [
			`A share went up 30% over the last year, and ${b.mid} went up 20%: 10 pts ahead.`,
			`Over the last 3 months it went down 2%, and ${b.mid} went up 1%: 3 pts behind.`,
			`Over the last month it went down 1%, and ${b.mid} went up 0.5%: 1.5 pts behind.`,
			"Ahead over the year, behind lately: it is turning weaker.",
		],
		how: "The long run is the longest of 1 year, 3 years and 5 years that has a price. The latest day and week are left out: a few days swing too much to say where a share is going. Picking up is the other way round: behind over the long run, ahead over both the last 3 months and the last month. Scripts turning weaker come first, then those behind over every one of these. Each gap is the share’s own price, not your buys and sells.",
	}),
	sector: {
		title: "Sector",
		ask: "Where do sectors come from?",
		body: "The sector your broker’s holdings statement puts each share in, in the broker’s own words. Kosh reads it from Zerodha’s holdings statement, and Kosh’s team corrects one now and then. A share no statement has named, such as a fund or a share held only with another broker, is under “No sector given”. Uploading a Zerodha holdings statement fills it in.",
	},
	sectorIndex: {
		title: "A sector’s own index",
		ask: "What is a sector compared with?",
		body: "Besides your main comparison, each sector is set against the NSE index for that sector, such as NIFTY IT for IT shares. Kosh follows the index through a fund that tracks it, named after “through”. A sector with no such fund is compared with your main comparison alone.",
		example: [
			"Your IT shares went up 7.9% this month.",
			"NIFTY IT went up 4% over the same days.",
			"Your IT shares are 3.9 pts ahead of NIFTY IT.",
		],
		how: "The index’s move is its fund’s price change over the same days. A fund’s costs make it trail its index by a little each year.",
	},
	sectorMove: (b: BaselineWords): Note => ({
		title: "Price change of a sector",
		ask: "How is a sector’s price change worked out?",
		body: "How much the shares you hold now in this sector went up or down over the period, put together. Buying or selling in between isn’t counted as made or lost.",
		example: [
			"You hold shares in two IT companies, worth ₹60,000 and ₹10,000 at the start.",
			"The first went up 10% to ₹66,000; the second went down 5% to ₹9,500.",
			"Together ₹70,000 became ₹75,500: IT went up 7.9%.",
			`If ${b.mid} went up 5% over the same days, IT is 2.9 pts ahead of ${b.mid}.`,
		],
		how: "Each script’s own price change, through any split or bonus, is weighted by what your shares in it were worth at the start of the period, counting the shares you hold today. That is the same as their value now against their value at the start.",
	}),
	vsBaseline: (b: BaselineWords): Note => ({
		title: `Against ${b.name}`,
		body: `The gap between two yearly returns (XIRR): this investment’s, and the same money’s in ${b.mid}. It is in percentage points (pts).`,
		example: [
			"Your XIRR on a share is 14% a year.",
			`The same buys and sells in ${b.mid} would have made 11% a year.`,
			`Against ${b.name}: 3 pts ahead, so 3% a year better.`,
		],
	}),
	effect: (b: BaselineWords): Note => ({
		title: "Effect",
		ask: "What is Effect?",
		body: `How many rupees more (or less) you have than if the same money had gone into ${b.mid} on the same days.`,
		example: [
			"Your shares in a company are worth ₹1,20,000 today.",
			`The same buys and sells in ${b.mid} would be worth ₹1,05,000.`,
			"Effect: +₹15,000.",
		],
		how: `Over a period shorter than all your history, what a script was worth at the period’s start counts as money put in that day, in it and in ${b.mid} alike; then every buy, sale and dividend in the period, on its own day.`,
	}),
	fundFee: {
		title: "After the fund manager’s fee",
		ask: "What does after the fund manager’s fee mean?",
		body: "The fee paid to the manager from outside the account is taken off, so every return here is what you really kept.",
	},

	// ─── How the money moved ─────────────────────────────────────────────
	made: {
		title: "What you made",
		ask: "How is what you made worked out?",
		body: "What came back to you plus what it’s worth today, minus what went in.",
	},
	fnoApart: {
		title: "F&O, kept apart",
		body: "F&O trading runs through the same cash as the shares, but Kosh keeps it apart so the shares’ return and their comparison with your baseline are theirs alone. Money F&O lost or spent on charges is counted as gone to F&O; money it made, as come from F&O. Its own result is in the F&O card.",
	},
	fnoCounted: {
		title: "F&O",
		body: "What F&O trading made or lost, after its charges. It counts in your return because F&O is chosen with equity and commodity in the header, so your accounts count as their statements show them.",
	},
	takenOut: {
		title: "Taken out",
		body: "Money that left the accounts: withdrawals to the bank, and dividends, which companies pay straight to your bank.",
		bodyNoDividends: "Money that left the accounts for the bank.",
		bodyDividends: (dividends: string): string =>
			`Money that left the accounts: withdrawals to the bank, and ${dividends} of dividends, which companies pay straight to your bank.`,
	},
	priceGains: {
		title: "Price gains",
		body: "How much prices rose (or fell) on what you held and sold, before fees.",
		example: [
			"You bought 10 shares at ₹1,000 and sold them at ₹1,200: a price gain of ₹2,000.",
			"Shares still held count at today’s price.",
		],
	},
	dividends: {
		title: "Dividends",
		body: "What companies paid out on the shares held. Each counts as the company announced it, on its ex-date.",
		example: ["A company pays ₹5 a share, and you hold 200 shares going into its ex-date: ₹1,000 counts as a dividend."],
	},
	interest: {
		title: "Interest",
		body: "Interest the broker paid on cash in the account.",
	},
	fees: {
		title: "Fees and charges",
		body: "Brokerage, taxes like STT and GST, exchange fees and demat charges. Each has its own ⓘ under “What trading cost”.",
	},

	// ─── What trading cost ───────────────────────────────────────────────
	estimated: {
		title: "≈ Estimated",
		ask: "What does ≈ mean?",
		body: "Your broker sent one bill for the day without a breakdown, so Kosh splits it using the official rates. The total is exactly the bill.",
		example: [
			"A day’s bill is ₹150 for selling ₹1,00,000 of shares.",
			"STT at 0.1% is ₹100; stamp duty, exchange fees and the SEBI fee are worked out from their rates the same way.",
			"What’s left of the ₹150 is brokerage and its GST.",
		],
	},
	charges: {
		brokerage: {
			title: "Brokerage",
			body: "The broker’s own fee for placing your order. Many brokers charge nothing for shares you buy to hold, and a flat fee per order for the rest.",
			example: ["At ₹20 an order, a buy and a later sell cost ₹40 in brokerage."],
		},
		stt: {
			title: "STT",
			body: "Securities Transaction Tax: a tax the government takes on buying and selling shares on an exchange.",
			example: ["Shares bought to hold pay 0.1% when bought and 0.1% when sold: selling ₹1,00,000 of them costs ₹100 in STT."],
		},
		stamp_duty: {
			title: "Stamp duty",
			body: "A tax on buying shares, paid to the state.",
			example: ["Buying ₹1,00,000 of shares to hold costs ₹15 in stamp duty (0.015%)."],
		},
		exchange_txn: {
			title: "Exchange fees",
			body: "What the stock exchange (NSE or BSE) charges for handling each trade, a tiny share of its value.",
			example: ["About ₹3 on ₹1,00,000 traded on NSE."],
		},
		sebi_fee: {
			title: "SEBI fee",
			body: "A fee for SEBI, the regulator that oversees the markets: ₹10 for every ₹1 crore traded.",
			example: ["On ₹1,00,000 traded, it is 10 paise."],
		},
		gst: {
			title: "GST",
			body: "18% goods and services tax, on the brokerage and the exchange and SEBI fees — not on STT or stamp duty.",
			example: ["₹20 of brokerage carries ₹3.60 of GST."],
		},
		dp_charge: {
			title: "DP charges",
			body: "A fee from the depository participant (DP) — the one who keeps your demat account — each time shares leave it, which is when you sell.",
			example: ["Selling shares of two companies on one day: two DP charges, often about ₹15 each."],
		},
		amc: {
			title: "Demat AMC",
			body: "Annual maintenance charge: the yearly fee for keeping a demat account open. Some brokers charge nothing.",
			example: ["₹300 a year, plus GST, billed once a year or a little each quarter."],
		},
		other: {
			title: "Other charges",
			body: "Anything else on the broker’s bills that isn’t one of the above, such as a charge for a call-and-trade order.",
		},
	},

	// ─── More about the return ───────────────────────────────────────────
	twr: {
		title: "Time-weighted return",
		body: "How the investments themselves did, as a yearly rate, leaving out when you added or took out money. It judges the choice of what to hold; XIRR judges what your money actually earned.",
		example: [
			"You put in ₹1,00,000 and it grows 20% in a year, to ₹1,20,000.",
			"Then you add ₹5,00,000, and everything falls 10% the next year, to ₹5,58,000.",
			"Time-weighted return: +3.9% a year — up 20%, then down 10%, whatever the amounts.",
			"XIRR: about −6% a year — most of your money arrived just before the fall.",
		],
		how: "The holdings’ change is measured day by day, with deposits and withdrawals set aside; the days are chained together and the total is turned into a yearly rate.",
	},
	volatility: {
		title: "Volatility",
		body: "How much the value swings up and down, as a yearly figure. Higher means a bumpier ride — not a worse return.",
		example: [
			"At 15% volatility, a ₹10 lakh portfolio ending a year ₹1.5 lakh above or below where it was heading is ordinary.",
			"A fixed deposit is close to 0%. Shares swing far more.",
		],
		how: "Kosh measures how much the value moved each trading day, with deposits and withdrawals taken out, and scales that up to a year.",
	},
	sharpe: {
		title: "Sharpe ratio",
		body: "What the swings were worth: how much the return beat a safe rate, for each unit of volatility. Higher is better; above 1 is very good, and below 0 means a safe deposit did better.",
		example: [
			`A return of 14% a year, volatility of 15%, and a safe rate of ${SAFE_RATE}.`,
			`Sharpe ratio: (14 − 6.5) ÷ 15 = 0.5.`,
		],
		how: `The return is the time-weighted one. The safe rate is yours to set in Profile; until you do it is ${SAFE_RATE} a year, about what a bank fixed deposit pays.`,
	},
	sortino: {
		title: "Sortino ratio",
		body: "Like the Sharpe ratio, but only the falls count as risk — rising fast is no danger. Higher is better.",
		example: [
			`A return of 14% a year, a safe rate of ${SAFE_RATE}, and downward swings of 10%.`,
			"Sortino ratio: (14 − 6.5) ÷ 10 = 0.75.",
		],
		how: "Only the days that did worse than your safe rate (set in Profile) count towards the swings.",
	},
	maxDrawdown: {
		title: "Biggest fall",
		body: "The largest drop from a high to the low that came after it, also called the maximum drawdown. It is the worst stretch you would have had to sit through.",
		example: ["The value peaks at ₹10,00,000, then drops to ₹8,00,000 before it recovers: a biggest fall of 20%."],
		/** For `here`: when the fall began and ended. */
		hereFor: (peak: string, trough: string): string => `From ${peak} to ${trough}.`,
	},

	// ─── Holdings ────────────────────────────────────────────────────────
	script: {
		title: "Script",
		body: "Anything bought on an exchange: one company’s shares, an ETF or a mutual fund. Brokers often write it scrip.",
		example: ["Reliance Industries shares are one script; NIFTY BeES, an ETF that follows NIFTY 50, is another."],
	},

	/** The Sold tab's first judgement: each sale's shares, while held, against the same money in the baseline. */
	soldWhileHeld: (b: BaselineWords) => ({
		title: "While you held them",
		ask: "How is while you held them worked out?",
		body: `Each sale is set against the same money in ${b.mid}: what was paid for the shares it sold, put into ${b.mid} on the days they were bought and taken out on the day of the sale. Ahead means the shares did better than ${b.mid} over the same days.`,
		example: [
			"You bought 100 shares for ₹50,000 on 1 Jan 2024 and sold them for ₹60,000 on 1 Jan 2025.",
			`${b.name} rose 8% over the same days: the same ₹50,000 put into it on 1 Jan 2024 would have come out at ₹54,000.`,
			`While you held them, the shares did ₹6,000 better than ${b.mid}.`,
			`Had the shares paid dividends on the way, the same rupees would come out of ${b.mid} on the same days, so both stay on the same money.`,
		],
		how: "Each sale takes the oldest shares first (first in, first out, as the tax rules count them), followed through any split, bonus or merger on the way. The sale counts at its price, before charges and tax. Shares bought before your statements begin can’t be compared, so they’re left out.",
		/** The page's own figures, for `here`. `dividends` is null when there were none. */
		hereFor: (paid: string, soldFor: string, dividends: string | null, same: string, verdict: string): string =>
			`The shares these sales took cost ${paid} and were sold for ${soldFor}${dividends ? `, after paying ${dividends} in dividends` : ""}. The same ${paid} in ${b.mid}, on the same days${dividends ? `, with the same ${dividends} taken out when the dividends came` : ""}, came to ${same} on the days of the sales. ${verdict}.`,
	}),
	/** The Sold tab's second judgement: the shares kept instead, against what the money went into and the baseline. */
	soldAfter: (b: BaselineWords) => ({
		title: "After you sold",
		ask: "How is after you sold worked out?",
		body: `Each sale is set against what its money went into: the shares you bought after it, followed to today, plus any money never spent on shares. Against them stand the shares you sold, kept instead: what they’d be worth today, plus the dividends they’d have paid since. If what you bought did better, the switch paid off. The shares kept are also set against the same money put into ${b.mid} on the day of the sale.`,
		example: [
			"You sold 100 shares of one company for ₹60,000 on 1 Jan 2024, and bought shares of another with ₹50,000 of it.",
			"Those are worth ₹58,000 today. With the ₹10,000 never spent, the money came to ₹68,000.",
			"The shares you sold close at ₹640 today and have paid ₹10 a share in dividends since: kept, they’d come to ₹65,000.",
			"The switch has paid off by ₹3,000.",
		],
		how: `A sale’s money pays for the buys the same person makes after it (a buy on the day of the sale counts), the oldest sale’s money first, before any new money; another family member’s buys never count. What was bought is followed to today as if kept, even if it was sold later (that sale has its own row), through every split, bonus and merger, with its dividends; so are the shares sold. Money no buy used counts as cash, at what it was. ${b.name} is measured with a fund’s NAV, so its dividends are in. Sales count at their price, before charges and tax.`,
		/** The page's own figures, for `here`. `idle` is null when every rupee went into shares; `inBaseline` when the baseline has no prices. */
		hereFor: (f: {
			soldFor: string;
			bought: string;
			idle: string | null;
			instead: string;
			kept: string;
			verdict: string;
			inBaseline: string | null;
			baselineVerdict: string;
		}): string =>
			[
				`You sold for ${f.soldFor}. What the money went into is worth ${f.bought} today${f.idle ? `, and ${f.idle} of it was never spent on shares` : ""}: ${f.instead} in all.`,
				`The same shares, kept, would come to ${f.kept}, dividends since included. ${f.verdict}.`,
				f.inBaseline
					? `Put into ${b.mid} on the days of the sales, the money would be ${f.inBaseline} today: ${f.baselineVerdict}.`
					: "",
			]
				.filter(Boolean)
				.join(" "),
	}),

	// ─── Splits, bonuses, mergers and dividends ──────────────────────────
	beingChecked: {
		title: "Being checked",
		ask: "What does being checked mean?",
		body: "Kosh is confirming this with the exchange. It isn’t counted until it’s confirmed, usually within a few days. There’s nothing you need to do.",
	},
	exDate: {
		title: "Ex-date",
		body: "The first day a share trades without its next dividend. Whoever held the share at the end of the day before gets the dividend.",
		example: [
			"A company pays ₹5 a share, with an ex-date of 4 Nov.",
			"You held 100 shares on 3 Nov: the ₹500 is yours, even if you sell on 4 Nov.",
			"Kosh counts it on 4 Nov. The money reaches your bank later, usually within a month.",
		],
	},
	dividendsCounted: {
		title: "How dividends are counted",
		ask: "How are dividends counted?",
		body: "Dividends go straight to your bank, so no statement from the broker shows them. Kosh counts what the company announced for the shares you held going into the ex-date, and that is what returns use.",
		how: "What reached the bank is your own record beside it — to spot tax deducted at source, or a payment that never came. It never changes the return.",
	},
	bestGuess: {
		title: "Best guess",
		ask: "What is Kosh’s best guess?",
		body: "Until a question is answered, Kosh treats the line the most likely way. Answering may move the return slightly.",
	},
} as const;
