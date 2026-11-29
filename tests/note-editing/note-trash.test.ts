import { describe, expect, it, vi } from "vitest";
import type { NoteRef } from "../../src/host/notes/note-ref";
import { NOTE_GONE } from "../../src/note-editing/note-saver";
import { NOTE_CHANGED_BEFORE_DELETE, NoteTrash } from "../../src/note-editing/note-trash";
import { BOM, FakeNotes } from "./fake-notes";

const PATH = "Pale Moon/Places/Old Mill.md";
const TEXT = "The wheel turns.";

function trashOn(text: string | null) {
  const notes = new FakeNotes(PATH, text);
  const throwAway = vi.fn(async (_file: NoteRef) => {});
  return { trash: new NoteTrash(notes.store, { throwAway }), notes, throwAway };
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

  it("says the note is gone and trashes nothing", async () => {
    const { trash, notes, throwAway } = trashOn(TEXT);
    const file = trash.fileAt(PATH);
    notes.text = null;
    await expect(trash.trash({ path: PATH, file, loaded: TEXT })).rejects.toThrow(NOTE_GONE);
    expect(throwAway).not.toHaveBeenCalled();
  });
});
