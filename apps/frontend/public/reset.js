// /reset: forget the installed app's code (the service
// worker and its caches) and open Home from the server. The sign-in (a cookie) and the device's
// settings stay. The same as Reset app on the error screens (src/lib/app-update/app-update.ts).
// Each step says itself.
const say = (text) => {
	const step = document.getElementById("step");
	if (step) step.textContent = text;
};
(async () => {
	say("Clearing the saved app…");
	try {
		const registrations = navigator.serviceWorker ? await navigator.serviceWorker.getRegistrations() : [];
		await Promise.all(registrations.map((registration) => registration.unregister()));
	} catch (_) {}
	try {
		const names = self.caches ? await caches.keys() : [];
		await Promise.all(names.map((name) => caches.delete(name)));
	} catch (_) {}
	say("Opening Kosh…");
	window.location.replace("/");
})();
