import Dexie, { type Table } from "dexie";
import type { AudioRecordingRecord } from "../repositories/types";

// Voice recordings live in their own database, like syncLogDB: no Dexie Cloud
// addon means nothing here can be uploaded, and signing out (which clears every
// table of the synced database) does not delete the only copy.
export class AudioRecordingDB extends Dexie {
	audioRecordings!: Table<AudioRecordingRecord, string>;

	constructor() {
		super("HumaneTrackerAudio");

		this.version(1).stores({
			audioRecordings:
				"id, userId, [userId+date], affirmationTitle, createdAt, transcriptionStatus",
		});
	}
}

export const audioRecordingDB = new AudioRecordingDB();
