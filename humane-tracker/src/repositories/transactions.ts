import { db } from "../config/db";
import type { Habit, HabitEntry } from "../types/habit";
import type { AffirmationLog } from "./affirmationLogRepository";
import { affirmationLogRepository } from "./affirmationLogRepository";
import { audioRecordingRepository } from "./audioRecordingRepository";
import { entryRepository } from "./entryRepository";
import { habitRepository } from "./habitRepository";

/**
 * Run an import operation atomically across habits, entries, and affirmation logs tables.
 * If any operation fails, all changes are rolled back.
 *
 * This function exists to keep db.transaction() usage confined to the repository layer.
 */
export async function runImportTransaction(
	habits: Habit[],
	entries: HabitEntry[],
	mode: "merge" | "replace",
	affirmationLogs?: AffirmationLog[],
): Promise<void> {
	await db.transaction(
		"rw",
		db.habits,
		db.entries,
		db.affirmationLogs,
		async () => {
			if (mode === "replace") {
				await habitRepository.clear();
				await entryRepository.clear();
				await affirmationLogRepository.clear();
			}

			await habitRepository.bulkPut(habits);
			await entryRepository.bulkPut(entries);
			if (affirmationLogs && affirmationLogs.length > 0) {
				await affirmationLogRepository.bulkPut(affirmationLogs);
			}
		},
	);
}

export const GUEST_USER_ID = "anonymous";

/**
 * Give everything recorded as a guest to the signed-in user.
 *
 * Rows carry the user id they were created under and every query filters on it,
 * so without this the guest's data stays in the database but is never shown.
 * Does nothing when there are no guest rows, so it is safe to run on every start.
 */
export async function adoptGuestData(userId: string): Promise<void> {
	await db.transaction(
		"rw",
		db.habits,
		db.entries,
		db.affirmationLogs,
		async () => {
			for (const table of [db.habits, db.entries, db.affirmationLogs]) {
				const ids = await table
					.where("userId")
					.equals(GUEST_USER_ID)
					.primaryKeys();
				// Update by key: cloud sync then sends exactly these rows
				await table.bulkUpdate(
					ids.map((key) => ({ key, changes: { userId } })),
				);
			}
		},
	);
	// Recordings are in another database, so they cannot join the transaction
	await audioRecordingRepository.reassignUser(GUEST_USER_ID, userId);
}
