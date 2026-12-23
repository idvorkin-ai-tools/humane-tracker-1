import { type Collection, liveQuery, type Table } from "dexie";
import { audioRecordingDB } from "../config/audioRecordingDB";
import { db } from "../config/db";
import {
	type AudioRecordingRecord,
	fromDateString,
	normalizeDate,
	type RecordingContext,
	type TranscriptionStatus,
	toDateString,
	toTimestamp,
} from "./types";

export interface AudioRecording {
	id: string;
	userId: string;
	audioBlob: Blob;
	mimeType: string;
	durationMs: number;
	affirmationTitle: string;
	recordingContext: RecordingContext;
	date: Date;
	createdAt: Date;
	transcriptionStatus: TranscriptionStatus;
	transcriptionText?: string;
	transcriptionError?: string;
}

function toAudioRecording(record: AudioRecordingRecord): AudioRecording {
	return {
		id: record.id,
		userId: record.userId,
		audioBlob: record.audioBlob,
		mimeType: record.mimeType,
		durationMs: record.durationMs,
		affirmationTitle: record.affirmationTitle,
		recordingContext: record.recordingContext,
		date: fromDateString(record.date),
		createdAt: normalizeDate(record.createdAt),
		transcriptionStatus: record.transcriptionStatus,
		transcriptionText: record.transcriptionText,
		transcriptionError: record.transcriptionError,
	};
}

/**
 * Read from the audio database, plus any recordings still waiting in the synced
 * database to be moved over. A recording found in both comes from the audio one.
 */
async function readRecords(
	query: (
		table: Table<AudioRecordingRecord, string>,
	) => Collection<AudioRecordingRecord, string>,
): Promise<AudioRecordingRecord[]> {
	const [current, legacy] = await Promise.all([
		query(audioRecordingDB.audioRecordings).toArray(),
		query(db.audioRecordings).toArray(),
	]);
	const currentIds = new Set(current.map((r) => r.id));
	return [...current, ...legacy.filter((r) => !currentIds.has(r.id))];
}

const VALID_RECORDING_CONTEXTS: readonly RecordingContext[] = [
	"opportunity",
	"didit",
	"grateful",
];

const VALID_TRANSCRIPTION_STATUSES: readonly TranscriptionStatus[] = [
	"pending",
	"processing",
	"completed",
	"failed",
];

/**
 * Validate audio recording input fields.
 * @throws Error if any field is invalid
 * Exported for testing purposes.
 */
export function validateAudioRecording(
	recording: Omit<AudioRecording, "id" | "createdAt">,
): void {
	if (
		!recording.userId ||
		typeof recording.userId !== "string" ||
		!recording.userId.trim()
	) {
		throw new Error("validateAudioRecording: userId cannot be empty");
	}
	if (
		!recording.affirmationTitle ||
		typeof recording.affirmationTitle !== "string" ||
		!recording.affirmationTitle.trim()
	) {
		throw new Error("validateAudioRecording: affirmationTitle cannot be empty");
	}
	if (!VALID_RECORDING_CONTEXTS.includes(recording.recordingContext)) {
		throw new Error(
			`validateAudioRecording: recordingContext must be one of ${VALID_RECORDING_CONTEXTS.join(", ")}, got "${recording.recordingContext}"`,
		);
	}
	if (!(recording.audioBlob instanceof Blob)) {
		throw new Error("validateAudioRecording: audioBlob must be a Blob");
	}
	if (recording.audioBlob.size === 0) {
		throw new Error("validateAudioRecording: audioBlob cannot be empty");
	}
	if (
		!recording.mimeType ||
		typeof recording.mimeType !== "string" ||
		!recording.mimeType.trim()
	) {
		throw new Error("validateAudioRecording: mimeType cannot be empty");
	}
	if (
		typeof recording.durationMs !== "number" ||
		recording.durationMs < 0 ||
		!Number.isFinite(recording.durationMs)
	) {
		throw new Error(
			`validateAudioRecording: durationMs must be a non-negative number, got ${recording.durationMs}`,
		);
	}
	if (!VALID_TRANSCRIPTION_STATUSES.includes(recording.transcriptionStatus)) {
		throw new Error(
			`validateAudioRecording: transcriptionStatus must be one of ${VALID_TRANSCRIPTION_STATUSES.join(", ")}, got "${recording.transcriptionStatus}"`,
		);
	}
}

export const audioRecordingRepository = {
	async create(
		recording: Omit<AudioRecording, "id" | "createdAt">,
	): Promise<string> {
		validateAudioRecording(recording);

		try {
			const now = new Date();
			const id = `aud${crypto.randomUUID().replace(/-/g, "")}`;
			const record: AudioRecordingRecord = {
				id,
				userId: recording.userId,
				audioBlob: recording.audioBlob,
				mimeType: recording.mimeType,
				durationMs: recording.durationMs,
				affirmationTitle: recording.affirmationTitle,
				recordingContext: recording.recordingContext,
				date: toDateString(recording.date),
				createdAt: toTimestamp(now),
				transcriptionStatus: recording.transcriptionStatus,
				transcriptionText: recording.transcriptionText,
				transcriptionError: recording.transcriptionError,
			};
			await audioRecordingDB.audioRecordings.add(record);
			return id;
		} catch (error) {
			console.error(
				"[AudioRecordingRepository] Failed to create audio recording:",
				error,
			);
			throw new Error(
				`Failed to create audio recording: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	},

	async getById(id: string): Promise<AudioRecording | undefined> {
		try {
			const record =
				(await audioRecordingDB.audioRecordings.get(id)) ??
				(await db.audioRecordings.get(id));
			return record ? toAudioRecording(record) : undefined;
		} catch (error) {
			console.error(
				"[AudioRecordingRepository] Failed to get audio recording by id:",
				error,
			);
			throw new Error(
				`Failed to load audio recording: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	},

	async getByUserId(userId: string): Promise<AudioRecording[]> {
		try {
			const records = await readRecords((table) =>
				table.where("userId").equals(userId),
			);
			return records.map(toAudioRecording);
		} catch (error) {
			console.error(
				"[AudioRecordingRepository] Failed to get audio recordings by user:",
				error,
			);
			throw new Error(
				`Failed to load audio recordings: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	},

	async getByUserIdAndDate(
		userId: string,
		date: Date,
	): Promise<AudioRecording[]> {
		try {
			const dateStr = toDateString(date);
			const records = await readRecords((table) =>
				table.where(["userId", "date"]).equals([userId, dateStr]),
			);
			return records.map(toAudioRecording);
		} catch (error) {
			console.error(
				"[AudioRecordingRepository] Failed to get audio recordings by user and date:",
				error,
			);
			throw new Error(
				`Failed to load audio recordings: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	},

	async updateTranscription(
		id: string,
		status: TranscriptionStatus,
		text?: string,
		error?: string,
	): Promise<void> {
		try {
			const updates: Partial<AudioRecordingRecord> = {
				transcriptionStatus: status,
			};
			if (text !== undefined) {
				updates.transcriptionText = text;
			}
			if (error !== undefined) {
				updates.transcriptionError = error;
			}
			const updated =
				(await audioRecordingDB.audioRecordings.update(id, updates)) ||
				(await db.audioRecordings.update(id, updates));
			if (updated === 0) {
				throw new Error(`Audio recording not found: ${id}`);
			}
		} catch (error) {
			console.error(
				"[AudioRecordingRepository] Failed to update transcription:",
				error,
			);
			throw new Error(
				`Failed to update transcription: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	},

	async delete(id: string): Promise<void> {
		try {
			await db.audioRecordings.delete(id);
			await audioRecordingDB.audioRecordings.delete(id);
		} catch (error) {
			console.error(
				"[AudioRecordingRepository] Failed to delete audio recording:",
				error,
			);
			throw new Error(
				`Failed to delete audio recording: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	},

	async getTotalSizeForUser(userId: string): Promise<number> {
		try {
			const records = await readRecords((table) =>
				table.where("userId").equals(userId),
			);
			return records.reduce(
				(total, record) => total + record.audioBlob.size,
				0,
			);
		} catch (error) {
			console.error(
				"[AudioRecordingRepository] Failed to get total size:",
				error,
			);
			throw new Error(
				`Failed to calculate storage size: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	},

	async getAll(): Promise<AudioRecording[]> {
		try {
			const records = await readRecords((table) => table.toCollection());
			return records.map(toAudioRecording);
		} catch (error) {
			console.error(
				"[AudioRecordingRepository] Failed to get all audio recordings:",
				error,
			);
			throw new Error(
				`Failed to load audio recordings: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	},

	async clear(): Promise<void> {
		try {
			const count =
				(await audioRecordingDB.audioRecordings.count()) +
				(await db.audioRecordings.count());
			console.warn(
				`[AudioRecordingRepository] DESTRUCTIVE: Clearing ${count} audio recordings.`,
			);
			await db.audioRecordings.clear();
			await audioRecordingDB.audioRecordings.clear();
		} catch (error) {
			console.error(
				"[AudioRecordingRepository] Failed to clear audio recordings:",
				error,
			);
			throw new Error(
				`Failed to clear audio recordings: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	},

	/** Give every recording of one user to another. Returns how many moved. */
	async reassignUser(fromUserId: string, toUserId: string): Promise<number> {
		let moved = 0;
		for (const table of [
			db.audioRecordings,
			audioRecordingDB.audioRecordings,
		]) {
			moved += await table
				.where("userId")
				.equals(fromUserId)
				.modify({ userId: toUserId });
		}
		return moved;
	},
};

/**
 * Move recordings out of the synced database into the audio database.
 *
 * Each recording is deleted from the synced database only after it has been
 * written to the audio one, so an interrupted move loses nothing and is picked
 * up again next time. Uploads still queued for these recordings are dropped in
 * the same transaction, so neither the audio nor the move reaches the cloud.
 */
export async function moveLegacyRecordings(): Promise<void> {
	const ids = await db.audioRecordings.toCollection().primaryKeys();
	// Dexie Cloud's queue of changes to upload for this table
	const uploadQueue = db.table("$audioRecordings_mutations");
	await uploadQueue.clear();

	// One at a time: a recording can be several MB
	for (const id of ids) {
		const record = await db.audioRecordings.get(id);
		if (!record) continue;
		await audioRecordingDB.transaction(
			"rw",
			audioRecordingDB.audioRecordings,
			async () => {
				if (!(await audioRecordingDB.audioRecordings.get(id))) {
					await audioRecordingDB.audioRecordings.add(record);
				}
			},
		);
		await db.transaction("rw", db.audioRecordings, uploadQueue, async () => {
			await db.audioRecordings.delete(id);
			await uploadQueue.clear();
		});
	}
}

/**
 * Keep the synced database free of recordings: move what is there now, and
 * whatever the cloud sends back later from uploads made by older versions.
 */
export function keepRecordingsLocal(): () => void {
	let moving: Promise<void> = Promise.resolve();
	const subscription = liveQuery(() => db.audioRecordings.count()).subscribe({
		next: () => {
			moving = moving.then(moveLegacyRecordings).catch((error) => {
				// Recordings that could not be moved stay readable where they are
				console.error(
					"[AudioRecordingRepository] Failed to move recordings:",
					error,
				);
			});
		},
		error: (error) => {
			console.error(
				"[AudioRecordingRepository] Failed to look for recordings to move:",
				error,
			);
		},
	});
	return () => subscription.unsubscribe();
}
