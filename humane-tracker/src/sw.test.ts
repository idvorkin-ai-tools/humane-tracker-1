import { describe, expect, it, vi } from "vitest";

vi.mock("dexie-cloud-addon/service-worker", () => ({}));
vi.mock("workbox-precaching", () => ({
	cleanupOutdatedCaches: vi.fn(),
	precacheAndRoute: vi.fn(),
}));

describe("service worker update", () => {
	it("takes over only when the page asks", async () => {
		const listeners = new Map<string, (event: unknown) => void>();
		const skipWaiting = vi.fn();
		vi.stubGlobal("self", {
			__WB_MANIFEST: [],
			addEventListener: (type: string, fn: (event: unknown) => void) =>
				listeners.set(type, fn),
			clients: { claim: vi.fn() },
			skipWaiting,
		});
		await import("./sw");

		listeners.get("install")?.({});
		listeners.get("message")?.({ data: { type: "SOMETHING_ELSE" } });
		expect(skipWaiting).not.toHaveBeenCalled();

		listeners.get("message")?.({ data: { type: "SKIP_WAITING" } });
		expect(skipWaiting).toHaveBeenCalledOnce();
		vi.unstubAllGlobals();
	});
});
