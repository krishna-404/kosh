import { TopProgressBar } from "@frontend/components/layout/TopProgressBar";
import { UpdateBanner } from "@frontend/components/pwa/UpdateBanner";
import { Outlet } from "react-router";

export const RootLayout = () => {
	return (
		<>
			<TopProgressBar />
			<Outlet />
			<UpdateBanner />
		</>
	);
};
