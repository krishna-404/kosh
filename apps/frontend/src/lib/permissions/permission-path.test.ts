import { describe, expect, it } from "vitest";
import { blockedHelpPlaceFor, offersInstallAfter, permissionPathFor } from "./permission-path";

const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IOS_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

describe("the permission path", () => {
	it("installs first only where the feature needs the app: notifications on an iPhone outside it", () => {
		expect(permissionPathFor("push", { isIOS: true, isStandalone: false })).toBe("INSTALL_FIRST");
		expect(permissionPathFor("push", { isIOS: true, isStandalone: true })).toBe("ASK");
		expect(permissionPathFor("push", { isIOS: false, isStandalone: false })).toBe("ASK");
	});

	it("offers the app after a permission only in a browser that can install it and does not have it", () => {
		const browser = { isIOS: true, isStandalone: false, installedHere: false, canInstall: true };
		expect(offersInstallAfter(browser)).toBe(true);
		expect(offersInstallAfter({ ...browser, installedHere: true })).toBe(false);
		expect(offersInstallAfter({ ...browser, isStandalone: true })).toBe(false);
		expect(offersInstallAfter({ ...browser, canInstall: false })).toBe(false);
	});

	it("names the one place to allow a blocked permission for this device and browser", () => {
		const base = { isIOS: false, isAndroid: false, isStandalone: false };
		expect(blockedHelpPlaceFor({ ...base, isIOS: true, userAgent: SAFARI })).toBe("IPHONE_SAFARI");
		expect(blockedHelpPlaceFor({ ...base, isIOS: true, isStandalone: true, userAgent: SAFARI })).toBe("IPHONE_APP");
		expect(blockedHelpPlaceFor({ ...base, isIOS: true, userAgent: IOS_CHROME })).toBe("IPHONE_OTHER_BROWSER");
		expect(blockedHelpPlaceFor({ ...base, isAndroid: true, userAgent: ANDROID })).toBe("ANDROID_BROWSER");
		expect(blockedHelpPlaceFor({ ...base, isAndroid: true, isStandalone: true, userAgent: ANDROID })).toBe("ANDROID_APP");
		expect(blockedHelpPlaceFor({ ...base, userAgent: MAC })).toBe("MAC");
		expect(blockedHelpPlaceFor({ ...base, userAgent: WINDOWS })).toBe("COMPUTER");
	});
});
