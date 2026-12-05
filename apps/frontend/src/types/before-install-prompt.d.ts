/** Chromium's install offer (`beforeinstallprompt`), not in the DOM lib. */
interface BeforeInstallPromptEvent extends Event {
	readonly platforms: string[];
	readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
	prompt(): Promise<void>;
}

interface WindowEventMap {
	beforeinstallprompt: BeforeInstallPromptEvent;
	appinstalled: Event;
}
