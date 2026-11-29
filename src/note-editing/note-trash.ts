import { boxTextOf } from "../campaign/writing/disk-text";
import { NOTE_GONE } from "./note-saver";
import type { NoteKeeping } from "../host/notes/note-keeping";
import type { NoteRef } from "../host/notes/note-ref";
import type { NoteStore } from "../host/notes/note-store";

export type TrashFiles = Pick<NoteStore, "note" | "read">;

export type TrashActions = Pick<NoteKeeping, "throwAway">;

export const NOTE_CHANGED_BEFORE_DELETE = "The note was changed somewhere else since it was loaded here, so it wasn't deleted.";

export interface TrashJob {
  path: string;
  file: NoteRef | null;
  loaded: string;
}

export class NoteTrash {
  constructor(
    private readonly files: TrashFiles,
    private readonly actions: TrashActions,
  ) {}

  fileAt(path: string): NoteRef | null {
    return this.files.note(path);
  }

  async trash(job: TrashJob): Promise<void> {
    const file = this.files.note(job.path);
    if (file === null) throw new Error(NOTE_GONE);
    if (file !== job.file) throw new Error(NOTE_CHANGED_BEFORE_DELETE);
    const disk = await this.files.read(file);
    if (boxTextOf(disk) !== job.loaded) throw new Error(NOTE_CHANGED_BEFORE_DELETE);
    await this.actions.throwAway(file);
  }
}
