import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../config/db";
import { habitRepository } from "../repositories";
import { HabitSettings } from "./HabitSettings";

const base = { category: "Mobility", targetPerWeek: 3, userId: "me" };

async function createTagWithChild() {
	const childId = await habitRepository.create({ ...base, name: "Swings" });
	const tagId = await habitRepository.create({
		...base,
		name: "Kettlebell",
		habitType: "tag",
		childIds: [childId],
	});
	await habitRepository.update(childId, { parentIds: [tagId] });
	return { childId, tagId };
}

async function openSettings() {
	const onClose = vi.fn();
	render(<HabitSettings userId="me" onClose={onClose} onUpdate={vi.fn()} />);
	// Categories collapse in an effect after the first render; expand after that
	const arrow = await waitFor(() => {
		const collapsed = document.querySelector(".category-arrow.collapsed");
		expect(collapsed).not.toBeNull();
		return collapsed as Element;
	});
	fireEvent.click(arrow);
	return onClose;
}

describe("HabitSettings with tags", () => {
	beforeEach(async () => {
		await db.habits.clear();
	});

	it("lists a habit whose tag no longer exists", async () => {
		const { tagId } = await createTagWithChild();
		await habitRepository.delete(tagId);

		await openSettings();

		expect(screen.getByDisplayValue("Swings")).toBeInTheDocument();
	});

	it("keeps a habit under its tag while the tag exists", async () => {
		await createTagWithChild();

		await openSettings();

		expect(screen.getByDisplayValue("Kettlebell")).toBeInTheDocument();
		expect(screen.queryByDisplayValue("Swings")).toBeNull();
	});

	it("releases the habits of a tag that is deleted", async () => {
		const { childId, tagId } = await createTagWithChild();

		const onClose = await openSettings();
		fireEvent.click(screen.getByTitle("Mark for deletion"));
		fireEvent.click(screen.getByText(/^Save/));
		await waitFor(() => expect(onClose).toHaveBeenCalled());

		expect(await habitRepository.getById(tagId)).toBeUndefined();
		expect((await habitRepository.getById(childId))?.parentIds).toEqual([]);
	});
});
