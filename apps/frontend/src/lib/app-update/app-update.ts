import { create } from "zustand";

/** What the update did, for whoever is debugging a device that kept an old build. */
const logInfo = (message: string, detail: Record<string, string>) => console.info(`[app-update] ${message}`, detail);

/**
 * Keeping every device on a version the server can serve (ported from MyPropInfo, where an
 * installed app kept an old build, a screen crashed on a renamed field, and the error screen's
 * reload brought the same old build back from the service worker).
 *
 * In layers, each enough on its own:
 * 1. Look for a new version often: every 30 minutes while the app is on screen, on coming back
 *    to it, and on reconnecting (`startUpdateChecks`). The browser alone looks only when a page
 *    is loaded, and an installed app can stay open for days.
 * 2. Take a new version on its own, without a click, the first moment nothing is in hand, so
 *    no one loses what they were filling in. What is in hand: a sheet or dialog (`aria-modal`),
 *    a field being typed in, or something typed that is still on screen (`isMidTask`). The page
 *    comes back where it was, since where the person is lives in the address. A strip at the top
 *    says a new version is downloading, then updating (`followNewVersion`,
 *    `components/pwa/UpdateBanner.tsx`).
 * 3. The server can require it: a build older than its minimum is answered 426 `UPDATE_REQUIRED`
 *    (`@connected-repo/zod-schemas/device/app_build`), and the app takes the new version (`requireUpdate`).
 * 4. Nothing traps a person: a part of the app that no longer exists on the server (a deploy
 *    removed the old build's files) takes the new version; the error screens take it before they
 *    reload (`reloadToLatest`); and Reset app, also at `/reset` (`public/reset.html`, outside the
 *    app's own code), unregisters the service worker and empties its caches, keeping the sign-in.
 */

const CHECK_EVERY_MS = 30 * 60_000;
const RECHECK_ON_RETURN_MS = 5 * 60_000;
/** How often a waiting version looks for a free moment; free twice running, so a sheet just closed has its toast read. */
const FREE_CHECK_MS = 2000;
/** One automatic reload per two minutes in a tab: a new version that does not help is shown, not looped. */
const RELOAD_GUARD_MS = 2 * 60_000;
const RELOAD_GUARD_KEY = "kosh.update.reloadedAt";
/** The same guard for taking a version on its own, apart so it does not hold back the server's 426 (layer 3). */
const AUTO_GUARD_KEY = "kosh.update.autoAt";

/**
 * Where a new version is: on its way, downloaded and waiting, or going in.
 * `isHeld`: waiting for the person to finish what is in hand, when the banner keeps out of the way.
 */
type NewVersionStage = "none" | "downloading" | "ready" | "updating";
export const useNewVersion = create<{ stage: NewVersionStage; isHeld: boolean }>(() => ({
	stage: "none",
	isHeld: false,
}));

// The e2e suite shows the new-version strip without a real deploy (test builds only).
if (import.meta.env.MODE === "test" && typeof window !== "undefined") {
	Object.assign(window, { __koshNewVersion: useNewVersion });
}

/** Fields a person types into; a tick box or a button holds nothing that a reload would lose. */
const NOT_TYPED = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "hidden", "image"]);
const isTypingField = (element: EventTarget | null): element is HTMLInputElement | HTMLTextAreaElement =>
	element instanceof HTMLTextAreaElement || (element instanceof HTMLInputElement && !NOT_TYPED.has(element.type));

/** Fields typed in during this visit, kept while they are on screen with something in them. */
const typedFields = new Set<HTMLInputElement | HTMLTextAreaElement>();
if (typeof document !== "undefined") {
	document.addEventListener(
		"input",
		(event) => {
			if (isTypingField(event.target)) typedFields.add(event.target);
		},
		true,
	);
}

/**
 * Whether the person has something in hand that a reload would lose ("user
 * shouldnt lose any data if they are on a form"). The rule every form follows: it opens as a sheet
 * or dialog (`aria-modal`, as `AdaptiveSheet isModal` and every dialog do) or as a full-screen flow
 * (`useHideNavBar`); a field on a page counts while it is typed in, or holds what was typed.
 */
export function isMidTask(): boolean {
	if (document.querySelector('[aria-modal="true"]')) return true;
	const focused = document.activeElement;
	if (isTypingField(focused) || (focused instanceof HTMLElement && focused.isContentEditable)) return true;
	for (const field of typedFields) {
		if (field.isConnected && field.value.trim() !== "") return true;
		typedFields.delete(field);
	}
	return false;
}

/**
 * Follows a new version from its first byte to waiting, for the strip at the top.
 * The very first install is no update: a page no worker controls has nothing older to replace.
 */
export function followNewVersion(registration: ServiceWorkerRegistration): void {
	const isUpdate = () => Boolean(navigator.serviceWorker?.controller);
	const follow = (worker: ServiceWorker) => {
		if (!isUpdate()) return;
		useNewVersion.setState({ stage: "downloading" });
		worker.addEventListener("statechange", () => {
			if (worker.state === "installed") becomeReady();
			else if (worker.state === "redundant") {
				if (registration.waiting) becomeReady();
				else useNewVersion.setState({ stage: "none" });
			}
		});
	};
	if (registration.waiting && isUpdate()) becomeReady();
	else if (registration.installing) follow(registration.installing);
	registration.addEventListener("updatefound", () => {
		if (registration.installing) follow(registration.installing);
	});
}

/** Downloaded: the banner says so, and the version goes in at the first free moment. */
function becomeReady(): void {
	useNewVersion.setState({ stage: "ready" });
	takeWhenFree();
}

let freeWatch: number | null = null;

/**
 * Looks every two seconds for a moment with nothing in hand, and takes the waiting version then.
 * While the person is on a form it waits, however long, and the banner keeps out of the way.
 */
function takeWhenFree(): void {
	if (freeWatch !== null) return;
	let wasFree = false;
	const look = () => {
		const isFree = !isMidTask();
		useNewVersion.setState({ isHeld: !isFree });
		if (isFree && wasFree) {
			if (freeWatch !== null) window.clearInterval(freeWatch);
			freeWatch = null;
			void takeWaitingVersion();
			return;
		}
		wasFree = isFree;
	};
	freeWatch = window.setInterval(look, FREE_CHECK_MS);
	look();
}

/** The banner's Update, there when taking it on its own did not work: the waiting version, then a reload. */
export const takeNewVersion = (): Promise<void> => reloadToLatest();

/** Set when the server says this build is too old and taking the new version has not helped yet. */
export const useUpdateRequired = create<{ isRequired: boolean }>(() => ({ isRequired: false }));

let isLeaving = false;

/** Whether an automatic reload may happen now; marks it when it may. Storage that throws says no. */
function mayReloadOnItsOwn(key = RELOAD_GUARD_KEY): boolean {
	try {
		const last = Number(sessionStorage.getItem(key) ?? 0);
		if (Date.now() - last < RELOAD_GUARD_MS) return false;
		sessionStorage.setItem(key, String(Date.now()));
		return true;
	} catch {
		return false;
	}
}

async function registrationHere(): Promise<ServiceWorkerRegistration | null> {
	if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
	try {
		return (await navigator.serviceWorker.getRegistration()) ?? null;
	} catch {
		return null;
	}
}

/** The new worker once it has finished installing (or the one already waiting), within six seconds. */
function waitingWorker(registration: ServiceWorkerRegistration): Promise<ServiceWorker | null> {
	return new Promise((resolve) => {
		const installing = registration.installing;
		if (!installing) {
			resolve(registration.waiting);
			return;
		}
		const done = () => resolve(registration.waiting);
		installing.addEventListener("statechange", () => {
			if (installing.state !== "installing") done();
		});
		window.setTimeout(done, 6000);
	});
}

/** Lets the waiting worker take over, then loads the page once (or after three seconds regardless). */
function takeOver(worker: ServiceWorker, go: () => void): void {
	const once = (how: "controllerchange" | "timeout") => {
		if (isLeaving) return;
		isLeaving = true;
		// How the switch went (2026-11-21): an iPhone app kept starting on the old build after one.
		void logInfo("app-update: take over", { how, workerState: worker.state });
		go();
	};
	navigator.serviceWorker.addEventListener("controllerchange", () => once("controllerchange"), { once: true });
	worker.postMessage({ type: "SKIP_WAITING" });
	window.setTimeout(() => once("timeout"), 3000);
}

/** What a way out is doing, step by step, so the screen can say so ("clear feedback on whats happening"). */
export type RecoveryStage = "checking" | "installing" | "opening" | "resetting";

/**
 * Takes the new version when there is one (waiting, or found by a quick check), then loads `to`
 * (or reloads); with no new version, just loads it. What every "reload" in the app should call.
 */
export async function reloadToLatest(to?: string, options: { onStage?: (stage: RecoveryStage) => void } = {}): Promise<void> {
	const { onStage } = options;
	const go = () => {
		onStage?.("opening");
		if (to) window.location.assign(to);
		else window.location.reload();
	};
	onStage?.("checking");
	const registration = await registrationHere();
	if (!registration) return go();
	try {
		if (!registration.waiting && !registration.installing) await registration.update();
	} catch {
		// Offline or the check failed: load what there is.
	}
	if (registration.installing || registration.waiting) onStage?.("installing");
	const worker = await waitingWorker(registration);
	if (!worker) return go();
	takeOver(worker, go);
}

/** The server said this build is too old: take the new version, or say so when that has not helped. */
export function requireUpdate(): void {
	if (isLeaving) return;
	if (mayReloadOnItsOwn()) {
		void reloadToLatest();
		return;
	}
	useUpdateRequired.setState({ isRequired: true });
}

/**
 * Reset app: forgets the installed app's code (the service worker and its caches, pictures
 * included) and opens Home from the server. The sign-in (a cookie) and the device's settings stay.
 */
export async function resetApp(options: { onStage?: (stage: RecoveryStage) => void } = {}): Promise<void> {
	options.onStage?.("resetting");
	try {
		const registrations = (await navigator.serviceWorker?.getRegistrations()) ?? [];
		await Promise.all(registrations.map((registration) => registration.unregister()));
	} catch {
		// Nothing registered, or no service workers here.
	}
	try {
		const names = (await globalThis.caches?.keys()) ?? [];
		await Promise.all(names.map((name) => caches.delete(name)));
	} catch {
		// No Cache Storage here.
	}
	options.onStage?.("opening");
	window.location.replace("/");
}

/**
 * Takes the version waiting, when nothing is in hand. Once per two minutes: a version that did not
 * go in (the reload brought the old one back) leaves Update on the banner instead of a loop.
 */
async function takeWaitingVersion(): Promise<void> {
	if (isMidTask() || isLeaving) return;
	const worker = (await registrationHere())?.waiting;
	if (!worker || !mayReloadOnItsOwn(AUTO_GUARD_KEY)) return;
	useNewVersion.setState({ stage: "updating", isHeld: false });
	takeOver(worker, () => window.location.reload());
}

/** Layers 1 and 2: called once the service worker is registered (`pwa-init.ts`). */
export function startUpdateChecks(): void {
	if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
	let lastCheck = Date.now();
	const check = async () => {
		lastCheck = Date.now();
		try {
			await (await registrationHere())?.update();
		} catch {
			// Offline: the next check will do.
		}
	};
	window.setInterval(() => {
		if (document.visibilityState === "visible") void check();
	}, CHECK_EVERY_MS);
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "hidden") return;
		// Back in the app: a version that waited while a form was open goes in once nothing is in hand.
		void registrationHere().then((registration) => {
			if (registration?.waiting) takeWhenFree();
		});
		if (Date.now() - lastCheck >= RECHECK_ON_RETURN_MS) void check();
	});
	window.addEventListener("online", () => void check());
	// What a launch finds (2026-11-21, docs/research/sentry-triage.md): an installed iPhone app kept
	// starting on the old build, refused by the server each time, after taking the new one the visit
	// before. The release on the log line says which build started; the rest says what was waiting.
	void registrationHere().then((registration) =>
		logInfo("app-update: launch", {
			waiting: String(Boolean(registration?.waiting)),
			installing: String(Boolean(registration?.installing)),
			controlled: String(Boolean(navigator.serviceWorker.controller)),
			standalone: String(window.matchMedia?.("(display-mode: standalone)").matches ?? false),
		}),
	);
	// A version that finished downloading last time goes in before the person begins.
	void takeWaitingVersion();
}

/**
 * Layer 4 for code: a part of the app that is no longer on the server (a deploy replaced the
 * build this tab started with) takes the new version instead of failing. Called first thing in
 * `main.tsx`, before any route's code is fetched; once per two minutes, then the error shows.
 */
export function listenForStaleChunks(): void {
	window.addEventListener("vite:preloadError", (event) => {
		if (!mayReloadOnItsOwn()) return;
		event.preventDefault();
		void reloadToLatest();
	});
}
