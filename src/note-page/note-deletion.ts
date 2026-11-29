import { messageOf } from "../views/dialogs/message-of";
import { SecondPress } from "../views/dialogs/second-press";
import type { NoteTexts } from "../campaign/reading/note-texts";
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
const DELETE_ARMED_FOR_GOOD = "Press again to delete for good";
const DELETED = "Note deleted.";
const DELETED_FOR_GOOD = "Note deleted for good.";

export interface DeletionNeeds {
  trash: NoteTrash;
  drafts: NoteDrafts;
  texts: NoteTexts;
}

export interface DeletionAbout {
  path: string;
  loaded(): string | null;
  hold(held: boolean): void;
}

export class NoteDeletion {
  private readonly button = new KeptHandle();
  private readonly message = new KeptHandle();
  private readonly press: SecondPress;
  private readonly work = new PendingWork();
  private readonly stops: (() => void)[] = [];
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
    this.stops.push(
      this.needs.drafts.subscribe((path) => this.savingMaybeChanged(path)),
      this.needs.texts.onGone((path) => this.goneMaybe(path)),
    );
    this.refresh();
  }

  close(): void {
    this.press.stop();
    for (const stop of this.stops) stop();
    this.stops.length = 0;
  }

  settled(): Promise<void> {
    return this.work.settled();
  }

  refresh(): void {
    const saving = this.needs.drafts.isSaving(this.about.path);
    const notLoaded = this.about.loaded() === null;
    const disabled = saving || this.running || this.gone || this.file === null || notLoaded;
    if (disabled) this.press.stop();
    this.button.setDisabled(disabled);
  }

  private savingMaybeChanged(path: string): void {
    if (path === this.about.path) this.refresh();
  }

  private goneMaybe(path: string): void {
    if (path !== this.about.path) return;
    this.gone = true;
    this.refresh();
  }

  private showArmed(armed: boolean): void {
    if (!armed) this.button.setText(DELETE);
    else if (this.needs.trash.forGood()) this.button.setText(DELETE_ARMED_FOR_GOOD);
    else this.button.setText(DELETE_ARMED);
  }

  private async remove(): Promise<void> {
    const forGood = this.needs.trash.forGood();
    this.message.setText("");
    this.running = true;
    this.about.hold(true);
    this.refresh();
    try {
      await this.needs.trash.trash({ path: this.about.path, file: this.file, loaded: this.about.loaded() });
      this.gone = true;
      this.message.setText(this.doneText(forGood));
    } catch (error) {
      this.message.setText(`Couldn't delete: ${messageOf(error)}`);
    }
    this.running = false;
    this.about.hold(false);
    this.refresh();
  }

  private doneText(forGood: boolean): string {
    if (forGood) return DELETED_FOR_GOOD;
    return DELETED;
  }
}
