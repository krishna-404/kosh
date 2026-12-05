/*
 * Copyright (c) 2025 Hexatech Hub Solutions LLP, India
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 */
// Before anything parses: no `new Function` probe for the CSP to report.
import "@frontend/zod-jitless";
import "@frontend/fonts";
// Catches the browser's install offer before anything renders: it fires once, early.
import "@frontend/utils/install-prompt";
import App from "@frontend/App.tsx";
import { listenForStaleChunks } from "@frontend/lib/app-update/app-update";
import { applyStoredColorScheme } from "@frontend/utils/color_scheme";
import { queryClient } from "@frontend/utils/queryClient";
import { followSignOutInOtherTabs } from "@frontend/utils/signout.utils";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { initInstrumentation } from "./instrumentation";

// Defensive mounting: ensure the root element exists and create the root
// only once. This pattern is compatible with React 18/19 root API and is
// resilient for incremental upgrades and hydration strategies.
// Paint in the right colour scheme from the first frame.
applyStoredColorScheme();
// A part of the app a deploy removed takes the new version instead of failing.
listenForStaleChunks();
// Signing out in one tab signs out every tab of this browser.
followSignOutInOtherTabs();
// A page the browser restored from its back/forward cache skipped the auth
// loader: Back could show the app to someone who signed out, or the sign-in
// page to someone signed in. Load it afresh so the session decides (ported
// from MyPropInfo).
window.addEventListener("pageshow", (event) => {
	if (event.persisted) window.location.reload();
});

const container = document.getElementById("root");
if (!container) {
	throw new Error("Root element with id \"root\" not found");
}

const root = createRoot(container, {
  // Simple error logging until Sentry loads
  onUncaughtError: (error, errorInfo) => {
    console.error('Uncaught error:', error, errorInfo.componentStack);
  },
});;

root.render(
	<StrictMode>
		<QueryClientProvider client={queryClient}>
				<App />
		</QueryClientProvider>
	</StrictMode>,
);

const startDeferredTasks = () => {

  // Wait one frame to ensure root.render() has settled visually
  requestAnimationFrame(() => {
    document.body.classList.add('app-mounted');
  });

  // Initialize PWA and background tasks after the critical path
  import('./pwa-init').then(m => m.initPWA());

  // Initialize Sentry/Instrumentation lazily
  initInstrumentation();
};

if ('requestIdleCallback' in window) {
  window.requestIdleCallback(() => startDeferredTasks());
} else {
  setTimeout(startDeferredTasks, 2000); // Fallback for browsers without idle support
}