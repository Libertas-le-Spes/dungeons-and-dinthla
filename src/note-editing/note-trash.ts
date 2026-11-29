import { boxTextOf } from "../campaign/writing/disk-text";
import type { NoteKeeping } from "../host/notes/note-keeping";
import type { NoteRef } from "../host/notes/note-ref";
import type { NoteStore } from "../host/notes/note-store";

export type TrashFiles = Pick<NoteStore, "note" | "read">;

export type TrashActions = Pick<NoteKeeping, "throwAway" | "throwsAwayForGood">;

export const NOTE_NOT_HERE = "The note isn't at this place any more, so nothing was deleted.";
export const NOTE_NOT_LOADED = "The note hasn't loaded yet, so nothing was deleted.";
export const NOTE_CHANGED_BEFORE_DELETE = "The note was changed somewhere else since it was loaded here, so it wasn't deleted.";

export interface TrashJob {
  path: string;
  file: NoteRef | null;
  loaded: string | null;
}

export class NoteTrash {
  constructor(
    private readonly files: TrashFiles,
    private readonly actions: TrashActions,
  ) {}

  fileAt(path: string): NoteRef | null {
    return this.files.note(path);
  }

  forGood(): boolean {
    return this.actions.throwsAwayForGood();
  }

  async trash(job: TrashJob): Promise<void> {
    if (job.loaded === null) throw new Error(NOTE_NOT_LOADED);
    const file = this.files.note(job.path);
    if (file === null) throw new Error(NOTE_NOT_HERE);
    if (file !== job.file) throw new Error(NOTE_CHANGED_BEFORE_DELETE);
    const disk = await this.files.read(file);
    if (boxTextOf(disk) !== job.loaded) throw new Error(NOTE_CHANGED_BEFORE_DELETE);
    await this.actions.throwAway(file);
  }
}
