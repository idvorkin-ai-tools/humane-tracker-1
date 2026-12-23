import { beforeEach, describe, expect, it } from "vitest";
import { audioRecordingDB } from "../config/audioRecordingDB";
import { db } from "../config/db";
import { affirmationLogRepository } from "./affirmationLogRepository";
import { audioRecordingRepository } from "./audioRecordingRepository";
import { entryRepository } from "./entryRepository";
import { habitRepository } from "./habitRepository";
import { adoptGuestData, GUEST_USER_ID } from "./transactions";

async function createData(userId: string) {
	const habitId = await habitRepository.create({
		name: `${userId} habit`,
		category: "Mobility",
		targetPerWeek: 3,
		userId,
	});
	await entryRepository.add({ habitId, userId, date: new Date(), value: 1 });
	await affirmationLogRepository.create({
		userId,
		affirmationTitle: "Grateful",
		logType: "grateful",
		note: "sun",
		date: new Date(),
	});
	await audioRecordingRepository.create({
		userId,
		audioBlob: new Blob(["sound"]),
		mimeType: "audio/webm",
		durationMs: 1000,
		affirmationTitle: "Grateful",
		recordingContext: "grateful",
		date: new Date(),
		transcriptionStatus: "pending",
	});
}

async function countShown(userId: string) {
	return [
		(await habitRepository.getByUserId(userId)).length,
		(await entryRepository.getByUserId(userId)).length,
		(await affirmationLogRepository.getByUserId(userId)).length,
		(await audioRecordingRepository.getByUserId(userId)).length,
	];
}

describe("adoptGuestData", () => {
	beforeEach(async () => {
		await db.habits.clear();
		await db.entries.clear();
		await db.affirmationLogs.clear();
		await audioRecordingDB.audioRecordings.clear();
	});

	it("shows the guest's data to the user who signed in", async () => {
		await createData(GUEST_USER_ID);
		await createData("me@example.com");

		await adoptGuestData("me@example.com");

		expect(await countShown("me@example.com")).toEqual([2, 2, 2, 2]);
		expect(await countShown(GUEST_USER_ID)).toEqual([0, 0, 0, 0]);
	});

	it("leaves other users' data alone and can run again", async () => {
		await createData("someone-else");

		await adoptGuestData("me@example.com");
		await adoptGuestData("me@example.com");

		expect(await countShown("someone-else")).toEqual([1, 1, 1, 1]);
		expect(await countShown("me@example.com")).toEqual([0, 0, 0, 0]);
	});
});
