/**
 * The one shape every Kosh email takes (after MyPropInfo's layout): the
 * wordmark, a title, the message, one button to where it happened, and a line
 * on how to change what arrives. Inline styles only: email clients ignore
 * style sheets.
 */
const ENTITIES: Record<string, string> = {
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	'"': "&quot;",
	"'": "&#39;",
};

/** Names and labels are typed by people, so they never reach an email unescaped. */
const escapeHtml = (text: string): string =>
	text.replace(/[&<>"']/g, (char) => ENTITIES[char] ?? char);

const INK = "#1c2421";
const MUTED = "#5d6863";
const ACCENT = "#1f6f5c";
const PAPER = "#f6f4ef";

export function emailLayout(input: {
	/** The line a mail app shows beside the subject. */
	preheader: string;
	title: string;
	body: string;
	cta: { url: string; label: string };
	/** Where the person changes which emails arrive; absent for sign-in emails. */
	settingsUrl?: string;
}): string {
	const settings = input.settingsUrl
		? `<p style="margin:24px 0 0;font-size:12px;color:${MUTED}">You get this because of your notification settings. <a href="${escapeHtml(input.settingsUrl)}" style="color:${MUTED}">Change what Kosh sends you</a>.</p>`
		: "";
	return [
		`<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(input.preheader)}</div>`,
		`<div style="background:${PAPER};padding:24px 12px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${INK}">`,
		`<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:14px;padding:28px 24px">`,
		`<p style="margin:0 0 20px;font-size:15px;font-weight:700;letter-spacing:0.02em;color:${ACCENT}">Kosh</p>`,
		`<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3">${escapeHtml(input.title)}</h1>`,
		// A line break in the message is kept: the team's daily list is one line per thing.
		`<p style="margin:0;font-size:15px;line-height:1.55;color:${MUTED}">${escapeHtml(input.body).replace(/\n/g, "<br>")}</p>`,
		`<p style="margin:24px 0 0"><a href="${escapeHtml(input.cta.url)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:${ACCENT};color:#ffffff;font-weight:600;text-decoration:none">${escapeHtml(input.cta.label)}</a></p>`,
		settings,
		`<p style="margin:16px 0 0;font-size:12px;color:${MUTED}">Kosh never shows amounts in an email and never asks for your broker password or an OTP.</p>`,
		"</div></div>",
	].join("");
}
