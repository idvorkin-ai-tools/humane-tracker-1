import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toDateString } from "../repositories";

vi.mock("../services/habitService", () => ({
	habitService: {
		getHabitsWithStatus: vi.fn(() => Promise.resolve([])),
		subscribeToHabits: vi.fn(() => () => {}),
		subscribeToWeekEntries: vi.fn(() => () => {}),
	},
}));

import { habitService } from "../services/habitService";
import { useHabitTrackerVM } from "./useHabitTrackerVM";

describe("day columns while the app stays open", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 6, 10, 23, 59, 0));
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	const firstDay = (dates: Date[]) => toDateString(dates[0]);

	it("adds a column for the new day at midnight and reloads the entries", async () => {
		const { result } = renderHook(() => useHabitTrackerVM({ userId: "me" }));
		await act(() => vi.advanceTimersByTimeAsync(0));
		expect(firstDay(result.current.weekDates)).toBe("2026-07-10");

		await act(() => vi.advanceTimersByTimeAsync(61_000));

		expect(firstDay(result.current.weekDates)).toBe("2026-07-11");
		const lastCall = vi.mocked(habitService.subscribeToWeekEntries).mock
			.lastCall;
		expect(toDateString(lastCall![2])).toBe("2026-07-11");
		expect(result.current.isLoading).toBe(false);
	});

	it("catches up when the app is shown again after sleeping", async () => {
		const { result } = renderHook(() => useHabitTrackerVM({ userId: "me" }));
		await act(() => vi.advanceTimersByTimeAsync(0));

		vi.setSystemTime(new Date(2026, 6, 13, 8, 0, 0)); // timers did not run
		await act(async () => {
			document.dispatchEvent(new Event("visibilitychange"));
		});

		expect(firstDay(result.current.weekDates)).toBe("2026-07-13");
	});
});
