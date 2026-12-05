import { type RecoveryStage, reloadToLatest, resetApp } from "@frontend/lib/app-update/app-update";
import { APP_VERSION } from "@frontend/utils/app_version";
import { type CSSProperties, useEffect, useState } from "react";

/**
 * The ways out of a broken screen, saying what they are doing, so a person never wonders whether
 * a tap did anything (no rage clicks, nobody stuck).
 *
 * - A tap locks both buttons and a live line says each step: looking for a new version, installing
 *   it, opening Kosh, or clearing the saved app. A second tap does nothing.
 * - When nothing has happened after 15 seconds it says so, frees the buttons and puts Reset app first.
 * - When the same screen comes back within a few minutes of a try, it says so and leads with Reset app.
 * - The version and build sit at the foot, so a person and support can tell which app is open.
 *
 * Plain elements and inline styles: it is drawn when the rest of the app may have failed.
 */
const STUCK_AFTER_MS = 15_000;
const CAME_BACK_WITHIN_MS = 5 * 60_000;
const MEMORY_KEY = "kosh-recovery";

const STAGE_TEXT: Record<RecoveryStage, string> = {
	checking: "Looking for a new version…",
	installing: "Installing the new version…",
	opening: "Opening Kosh…",
	resetting: "Clearing the saved app… you stay signed in.",
};

type Memory = { at: number; tries: number };

const readMemory = (): Memory | null => {
	try {
		const raw = sessionStorage.getItem(MEMORY_KEY);
		const parsed: unknown = raw ? JSON.parse(raw) : null;
		if (parsed && typeof parsed === "object" && "at" in parsed && "tries" in parsed) {
			const { at, tries } = parsed;
			if (typeof at === "number" && typeof tries === "number") return { at, tries };
		}
	} catch {
		// Storage blocked: every visit is a first one.
	}
	return null;
};

const remember = () => {
	try {
		const before = readMemory();
		const isRecent = before && Date.now() - before.at < CAME_BACK_WITHIN_MS;
		sessionStorage.setItem(MEMORY_KEY, JSON.stringify({ at: Date.now(), tries: isRecent ? before.tries + 1 : 1 }));
	} catch {
		// Storage blocked: nothing to remember.
	}
};

const button = (isPrimary: boolean, isBusy: boolean): CSSProperties => ({
	minHeight: 48,
	minWidth: 220,
	padding: "0 22px",
	borderRadius: 999,
	border: isPrimary ? "none" : "1px solid currentColor",
	background: isPrimary ? "var(--mui-palette-kosh-accent)" : "transparent",
	color: isPrimary ? "var(--mui-palette-kosh-accentInk)" : "inherit",
	font: "inherit",
	fontWeight: 600,
	cursor: isBusy ? "progress" : "pointer",
	opacity: isBusy ? 0.75 : 1,
	display: "inline-flex",
	alignItems: "center",
	justifyContent: "center",
	gap: 10,
});

const Spinner = () => (
	<span
		aria-hidden="true"
		style={{
			width: 16,
			height: 16,
			borderRadius: "50%",
			border: "2px solid currentColor",
			borderRightColor: "transparent",
			animation: "kosh-recovery-spin 0.8s linear infinite",
		}}
	/>
);

export function RecoveryActions({ tryLabel, to }: { tryLabel: string; to?: string }) {
	const [cameBack] = useState(() => {
		const memory = readMemory();
		return memory !== null && Date.now() - memory.at < CAME_BACK_WITHIN_MS;
	});
	const [stage, setStage] = useState<RecoveryStage | null>(null);
	const [isSlow, setIsSlow] = useState(false);
	const isBusy = stage !== null && !isSlow;

	useEffect(() => {
		if (stage === null || isSlow) return;
		const timer = window.setTimeout(() => setIsSlow(true), STUCK_AFTER_MS);
		return () => window.clearTimeout(timer);
	}, [stage, isSlow]);

	const start = (way: "try" | "reset") => {
		if (isBusy) return;
		setIsSlow(false);
		remember();
		if (way === "try") void reloadToLatest(to, { onStage: setStage });
		else void resetApp({ onStage: setStage });
	};

	const leadsWithReset = cameBack || isSlow;
	const status = isSlow
		? "This is taking longer than it should. Check your connection, then try again or reset the app."
		: stage
			? STAGE_TEXT[stage]
			: cameBack
				? "We updated, but this screen came back. Reset the app: it clears the saved app and keeps you signed in."
				: "";

	const tryButton = (
		<button key="try" type="button" disabled={isBusy} onClick={() => start("try")} style={button(!leadsWithReset, isBusy && stage !== "resetting")}>
			{isBusy && stage !== "resetting" ? (
				<>
					<Spinner />
					{STAGE_TEXT[stage]}
				</>
			) : (
				tryLabel
			)}
		</button>
	);
	const resetButton = (
		<button key="reset" type="button" disabled={isBusy} onClick={() => start("reset")} style={button(leadsWithReset, stage === "resetting" && isBusy)}>
			{stage === "resetting" && isBusy ? (
				<>
					<Spinner />
					{STAGE_TEXT.resetting}
				</>
			) : leadsWithReset ? (
				"Reset app"
			) : (
				"Still stuck? Reset app"
			)}
		</button>
	);

	return (
		<div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, marginTop: 8 }}>
			<style>{"@keyframes kosh-recovery-spin { to { transform: rotate(360deg); } }"}</style>
			<output aria-live="polite" style={{ display: "block", margin: 0, minHeight: "1.4em", fontSize: 15, maxWidth: 340 }}>
				{status}
			</output>
			{leadsWithReset ? [resetButton, tryButton] : [tryButton, resetButton]}
			<p style={{ margin: "8px 0 0", fontSize: 12, opacity: 0.6 }}>
				Version {APP_VERSION}
			</p>
		</div>
	);
}
