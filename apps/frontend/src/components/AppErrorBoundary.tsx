import { CustomErrorBoundary } from "@frontend/components/error_fallback";
import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * The last net above the router (route errors have their own page,
 * `error_fallback`). Our own, not Sentry's, so the SDK stays out of the first
 * bundle (ported from MyPropInfo); the error is reported through a lazy import.
 */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
	state = { hasError: false };

	static getDerivedStateFromError() {
		return { hasError: true };
	}

	componentDidCatch(error: Error, info: ErrorInfo) {
		void import("@sentry/react").then((Sentry) =>
			Sentry.withScope((scope) => {
				scope.setTag("level", "top-level");
				scope.setExtra("componentStack", info.componentStack);
				Sentry.captureException(error);
			}),
		);
	}

	render() {
		return this.state.hasError ? <CustomErrorBoundary /> : this.props.children;
	}
}
