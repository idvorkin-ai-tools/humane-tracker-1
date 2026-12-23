import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "../config/db";
import {
	affirmationLogRepository,
	entryRepository,
	habitRepository,
	toDateString,
} from "../repositories";
import { exportAllData, importAllData } from "./dataService";

const originalTZ = process.env.TZ;

async function clearAll() {
	await db.habits.clear();
	await db.entries.clear();
	await db.affirmationLogs.clear();
}

async function backupMadeInSeattle(): Promise<string> {
	process.env.TZ = "America/Los_Angeles";
	const habitId = await habitRepository.create({
		name: "Stretch",
		category: "Mobility",
		targetPerWeek: 3,
		userId: "old-user",
	});
	const day = new Date(2026, 6, 10);
	await entryRepository.add({
		habitId,
		userId: "old-user",
		date: day,
		value: 1,
	});
	await affirmationLogRepository.create({
		userId: "old-user",
		affirmationTitle: "Grateful",
		logType: "grateful",
		note: "sun",
		date: day,
	});
	return JSON.stringify(await exportAllData());
}

describe("backup export and import", () => {
	beforeEach(clearAll);
	afterEach(() => {
		if (originalTZ === undefined) delete process.env.TZ;
		else process.env.TZ = originalTZ;
	});

	it.each([
		"Pacific/Honolulu",
		"America/Los_Angeles",
		"Asia/Tokyo",
	])("keeps the day of entries and notes when imported in %s", async (timeZone) => {
		const backup = await backupMadeInSeattle();
		await clearAll();
		process.env.TZ = timeZone;

		await importAllData(JSON.parse(backup), "replace", "me");

		const [entry] = await entryRepository.getByUserId("me");
		const [log] = await affirmationLogRepository.getByUserId("me");
		expect(toDateString(entry.date)).toBe("2026-07-10");
		expect(toDateString(log.date)).toBe("2026-07-10");
	});

	it("shows everything to the user who imports it", async () => {
		const backup = await backupMadeInSeattle();
		await clearAll();

		await importAllData(JSON.parse(backup), "merge", "me");

		expect(await habitRepository.countByUserId("me")).toBe(1);
		expect(await entryRepository.countByUserId("me")).toBe(1);
		expect(await affirmationLogRepository.getByUserId("me")).toHaveLength(1);
	});

	it("still reads backups that hold UTC timestamps", async () => {
		const backup = JSON.parse(await backupMadeInSeattle());
		await clearAll();
		backup.entries[0].date = "2026-07-10T07:00:00.000Z"; // midnight in Seattle

		await importAllData(backup, "replace", "me");

		const [entry] = await entryRepository.getByUserId("me");
		expect(toDateString(entry.date)).toBe("2026-07-10");
	});
});
