import { strToU8, zipSync } from "fflate";

// A real .xlsx, as small as one can be, for tests of statements that brokers
// hand out as spreadsheets: one worksheet per sheet, text as inline strings,
// numbers as numbers — the way Console's own files carry them.

type Cell = string | number | null;

const escapeXml = (text: string): string =>
	text
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");

const column = (index: number): string => {
	let name = "";
	for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
		name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
	return name;
};

const worksheet = (rows: Cell[][]): string =>
	`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows
		.map(
			(row, r) =>
				`<row r="${r + 1}">${row
					.map((cell, c) => {
						const ref = `${column(c)}${r + 1}`;
						if (cell === null || cell === "") return "";
						return typeof cell === "number"
							? `<c r="${ref}"><v>${cell}</v></c>`
							: `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(cell)}</t></is></c>`;
					})
					.join("")}</row>`,
		)
		.join("")}</sheetData></worksheet>`;

/** Sheets in order, each a name and its rows → the bytes of an .xlsx file. */
export function xlsx(sheets: { name: string; rows: Cell[][] }[]): Buffer {
	const files: Record<string, Uint8Array> = {
		"[Content_Types].xml": strToU8(
			`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets
				.map(
					(_, i) =>
						`<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
				)
				.join("")}</Types>`,
		),
		"_rels/.rels": strToU8(
			`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
		),
		"xl/workbook.xml": strToU8(
			`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets
				.map(
					(s, i) =>
						`<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
				)
				.join("")}</sheets></workbook>`,
		),
		"xl/_rels/workbook.xml.rels": strToU8(
			`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
				.map(
					(_, i) =>
						`<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
				)
				.join("")}</Relationships>`,
		),
	};
	sheets.forEach((s, i) => {
		files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(worksheet(s.rows));
	});
	return Buffer.from(zipSync(files));
}
