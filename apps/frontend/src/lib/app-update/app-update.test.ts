// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("requireUpdate", () => {
	const reload = vi.fn();

	beforeEach(() => {
		vi.resetModules();
		sessionStorage.clear();
		reload.mockReset();
		Object.defineProperty(window, "location", { value: { ...window.location, reload }, configurable: true });
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("takes the new version the first time the server asks", async () => {
		const { requireUpdate, useUpdateRequired } = await import("./app-update");
		requireUpdate();
		await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
		expect(useUpdateRequired.getState().isRequired).toBe(false);
	});

	it("says Update needed instead of looping when the reload did not help", async () => {
		sessionStorage.setItem("kosh.update.reloadedAt", String(Date.now()));
		const { requireUpdate, useUpdateRequired } = await import("./app-update");
		requireUpdate();
		expect(reload).not.toHaveBeenCalled();
		expect(useUpdateRequired.getState().isRequired).toBe(true);
	});

	it("reloads on its own again once two minutes have passed", async () => {
		sessionStorage.setItem("kosh.update.reloadedAt", String(Date.now() - 3 * 60_000));
		const { requireUpdate } = await import("./app-update");
		requireUpdate();
		await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
	});
});

/** A service worker as the browser hands it over: its state, and the events the page listens to. */
class FakeWorker extends EventTarget {
	state: ServiceWorkerState = "installing";
	become(state: ServiceWorkerState) {
		this.state = state;
		this.dispatchEvent(new Event("statechange"));
	}
}

const fakeRegistration = () =>
	Object.assign(new EventTarget(), { installing: null as FakeWorker | null, waiting: null as FakeWorker | null });

describe("a new version on its way (a banner while it downloads, then Update)", () => {
	const setController = (controller: object | null) =>
		Object.defineProperty(navigator, "serviceWorker", { value: { controller }, configurable: true });

	beforeEach(() => vi.resetModules());

	it("says it is downloading, then ready", async () => {
		setController({});
		const { followNewVersion, useNewVersion } = await import("./app-update");
		const registration = fakeRegistration();
		followNewVersion(registration as unknown as ServiceWorkerRegistration);
		expect(useNewVersion.getState().stage).toBe("none");

		const worker = new FakeWorker();
		registration.installing = worker;
		registration.dispatchEvent(new Event("updatefound"));
		expect(useNewVersion.getState().stage).toBe("downloading");

		registration.waiting = worker;
		worker.become("installed");
		expect(useNewVersion.getState().stage).toBe("ready");
	});

	it("says ready at once for a version that finished downloading earlier", async () => {
		setController({});
		const { followNewVersion, useNewVersion } = await import("./app-update");
		const registration = fakeRegistration();
		registration.waiting = new FakeWorker();
		followNewVersion(registration as unknown as ServiceWorkerRegistration);
		expect(useNewVersion.getState().stage).toBe("ready");
	});

	it("says nothing on the very first install, which is no update", async () => {
		setController(null);
		const { followNewVersion, useNewVersion } = await import("./app-update");
		const registration = fakeRegistration();
		followNewVersion(registration as unknown as ServiceWorkerRegistration);
		registration.installing = new FakeWorker();
		registration.dispatchEvent(new Event("updatefound"));
		expect(useNewVersion.getState().stage).toBe("none");
	});
});

describe("what a self-update waits for (no update while the person is on a form)", () => {
	beforeEach(() => {
		vi.resetModules();
		document.body.innerHTML = "";
	});

	it("goes ahead on a page with nothing in hand", async () => {
		const { isMidTask } = await import("./app-update");
		document.body.innerHTML = "<main><h1>Properties</h1><button>Add</button></main>";
		expect(isMidTask()).toBe(false);
	});

	it("waits while a sheet or dialog is open, every form's way of opening", async () => {
		const { isMidTask } = await import("./app-update");
		document.body.innerHTML = '<section role="dialog" aria-modal="true"><h2>Add contact</h2></section>';
		expect(isMidTask()).toBe(true);
	});

	it("waits while a field is being typed in, but not for a focused checkbox", async () => {
		const { isMidTask } = await import("./app-update");
		document.body.innerHTML = '<input id="name" /><input id="tick" type="checkbox" />';
		(document.getElementById("tick") as HTMLInputElement).focus();
		expect(isMidTask()).toBe(false);
		(document.getElementById("name") as HTMLInputElement).focus();
		expect(isMidTask()).toBe(true);
	});

	it("waits while something typed is still on screen, after the field lost focus", async () => {
		const { isMidTask } = await import("./app-update");
		document.body.innerHTML = '<textarea id="note"></textarea><button id="elsewhere">x</button>';
		const note = document.getElementById("note") as HTMLTextAreaElement;
		note.value = "Owner wants 1.2 Cr";
		note.dispatchEvent(new Event("input", { bubbles: true }));
		(document.getElementById("elsewhere") as HTMLButtonElement).focus();
		expect(isMidTask()).toBe(true);

		note.value = "";
		expect(isMidTask()).toBe(false);
		note.value = "again";
		note.dispatchEvent(new Event("input", { bubbles: true }));
		note.remove();
		expect(isMidTask()).toBe(false);
	});
});

describe("taking a new version without a click (\"auto-update happens and user doesnt have to click on update\")", () => {
	const reload = vi.fn();
	let registration: ReturnType<typeof fakeRegistration>;
	let worker: FakeWorker & { postMessage: ReturnType<typeof vi.fn> };

	beforeEach(() => {
		vi.resetModules();
		vi.useFakeTimers();
		sessionStorage.clear();
		document.body.innerHTML = "";
		reload.mockReset();
		Object.defineProperty(window, "location", { value: { ...window.location, reload }, configurable: true });
		registration = fakeRegistration();
		worker = Object.assign(new FakeWorker(), { postMessage: vi.fn() });
		Object.defineProperty(navigator, "serviceWorker", {
			value: { controller: {}, getRegistration: async () => registration, addEventListener: vi.fn() },
			configurable: true,
		});
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	const downloadNewVersion = () => {
		registration.installing = worker;
		registration.dispatchEvent(new Event("updatefound"));
		registration.installing = null;
		registration.waiting = worker;
		worker.become("installed");
	};

	it("takes it on its own once it has downloaded, on a page with nothing in hand", async () => {
		const { followNewVersion, useNewVersion } = await import("./app-update");
		followNewVersion(registration as unknown as ServiceWorkerRegistration);
		downloadNewVersion();
		await vi.advanceTimersByTimeAsync(4_500);
		expect(worker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
		expect(useNewVersion.getState().stage).toBe("updating");
		await vi.advanceTimersByTimeAsync(3_000);
		expect(reload).toHaveBeenCalledTimes(1);
	});

	it("waits while a form is open and is out of its way, then takes it once the form has closed", async () => {
		const { followNewVersion, useNewVersion } = await import("./app-update");
		document.body.innerHTML = '<section id="form" role="dialog" aria-modal="true"></section>';
		followNewVersion(registration as unknown as ServiceWorkerRegistration);
		downloadNewVersion();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(worker.postMessage).not.toHaveBeenCalled();
		expect(useNewVersion.getState()).toMatchObject({ stage: "ready", isHeld: true });

		document.getElementById("form")?.remove();
		await vi.advanceTimersByTimeAsync(4_500);
		expect(worker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
	});

	it("does not reload again and again when the last one did not take: Update stays on the banner", async () => {
		sessionStorage.setItem("kosh.update.autoAt", String(Date.now()));
		const { followNewVersion, useNewVersion } = await import("./app-update");
		followNewVersion(registration as unknown as ServiceWorkerRegistration);
		downloadNewVersion();
		await vi.advanceTimersByTimeAsync(10_000);
		expect(worker.postMessage).not.toHaveBeenCalled();
		expect(useNewVersion.getState()).toMatchObject({ stage: "ready", isHeld: false });
	});
});
