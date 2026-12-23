import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioRecordingRecord } from "./types";

// A configured cloud that cannot be reached. Set before config/db is loaded.
vi.hoisted(() => {
	vi.stubEnv("VITE_DEXIE_CLOUD_URL", "https://unit-test.invalid");
	globalThis.fetch = () => Promise.reject(new Error("no network in tests"));
});

import { audioRecordingDB } from "../config/audioRecordingDB";
import { db } from "../config/db";
import {
	audioRecordingRepository,
	keepRecordingsLocal,
	moveLegacyRecordings,
} from "./audioRecordingRepository";

const uploadQueue = () => db.table("$audioRecordings_mutations");

function legacyRecord(id: string, note = "legacy"): AudioRecordingRecord {
	return {
		id,
		userId: "me",
		audioBlob: new Blob(["sound"], { type: "audio/webm" }),
		mimeType: "audio/webm",
		durationMs: 1000,
		affirmationTitle: note,
		recordingContext: "grateful",
		date: "2026-07-10",
		createdAt: "2026-07-10T12:00:00.000Z",
		transcriptionStatus: "pending",
	};
}

describe("voice recordings stay on the device", () => {
	beforeEach(async () => {
		await db.audioRecordings.clear();
		await uploadQueue().clear();
		await audioRecordingDB.audioRecordings.clear();
	});

	it("excludes the recordings table from cloud sync", async () => {
		await db.open();
		expect(db.cloud.schema?.audioRecordings.markedForSync).toBe(false);
		expect(db.cloud.schema?.habits.markedForSync).toBe(true);
	});

	it("saves new recordings outside the synced database", async () => {
		const id = await audioRecordingRepository.create({
			...legacyRecord("unused"),
			date: new Date(),
		});
		expect(await db.audioRecordings.count()).toBe(0);
		expect((await audioRecordingRepository.getById(id))?.userId).toBe("me");
	});

	it("shows recordings made by older versions before and after moving them", async () => {
		await db.audioRecordings.bulkPut([legacyRecord("a1"), legacyRecord("a2")]);
		await uploadQueue().add({ type: "insert", keys: ["a1"] });
		const idsShown = async () =>
			(await audioRecordingRepository.getByUserId("me")).map((r) => r.id);

		expect(await idsShown()).toEqual(["a1", "a2"]);

		await moveLegacyRecordings();

		expect(await idsShown()).toEqual(["a1", "a2"]);
		expect(await db.audioRecordings.count()).toBe(0);
		expect(await uploadQueue().count()).toBe(0);
	});

	it("does not overwrite a recording that was already moved", async () => {
		await audioRecordingDB.audioRecordings.put(legacyRecord("a1", "newer"));
		await db.audioRecordings.put(legacyRecord("a1", "from the cloud"));

		await moveLegacyRecordings();

		const recordings = await audioRecordingRepository.getByUserId("me");
		expect(recordings.map((r) => r.affirmationTitle)).toEqual(["newer"]);
	});

	it("keeps the recording where it is when it cannot be copied", async () => {
		await db.audioRecordings.put(legacyRecord("a1"));
		const add = vi
			.spyOn(audioRecordingDB.audioRecordings, "add")
			.mockRejectedValueOnce(new Error("quota"));

		await expect(moveLegacyRecordings()).rejects.toThrow("quota");
		add.mockRestore();

		expect(await db.audioRecordings.count()).toBe(1);
		expect(await audioRecordingRepository.getById("a1")).toBeDefined();
	});

	it("moves recordings that a later sync brings back", async () => {
		const stop = keepRecordingsLocal();
		await db.audioRecordings.put(legacyRecord("a1"));
		await vi.waitFor(async () => {
			expect(await audioRecordingDB.audioRecordings.count()).toBe(1);
			expect(await db.audioRecordings.count()).toBe(0);
		});
		stop();
	});

	it("deletes a recording that has not been moved yet", async () => {
		await db.audioRecordings.put(legacyRecord("a1"));
		await audioRecordingRepository.delete("a1");
		expect(await audioRecordingRepository.getById("a1")).toBeUndefined();
	});
});
