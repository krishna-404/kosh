import { TopProgressBar } from "@frontend/components/layout/TopProgressBar";
import { UpdateBanner } from "@frontend/components/pwa/UpdateBanner";
import { useServiceWorkerNavigation } from "@frontend/hooks/use-service-worker-navigation";
import { Outlet } from "react-router";

export const RootLayout = () => {
	// A notification tapped while the app is open shows its screen here.
	useServiceWorkerNavigation();
	return (
		<>
			<TopProgressBar />
			<Outlet />
			<UpdateBanner />
		</>
	);
};
