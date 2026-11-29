import { messageOf } from "../views/dialogs/message-of";
import { SecondPress } from "../views/dialogs/second-press";
import type { NoteDrafts } from "../note-editing/note-drafts";
import type { NoteTrash } from "../note-editing/note-trash";
import { PendingWork } from "../views/pending/pending-work";
import { HandleRequest, PressBinding } from "../views/elements/bindings/bindings";
import { KeptHandle } from "../views/elements/bindings/kept-handle";
import { RunAction } from "../views/elements/bindings/run-action";
import { Button, Div, Paragraph } from "../views/elements/kinds/containers";
import type { ViewElement } from "../views/elements/view-element";
import type { NoteRef } from "../host/notes/note-ref";

const DELETE = "Delete note";
const DELETE_ARMED = "Press again to delete";
const DELETED = "Note deleted.";

export interface DeletionNeeds {
  trash: NoteTrash;
  drafts: NoteDrafts;
}

export interface DeletionAbout {
  path: string;
  loaded(): string | null;
}

export class NoteDeletion {
  private readonly button = new KeptHandle();
  private readonly message = new KeptHandle();
  private readonly press: SecondPress;
  private readonly work = new PendingWork();
  private stop: (() => void) | null = null;
  private file: NoteRef | null = null;
  private running = false;
  private gone = false;

  constructor(
    private readonly about: DeletionAbout,
    private readonly needs: DeletionNeeds,
  ) {
    this.press = new SecondPress(this.showArmed.bind(this), () => this.work.add(this.remove()));
  }

  trees(): ViewElement[] {
    const press = new RunAction(() => this.press.press());
    return [
      new Div({ cls: ["dd-save-row", "dd-delete-row"] }, [
        new Button({ cls: ["mod-warning", "dd-delete-note"], text: DELETE, bindings: [new PressBinding(press), new HandleRequest(this.button)] }),
      ]),
      new Paragraph({ cls: ["dd-save-message", "dd-delete-message"], live: "polite", bindings: [new HandleRequest(this.message)] }),
    ];
  }

  start(): void {
    this.file = this.needs.trash.fileAt(this.about.path);
    this.stop = this.needs.drafts.subscribe((path) => this.savingMaybeChanged(path));
    this.refresh();
  }

  close(): void {
    this.press.stop();
    if (this.stop !== null) this.stop();
    this.stop = null;
  }

  settled(): Promise<void> {
    return this.work.settled();
  }

  private savingMaybeChanged(path: string): void {
    if (path === this.about.path) this.refresh();
  }

  private refresh(): void {
    const saving = this.needs.drafts.isSaving(this.about.path);
    const disabled = saving || this.running || this.gone || this.file === null;
    if (disabled) this.press.stop();
    this.button.setDisabled(disabled);
  }

  private showArmed(armed: boolean): void {
    if (armed) this.button.setText(DELETE_ARMED);
    else this.button.setText(DELETE);
  }

  private async remove(): Promise<void> {
    const loaded = this.about.loaded();
    if (loaded === null || this.running || this.gone) return;
    this.message.setText("");
    this.running = true;
    this.refresh();
    try {
      await this.needs.trash.trash({ path: this.about.path, file: this.file, loaded });
      this.gone = true;
      this.message.setText(DELETED);
    } catch (error) {
      this.message.setText(`Couldn't delete: ${messageOf(error)}`);
    }
    this.running = false;
    this.refresh();
  }
}
