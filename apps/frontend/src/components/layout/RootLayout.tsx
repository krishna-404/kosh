import { TopProgressBar } from "@frontend/components/layout/TopProgressBar";
import { UpdateBanner } from "@frontend/components/pwa/UpdateBanner";
import { useFocusedFieldVisible } from "@frontend/hooks/use-focused-field-visible";
import { useServiceWorkerNavigation } from "@frontend/hooks/use-service-worker-navigation";
import { Outlet, ScrollRestoration } from "react-router";
import { scrollKey } from "./scroll.key";

export const RootLayout = () => {
	// A notification tapped while the app is open shows its screen here.
	useServiceWorkerNavigation();
	// The field being typed in stays above a phone's keyboard.
	useFocusedFieldVisible();
	return (
		<>
			<TopProgressBar />
			{/* First in the page, so a new version's strip pushes everything below it down. */}
			<UpdateBanner />
			<Outlet />
			<ScrollRestoration getKey={scrollKey} />
		</>
	);
};
