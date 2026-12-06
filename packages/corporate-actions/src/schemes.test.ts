import { describe, expect, it } from "vitest";
import {
	datesIn,
	namesCompany,
	newCompanyNotice,
	oldCompanyNotice,
	readSchemeNotice,
} from "./schemes";
import { ratioVerdict } from "./verify";

// NSE's own wording, from the HDFC Ltd → HDFC Bank merger (July 2023, 42 for 25).

const recordDate = {
	date: "2023-07-03",
	subject: "Record Date",
	text: "Housing Development Finance Corporation Limited has informed the Exchange that Record date for the purpose of Merger/HiveOff  is 13-Jul-2023.",
};
const suspension = {
	date: "2023-07-04",
	subject: "Suspension of Trading",
	text: "HDFC: Members of the Exchange are hereby informed that the trading in equity shares of Housing Development Finance Corporation Limited shall be suspended w.e.f. July 13, 2023 (i.e., closing hours of trading on July 12, 2023) on account of Scheme of Amalgamation.",
};
const allotment = {
	date: "2023-07-14",
	subject: "Allotment of Securities",
	text: "HDFC Bank Limited has informed the Exchange regarding allotment of 3110396492 securities pursuant to Scheme of Arrangement/Amalgamation at its meeting held on July 14, 2023",
};

describe("NSE's notices of a scheme", () => {
	it("reads the dates however they are written", () => {
		expect(datesIn("is 13-Jul-2023.")).toEqual(["2023-07-13"]);
		expect(datesIn("w.e.f. July 13, 2023 (i.e., on July 12, 2023)")).toEqual([
			"2023-07-13",
			"2023-07-12",
		]);
		expect(datesIn("on 18/11/2024")).toEqual(["2024-11-18"]);
		expect(datesIn("on 31-Feb-2024")).toEqual([]);
	});

	it("reads the record date, the suspension and the allotment, and the day each names", () => {
		expect(readSchemeNotice(recordDate)).toMatchObject({
			kind: "record_date",
			on: "2023-07-13",
		});
		expect(readSchemeNotice(suspension)).toMatchObject({
			kind: "suspension",
			on: "2023-07-13",
		});
		expect(readSchemeNotice(allotment)).toMatchObject({
			kind: "allotment",
			on: "2023-07-14",
		});
	});

	it("leaves alone what says nothing about when holdings change", () => {
		for (const filing of [
			{
				date: "2023-05-04",
				subject: "Record Date",
				text: "Housing Development Finance Corporation Limited has informed the Exchange that Record date for the purpose of Dividend  is 16-May-2023.",
			},
			{
				date: "2023-06-30",
				subject: "Scheme of Arrangement",
				text: "Housing Development Finance Corporation Limited has informed the Exchange about Scheme of Arrangement - acquisition of stake in HDFC ERGO General Insurance Company Limited",
			},
			{
				date: "2024-02-01",
				subject: "Suspension of Trading",
				text: "Trading in the equity shares of the company shall be suspended w.e.f. February 8, 2024 on account of non-compliance.",
			},
		])
			expect(readSchemeNotice(filing)).toBeNull();
	});

	it("ties the old company's notice to the swap only when it falls when its share stopped trading", () => {
		// HDFC last traded on 12 July 2023.
		expect(oldCompanyNotice([recordDate], "2023-07-12")?.kind).toBe("record_date");
		expect(oldCompanyNotice([allotment, suspension], "2023-07-12")?.kind).toBe("suspension");
		// A year off is another scheme.
		expect(oldCompanyNotice([recordDate], "2024-07-12")).toBeNull();
	});

	it("takes the new company's notice only when it names the old company", () => {
		// Made up, in the wording an acquirer files.
		const acquirerRecordDate = {
			date: "2024-11-12",
			subject: "Record Date",
			text: "Gamma Health Care Limited has informed the Exchange that Record date for the purpose of Scheme of Amalgamation with Alpha Eye Hospital Limited is 18-Nov-2024.",
		};
		const acquirerAllotment = {
			date: "2024-11-19",
			subject: "Amalgamation/Merger",
			text: "Allotment of 1,51,903 Equity Shares of Gamma Health Care Limited pursuant to the Scheme of Amalgamation between Alpha Eye Hospital Limited and Gamma Health Care Limited",
		};
		expect(
			newCompanyNotice([acquirerAllotment, acquirerRecordDate], "2024-11-15", "Alpha Eye Hosp L"),
		).toMatchObject({ kind: "record_date", on: "2024-11-18" });
		expect(newCompanyNotice([acquirerAllotment], "2024-11-15", "Alpha Eye Hosp L")).toMatchObject({
			kind: "allotment",
			on: "2024-11-19",
		});
		// Another company it absorbed at the time is not this one.
		expect(
			newCompanyNotice([acquirerRecordDate], "2024-11-15", "Alpha Dental Clinics Ltd"),
		).toBeNull();
		// HDFC Bank's allotment does not name HDFC Ltd: it cannot speak for it.
		expect(
			newCompanyNotice([allotment], "2023-07-12", "Housing Development Finance Corporation Ltd"),
		).toBeNull();
		expect(namesCompany("Dr. Agarwal s Eye Hospital Limited", "Dr. Agarwal's Eye Hosp L")).toBe(
			true,
		);
		expect(namesCompany("anything", "Ltd")).toBe(false);
	});

	it("checks the ratio against the two shares' closes on the old one's last day", () => {
		// HDFC ₹2,722 and HDFC Bank ₹1,641 on 12 July 2023: 42 for 25 is ×1.68.
		expect(ratioVerdict(42 / 25, 2722, 1641)).toBe("agrees");
		// The usual discount while holders wait for the new shares: 6% below.
		expect(ratioVerdict(11.5, 5834, 539.95)).toBe("agrees");
		expect(ratioVerdict(11.5, 5834 * 0.88, 539.95)).toBe("unclear");
		// Worth more than its new shares: cash or another security came on top.
		expect(ratioVerdict(11.5, 539.95 * 11.5 * 1.08, 539.95)).toBe("disagrees");
		expect(ratioVerdict(3, 2722, 1641)).toBe("disagrees");
		expect(ratioVerdict(42 / 25, 2722, 0)).toBe("unclear");
	});
});
