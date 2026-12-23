import { render } from "@testing-library/react";
import { useObservable } from "dexie-react-hooks";
import { describe, expect, it, vi } from "vitest";
import App from "./App";
import { adoptGuestData } from "./repositories";

// Mock Dexie database and hooks
vi.mock("./config/db", () => ({
	db: {
		habits: {
			toArray: vi.fn(() => Promise.resolve([])),
			where: vi.fn(() => ({
				equals: vi.fn(() => ({
					toArray: vi.fn(() => Promise.resolve([])),
				})),
			})),
		},
		entries: {
			toArray: vi.fn(() => Promise.resolve([])),
			where: vi.fn(() => ({
				equals: vi.fn(() => ({
					toArray: vi.fn(() => Promise.resolve([])),
				})),
			})),
		},
		cloud: {
			currentUser: null,
		},
	},
}));

vi.mock("dexie-react-hooks", () => ({
	useObservable: vi.fn(() => null),
	useLiveQuery: vi.fn(() => undefined),
}));

vi.mock("./repositories", async (importOriginal) => ({
	...(await importOriginal<typeof import("./repositories")>()),
	adoptGuestData: vi.fn(() => Promise.resolve()),
}));

describe("App", () => {
	it("renders habit tracker", () => {
		render(<App />);
		expect(document.body).toBeTruthy();
	});

	it("merges guest data once the user is signed in", () => {
		const { rerender } = render(<App />);
		expect(adoptGuestData).not.toHaveBeenCalled();

		vi.mocked(useObservable).mockReturnValue({ userId: "me@example.com" });
		rerender(<App />);

		expect(adoptGuestData).toHaveBeenCalledWith("me@example.com");
	});
});
