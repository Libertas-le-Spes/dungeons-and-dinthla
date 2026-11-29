import { describe, expect, it, vi } from "vitest";
import type { NoteRef } from "../../src/host/notes/note-ref";
import { NOTE_CHANGED_BEFORE_DELETE, NOTE_NOT_HERE, NOTE_NOT_LOADED, NoteTrash } from "../../src/note-editing/note-trash";
import { BOM, FakeNotes } from "./fake-notes";

const PATH = "Pale Moon/Places/Old Mill.md";
const TEXT = "The wheel turns.";

function trashOn(text: string | null, forGood = false) {
  const notes = new FakeNotes(PATH, text);
  const throwAway = vi.fn(async (_file: NoteRef) => {});
  return { trash: new NoteTrash(notes.store, { throwAway, throwsAwayForGood: () => forGood }), notes, throwAway };
}

describe("NoteTrash", () => {
  it("hands the note to the trash when it is the one loaded and unchanged", async () => {
    const { trash, notes, throwAway } = trashOn(`${BOM}${TEXT}`);
    await trash.trash({ path: PATH, file: trash.fileAt(PATH), loaded: TEXT });
    expect(throwAway).toHaveBeenCalledExactlyOnceWith(notes.store.note(PATH));
  });

  it("trashes nothing when the text changed since it was loaded", async () => {
    const { trash, notes, throwAway } = trashOn(TEXT);
    const file = trash.fileAt(PATH);
    notes.text = "The wheel is still.";
    await expect(trash.trash({ path: PATH, file, loaded: TEXT })).rejects.toThrow(NOTE_CHANGED_BEFORE_DELETE);
    expect(throwAway).not.toHaveBeenCalled();
  });

  it("trashes nothing when another note has the path, even with the same text", async () => {
    const { trash, notes, throwAway } = trashOn(TEXT);
    const file = trash.fileAt(PATH);
    notes.makeAgain(TEXT);
    await expect(trash.trash({ path: PATH, file, loaded: TEXT })).rejects.toThrow(NOTE_CHANGED_BEFORE_DELETE);
    expect(throwAway).not.toHaveBeenCalled();
  });

  it("trashes nothing when the note's text was never loaded", async () => {
    const { trash, throwAway } = trashOn(TEXT);
    await expect(trash.trash({ path: PATH, file: trash.fileAt(PATH), loaded: null })).rejects.toThrow(NOTE_NOT_LOADED);
    expect(throwAway).not.toHaveBeenCalled();
  });

  it("tells whether Obsidian deletes files for good", () => {
    expect(trashOn(TEXT, true).trash.forGood()).toBe(true);
    expect(trashOn(TEXT, false).trash.forGood()).toBe(false);
  });

  it("says the note is not at its place and trashes nothing", async () => {
    const { trash, notes, throwAway } = trashOn(TEXT);
    const file = trash.fileAt(PATH);
    notes.text = null;
    await expect(trash.trash({ path: PATH, file, loaded: TEXT })).rejects.toThrow(NOTE_NOT_HERE);
    expect(throwAway).not.toHaveBeenCalled();
  });
});
