import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { RecoveryActions } from "@frontend/components/pwa/RecoveryActions";
import { useEffect } from "react";
import { useInRouterContext, useRouteError } from "react-router";

/**
 * A screen that failed, with the ways out: Reload takes the new version first
 * when there is one (an old build is the usual cause), and Reset app clears the
 * saved app while keeping the sign-in (lib/app-update).
 */
export const ErrorFallback = ({ error }: { error?: unknown }) => {
	const message = error instanceof Error ? error.message : null;
	return (
		<Box
			role="alert"
			sx={{
				minHeight: "60dvh",
				display: "grid",
				placeItems: "center",
				px: 2,
				textAlign: "center",
			}}
		>
			<Box sx={{ maxWidth: 380, display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
				<Typography variant="h2" component="h1">
					Something went wrong
				</Typography>
				<Typography variant="body2" color="text.secondary">
					This screen couldn't open. Reload to try again; you stay signed in.
				</Typography>
				{message && (
					<Typography variant="caption" color="text.disabled" sx={{ wordBreak: "break-word" }}>
						{message}
					</Typography>
				)}
				<RecoveryActions tryLabel="Reload" />
			</Box>
		</Box>
	);
};

const RouteErrorFallback = () => {
	const error = useRouteError();
	return <ReportedError error={error} />;
};

const ReportedError = ({ error }: { error?: unknown }) => {
	useEffect(() => {
		if (!error) return;
		// Lazily capture exception if Sentry is available
		void import("@sentry/react").then((Sentry) => {
			Sentry.captureException(error);
		});
	}, [error]);
	return <ErrorFallback error={error} />;
};

/**
 * The router's error element, and the top-level boundary's fallback (outside
 * the router, where there is no route error to read; Sentry has the error).
 */
export const CustomErrorBoundary = () =>
	useInRouterContext() ? <RouteErrorFallback /> : <ErrorFallback />;
