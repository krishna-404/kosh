import { PwaInstallSheet } from "@frontend/components/pwa/PwaInstallSheet";
import { INSTALL_COPY } from "@frontend/copy/install.copy";
import { type PwaInstallState, usePwaInstall } from "@frontend/hooks/usePwaInstall";
import { notify } from "@frontend/utils/notify";
import { createContext, type ReactNode, useContext, useEffect, useRef } from "react";

/**
 * One install state for the tree: the profile's install row, the push ask
 * and the install sheet all read it, and any of them can call `install()`.
 */
const Ctx = createContext<PwaInstallState | null>(null);

/**
 * While the browser installs (after Install in its dialog, until it reports
 * done), a note says so, wherever install was started from, so nobody
 * wonders whether the tap did anything; then it says where the app is now.
 */
const useInstallProgressNote = (isInstalling: boolean, isInstalled: boolean) => {
	const wasInstalling = useRef(false);
	useEffect(() => {
		if (isInstalling) {
			wasInstalling.current = true;
			notify({ message: INSTALL_COPY.installing, duration: 20_000 });
			return;
		}
		if (!wasInstalling.current) return;
		wasInstalling.current = false;
		if (isInstalled) notify({ message: INSTALL_COPY.installed, duration: 8000 });
	}, [isInstalling, isInstalled]);
};

export const PwaInstallHost = ({ children }: { children: ReactNode }) => {
	const state = usePwaInstall();
	useInstallProgressNote(state.isInstalling, state.isInstalled);
	return (
		<Ctx.Provider value={state}>
			{children}
			<PwaInstallSheet />
		</Ctx.Provider>
	);
};

/** The same, or null outside the host: an offer to install is then simply not made. */
export const usePwaInstallOrNull = () => useContext(Ctx);

export const usePwaInstallCtx = () => {
	const ctx = useContext(Ctx);
	if (!ctx) throw new Error("usePwaInstallCtx must be used inside <PwaInstallHost>");
	return ctx;
};
