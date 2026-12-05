import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { db } from "@backend/db/db";
import { devicesRouter } from "@backend/modules/devices/devices.router";
import { notificationsRouter } from "@backend/modules/notifications/notifications.router";
import { defaultContext } from "@backend/test/setup";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { INSTALL_OFFER_EVERY_MS } from "@connected-repo/zod-schemas/device/devices";
import { createRouterClient } from "@orpc/server";
import { ulid } from "ulid";
import { describe, expect, it } from "vitest";
import {
	applyDeviceCookie,
	DEVICE_COOKIE,
	deviceKeyOf,
} from "./device_cookie.devices.middleware";
import { deviceStateFor } from "./services/device_state.devices.service";
import { reconcileUserFcmDevices } from "./services/reconcile.devices.service";
import { reportDevice } from "./services/report.devices.service";

const IPHONE_SAFARI =
	"Mozilla/5.0 (iPhone; CPU iPhone OS 17_4_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Mobile/15E148 Safari/604.1";
const IPHONE_APP =
	"Mozilla/5.0 (iPhone; CPU iPhone OS 17_4_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const SIGNATURE = {
	screen: "393x852@3",
	timeZone: "Asia/Kolkata",
	language: "en-IN",
};
const DAY = 24 * 60 * 60 * 1000;

const requireContext = () => {
	if (!defaultContext) throw new Error("defaultContext not initialized");
	return defaultContext;
};

/** A key in the cookie's own shape (22 base64url characters). */
const newKey = () => ulid().slice(0, 22);

/** The signed-in test person's headers, from a given device and browser. */
const headersFor = (
	headers: Headers,
	key: string | null,
	agent = IPHONE_SAFARI,
) => {
	const next = new Headers(headers);
	if (key)
		next.set(
			"cookie",
			`${headers.get("cookie") ?? ""}; ${DEVICE_COOKIE}=${key}.0`,
		);
	next.set("user-agent", agent);
	return next;
};

const clientFor = (key: string | null, agent = IPHONE_SAFARI) => {
	const ctx = requireContext();
	return createRouterClient(devicesRouter, {
		context: { ...ctx, reqHeaders: headersFor(ctx.reqHeaders, key, agent) },
	});
};

const exchange = (url: string, headers: Record<string, string> = {}) => {
	const req = new IncomingMessage(new Socket());
	req.url = url;
	req.headers = headers;
	const res = new ServerResponse(req);
	return { req, res };
};

const setCookies = (res: ServerResponse) => {
	const value = res.getHeader("set-cookie");
	return Array.isArray(value)
		? value
		: value === undefined
			? []
			: [String(value)];
};

describe("the device cookie", () => {
	it("is issued on the app's calls, kept, and written into the request itself", () => {
		const { req, res } = exchange("/api/user-app/devices/here");
		const key = applyDeviceCookie(req, res);
		expect(key).toMatch(/^[A-Za-z0-9_-]{22}$/);
		expect(
			deviceKeyOf(new Headers({ cookie: String(req.headers.cookie) })),
		).toBe(key);
		res.writeHead(200);
		const [cookie] = setCookies(res);
		expect(cookie).toContain(`${DEVICE_COOKIE}=${key}.`);
		expect(cookie).toContain("HttpOnly");
		expect(cookie).toContain("SameSite=Lax");
		expect(cookie).toContain(`Max-Age=${400 * 24 * 60 * 60}`);
	});

	it("survives a handler that replaces set-cookie, and one that passes it to writeHead", () => {
		const { req, res } = exchange("/api/auth/sign-in/email");
		const key = applyDeviceCookie(req, res);
		res.setHeader("set-cookie", ["session=abc"]);
		res.writeHead(200, { "set-cookie": ["other=1"] });
		const sent = setCookies(res).join("\n");
		expect(sent).toContain("other=1");
		expect(sent).toContain(`${DEVICE_COOKIE}=${key}.`);
	});

	it("is kept as it is, then renewed with the same key when a month old", () => {
		const now = Date.now();
		const today = Math.floor(now / DAY).toString(36);
		const fresh = exchange("/api/user-app/x", {
			cookie: `${DEVICE_COOKIE}=${"a".repeat(22)}.${today}`,
		});
		expect(applyDeviceCookie(fresh.req, fresh.res, now)).toBe("a".repeat(22));
		fresh.res.writeHead(200);
		expect(setCookies(fresh.res)).toEqual([]);

		const old = exchange("/api/user-app/x", {
			cookie: `${DEVICE_COOKIE}=${"b".repeat(22)}.${(Math.floor(now / DAY) - 31).toString(36)}`,
		});
		expect(applyDeviceCookie(old.req, old.res, now)).toBe("b".repeat(22));
		old.res.writeHead(200);
		expect(setCookies(old.res)[0]).toContain(
			`${DEVICE_COOKIE}=${"b".repeat(22)}.${today}`,
		);
	});

	it("is not given to bearer calls, nor outside sign-in and the app's procedures", () => {
		const bearer = exchange("/api/user-app/x", { authorization: "Bearer abc" });
		expect(applyDeviceCookie(bearer.req, bearer.res)).toBeNull();
		const media = exchange("/media/token");
		expect(applyDeviceCookie(media.req, media.res)).toBeNull();
		media.res.writeHead(200);
		expect(setCookies(media.res)).toEqual([]);
	});
});

describe("devices.report and devices.here", () => {
	it("makes one row per device, refreshes it, and keeps the first install", async () => {
		const ctx = requireContext();
		const key = newKey();
		const client = clientFor(key, IPHONE_APP);
		await client.report({
			...SIGNATURE,
			isStandalone: true,
			pushPermission: "prompt",
		});
		const first = await db.devices
			.where({ userId: ctx.user.id, deviceKey: key })
			.take();
		expect(first).toMatchObject({
			platform: "ios",
			os: "iOS",
			osVersion: "17.4.1",
			isStandalone: true,
			...SIGNATURE,
		});
		expect(first.installedAt).not.toBeNull();
		await client.report({ pushPermission: "granted" });
		const rows = await db.devices.where({ userId: ctx.user.id }).all();
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			installedAt: first.installedAt,
			pushPermission: "granted",
		});
	});

	it("pairs an iPhone's Safari with its own Home Screen app, and not a second iPhone's", async () => {
		const safari = newKey();
		await clientFor(safari).report({ ...SIGNATURE });
		expect((await clientFor(safari).here()).installedHere).toBe(false);
		await clientFor(newKey(), IPHONE_APP).report({
			...SIGNATURE,
			isStandalone: true,
		});
		expect(await clientFor(safari).here()).toMatchObject({
			known: true,
			installedHere: true,
			installOfferDue: false,
		});
		// A second identical iPhone with the app: two match, so none does, and the offer shows.
		await clientFor(newKey(), IPHONE_APP).report({
			...SIGNATURE,
			isStandalone: true,
		});
		expect(await clientFor(safari).here()).toMatchObject({
			installedHere: false,
			installOfferDue: true,
		});
	});

	it("offers the install again 48 hours after it was last shown or closed here", async () => {
		const ctx = requireContext();
		const key = newKey();
		await clientFor(key).recordInstallTry({ step: "shown" });
		expect((await clientFor(key).here()).installOfferDue).toBe(false);
		expect(
			(
				await deviceStateFor(
					ctx.user.id,
					key,
					Date.now() + INSTALL_OFFER_EVERY_MS,
				)
			).installOfferDue,
		).toBe(true);
		// Another device of the account was never offered.
		expect((await clientFor(newKey()).here()).installOfferDue).toBe(true);
	});

	it("asks what happened on an iPhone an hour after the steps, once", async () => {
		const ctx = requireContext();
		const key = newKey();
		await clientFor(key).recordInstallTry({ step: "steps" });
		expect((await clientFor(key).here()).askInstallBlocker).toBe(false);
		expect(
			(await deviceStateFor(ctx.user.id, key, Date.now() + 2 * 60 * 60 * 1000))
				.askInstallBlocker,
		).toBe(true);
		await clientFor(key).recordInstallTry({
			step: "answered",
			reason: "skipped",
		});
		expect(
			(await deviceStateFor(ctx.user.id, key, Date.now() + 2 * 60 * 60 * 1000))
				.askInstallBlocker,
		).toBe(false);
	});

	it("knows nothing without the cookie, and records nothing", async () => {
		const ctx = requireContext();
		const client = clientFor(null);
		await client.report({ isStandalone: true });
		expect(await client.here()).toMatchObject({
			known: false,
			installedHere: false,
			pushHere: false,
		});
		expect(await db.devices.where({ userId: ctx.user.id }).exists()).toBe(
			false,
		);
	});
});

describe("push on a device", () => {
	it("is on here with an address, and off after devices.pushOff", async () => {
		const key = newKey();
		const client = clientFor(key);
		await client.report({ fcmToken: `t_${ulid()}` });
		expect((await client.here()).pushHere).toBe(true);
		await client.pushOff({ reason: "switched_off" });
		const state = await client.here();
		expect(state.pushHere).toBe(false);
		const ctx = requireContext();
		expect(
			await db.devices
				.where({ userId: ctx.user.id, deviceKey: key })
				.pluck("pushOffReason"),
		).toEqual(["switched_off"]);
	});

	it("moves the address to the account now signed in on that phone", async () => {
		const ctx = requireContext();
		const token = `t_${ulid()}`;
		const key = newKey();
		await reportDevice({
			userId: ctx.user.id,
			deviceKey: key,
			report: { fcmToken: token },
			headers: new Headers(),
		});
		const next = await createUserAndLogin({
			email: `next-${ulid()}@example.com`,
		});
		await reportDevice({
			userId: next.user.id,
			deviceKey: key,
			report: { fcmToken: token },
			headers: new Headers(),
		});
		const live = await db.devices
			.where({ fcmToken: token, pushOffAt: null })
			.pluck("userId");
		expect(live).toEqual([next.user.id]);
		expect(
			await db.devices
				.where({ userId: ctx.user.id, fcmToken: token })
				.pluck("pushOffReason"),
		).toEqual(["replaced"]);
	});

	it("takes over the address of a row copied from push_devices", async () => {
		const ctx = requireContext();
		const token = `t_${ulid()}`;
		const now = Date.now();
		await db.devices.create({
			id: ulid(),
			userId: ctx.user.id,
			deviceKey: `legacy-${ulid()}`,
			platform: "ios",
			fcmToken: token,
			firstSeenAt: now,
			lastSeenAt: now,
		});
		await clientFor(newKey()).report({ fcmToken: token });
		const rows = await db.devices
			.where({ userId: ctx.user.id, fcmToken: token })
			.select("deviceKey", "pushOffReason")
			.all();
		expect(
			rows.find((row) => row.deviceKey.startsWith("legacy-"))?.pushOffReason,
		).toBe("replaced");
		expect(
			rows.find((row) => !row.deviceKey.startsWith("legacy-"))?.pushOffReason,
		).toBeNull();
	});

	it("leaves the reconcile a no-op without Novu", async () => {
		const ctx = requireContext();
		expect(await reconcileUserFcmDevices(ctx.user.id)).toEqual({ pruned: 0 });
	});
});

describe("the device asks", () => {
	it("keeps Not now on the account, on the snooze ladder, and clears it on a grant", async () => {
		const client = clientFor(newKey());
		expect(await client.asks()).toEqual({});
		const { asks } = await client.recordAsk({
			kind: "push",
			outcome: "snoozed",
		});
		expect(asks.push?.snoozes).toBe(1);
		expect(asks.push?.snoozedUntil).toBeGreaterThan(Date.now() + 2 * DAY);
		// Another device of the same account reads the same answer.
		expect((await clientFor(newKey()).asks()).push?.snoozes).toBe(1);
		const granted = await client.recordAsk({
			kind: "push",
			outcome: "granted",
		});
		expect(granted.asks.push?.snoozedUntil).toBeUndefined();
		expect(granted.asks.push?.grantedAt).toBeTypeOf("number");
	});
});

describe("devices.list", () => {
	it("lists the person's devices and marks the one in hand", async () => {
		const key = newKey();
		await clientFor(key).report({ ...SIGNATURE });
		await clientFor(newKey(), IPHONE_APP).report({
			...SIGNATURE,
			isStandalone: true,
		});
		const list = await clientFor(key).list();
		expect(list).toHaveLength(2);
		expect(list.filter((device) => device.isThisDevice)).toHaveLength(1);
		expect(list.every((device) => device.installedHere)).toBe(true);
	});
});

describe("the old notifications procedures, as adapters", () => {
	it("registerDevice and revokeDevice write this device", async () => {
		const ctx = requireContext();
		const key = newKey();
		const old = createRouterClient(notificationsRouter, {
			context: { ...ctx, reqHeaders: headersFor(ctx.reqHeaders, key) },
		});
		const token = `t_${ulid()}`;
		await old.registerDevice({ fcmToken: token, platform: "ios" });
		expect((await clientFor(key).here()).pushHere).toBe(true);
		await old.revokeDevice({ fcmToken: token });
		expect((await clientFor(key).here()).pushHere).toBe(false);
	});
});
