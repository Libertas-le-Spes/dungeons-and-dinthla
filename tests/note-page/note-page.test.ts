import { afterEach, describe, expect, it, vi } from "vitest";
import { NoteDrafts } from "../../src/note-editing/note-drafts";
import { LEFT_CAMPAIGN } from "../../src/note-page/left-campaign";
import { CHANGED_ELSEWHERE, NOTE_GONE_HERE } from "../../src/note-editing/note-editing";
import { NotePage } from "../../src/note-page/note-page";
import { NoteSaver } from "../../src/note-editing/note-saver";
import { NOTE_CHANGED_BEFORE_DELETE, NoteTrash } from "../../src/note-editing/note-trash";
import { Drafts } from "../../src/session-notes/drafts/drafts";
import { isShown, obsidianDocument } from "../stubs/obsidian-dom";
import { BOM, FakeNotes } from "../note-editing/fake-notes";
import { AT_ONCE_PAUSES } from "../host/made-up-pauses";
import { PageFrame } from "../../src/obsidian/views/frames/page-frame";
import { PLAIN_KIT } from "../../src/obsidian/views/mount/mount-kit";
import { fakeMentionNotes, NO_MENTIONS } from "./fake-mention-notes";

const OLD_MILL = "Pale Moon/Places/Old Mill.md";
const LOADED = "The wheel turns at night.";
const TYPED = "The wheel turns at night. [[Lady Vess]] owns it.";
const WINDOWS_NOTE = "The wheel turns.\r\nRain.\r\n";
const WINDOWS_NOTE_IN_BOX = "The wheel turns.\nRain.\n";

interface Setup {
  text?: string | null;
  drafts?: Drafts;
  notes?: FakeNotes;
  inCampaign?: boolean;
  readHeld?: boolean;
  forGood?: boolean;
}

async function openNote({ text = LOADED, drafts = new Drafts({}, () => {}), notes = new FakeNotes(OLD_MILL, text), inCampaign = true, readHeld = false, forGood = false }: Setup = {}) {
  const document = obsidianDocument();
  const root = document.createElement("div");
  document.body.append(root);
  const actions = { openRow: vi.fn(), openLink: vi.fn() };
  const noteDrafts = new NoteDrafts(drafts);
  const isCampaignNote = vi.fn(() => inCampaign);
  const openInEditor = vi.fn();
  const throwAway = vi.fn(async () => {});
  const trash = new NoteTrash(notes.store, { throwAway, throwsAwayForGood: () => forGood });
  const needs = { texts: notes.texts, drafts: noteDrafts, saver: new NoteSaver(notes.store), trash, actions, mentionNotes: fakeMentionNotes(NO_MENTIONS).notes, pauses: AT_ONCE_PAUSES, isCampaignNote, openInEditor };
  const page = new NotePage(OLD_MILL, needs);
  new PageFrame(root, page, PLAIN_KIT).load();
  if (!readHeld) await page.editingSettled();
  const box = root.querySelector("textarea")!;
  const window = document.defaultView!;
  const type = (typed: string) => {
    box.value = typed;
    box.dispatchEvent(new window.Event("input"));
  };
  const press = (key: string, modifiers: KeyboardEventInit = {}) => {
    const event = new window.KeyboardEvent("keydown", { key, cancelable: true, bubbles: true, ...modifiers });
    box.dispatchEvent(event);
    return event;
  };
  const saveButton = root.querySelector<HTMLButtonElement>(".dd-save")!;
  const reloadButton = root.querySelector<HTMLButtonElement>(".dd-reload")!;
  const deleteButton = root.querySelector<HTMLButtonElement>(".dd-delete-note")!;
  const deleteMessage = () => root.querySelector(".dd-delete-message")!.textContent;
  const message = () => root.querySelector(".dd-save-message")!.textContent;
  const settle = page.editingSettled.bind(page);
  return { root, page, box, notes, noteDrafts, drafts, actions, type, press, saveButton, reloadButton, deleteButton, deleteMessage, throwAway, message, settle, isCampaignNote, openInEditor };
}

describe("NotePage", () => {
  it("shows the note's name as its heading and the note's whole text in the box, with nothing to save yet", async () => {
    const { root, box, saveButton } = await openNote({ text: `---\nplace: mill\n---\n${LOADED}` });
    expect(root.querySelector("h2")!.textContent).toBe("Old Mill");
    expect(box.value).toBe(`---\nplace: mill\n---\n${LOADED}`);
    expect(box.readOnly).toBe(false);
    expect(saveButton.disabled).toBe(true);
  });

  it("heads a session's kind note with its type and the session's name", async () => {
    const path = "Pale Moon/Questions/Session 1.md";
    const document = obsidianDocument();
    const root = document.createElement("div");
    document.body.append(root);
    const notes = new FakeNotes(path, LOADED);
    const needs = { texts: notes.texts, drafts: new NoteDrafts(new Drafts({}, () => {})), saver: new NoteSaver(notes.store), trash: new NoteTrash(notes.store, { throwAway: vi.fn(async () => {}), throwsAwayForGood: () => false }), actions: { openRow: vi.fn(), openLink: vi.fn() }, mentionNotes: fakeMentionNotes(NO_MENTIONS).notes, pauses: AT_ONCE_PAUSES, isCampaignNote: () => true, openInEditor: vi.fn() };
    const page = new NotePage(path, needs);
    new PageFrame(root, page, PLAIN_KIT).load();
    await page.editingSettled();
    expect(root.querySelector("h2")?.textContent).toBe("Questions - Session 1");
  });

  it("can be saved once the text is changed, and not when it is typed back as it was", async () => {
    const { type, saveButton } = await openNote();
    type(TYPED);
    expect(saveButton.disabled).toBe(false);
    type(LOADED);
    expect(saveButton.disabled).toBe(true);
  });

  it("writes the box's text over the note in one change when Save is pressed, then has nothing left to save", async () => {
    const { type, saveButton, notes, noteDrafts, settle, box } = await openNote();
    type(TYPED);
    saveButton.click();
    await settle();
    expect(notes.process).toHaveBeenCalledOnce();
    expect(notes.writes).toEqual([TYPED]);
    expect(box.value).toBe(TYPED);
    expect(saveButton.disabled).toBe(true);
    expect(noteDrafts.draftOf(OLD_MILL)).toBeNull();
  });

  it("deletes the note with a second press, after the first only asks", async () => {
    const { deleteButton, throwAway, notes, settle, deleteMessage } = await openNote();
    deleteButton.click();
    expect(deleteButton.textContent).toBe("Press again to delete");
    expect(throwAway).not.toHaveBeenCalled();
    deleteButton.click();
    await settle();
    expect(throwAway).toHaveBeenCalledExactlyOnceWith(notes.store.note(OLD_MILL));
    expect(deleteMessage()).toBe("Note deleted.");
    expect(deleteButton.disabled).toBe(true);
  });

  it("deletes nothing and says so when the note was changed elsewhere since it was loaded", async () => {
    const { deleteButton, throwAway, notes, settle, deleteMessage } = await openNote();
    notes.text = "The wheel is still.";
    deleteButton.click();
    deleteButton.click();
    await settle();
    expect(throwAway).not.toHaveBeenCalled();
    expect(deleteMessage()).toBe(`Couldn't delete: ${NOTE_CHANGED_BEFORE_DELETE}`);
    expect(deleteButton.disabled).toBe(false);
  });

  it("deletes nothing when another note has taken the path", async () => {
    const { deleteButton, throwAway, notes, settle, deleteMessage } = await openNote();
    notes.makeAgain(LOADED);
    deleteButton.click();
    deleteButton.click();
    await settle();
    expect(throwAway).not.toHaveBeenCalled();
    expect(deleteMessage()).toBe(`Couldn't delete: ${NOTE_CHANGED_BEFORE_DELETE}`);
  });

  it("keeps what was typed in the box when the note is deleted", async () => {
    const { deleteButton, type, box, notes, throwAway, settle, message } = await openNote();
    throwAway.mockImplementation(async () => notes.deleteNote());
    type(TYPED);
    deleteButton.click();
    deleteButton.click();
    await settle();
    expect(throwAway).toHaveBeenCalledOnce();
    expect(box.value).toBe(TYPED);
    expect(message()).toBe(NOTE_GONE_HERE);
  });

  it("can't delete while a save runs", async () => {
    const { deleteButton, type, saveButton, settle } = await openNote();
    type(TYPED);
    saveButton.click();
    expect(deleteButton.disabled).toBe(true);
    await settle();
    expect(deleteButton.disabled).toBe(false);
  });

  it("has nothing to delete while the note is gone from the start", async () => {
    const { deleteButton } = await openNote({ text: null });
    expect(deleteButton.disabled).toBe(true);
  });

  it("says it can't be taken back when Obsidian deletes files permanently", async () => {
    const { deleteButton, throwAway, settle, deleteMessage } = await openNote({ forGood: true });
    deleteButton.click();
    expect(deleteButton.textContent).toBe("Press again to delete for good");
    deleteButton.click();
    await settle();
    expect(throwAway).toHaveBeenCalledOnce();
    expect(deleteMessage()).toBe("Note deleted for good.");
  });

  it("can't be pressed until the note's text has loaded", async () => {
    const { deleteButton, page, notes, root } = await openNote({ readHeld: true });
    expect(deleteButton.disabled).toBe(true);
    deleteButton.click();
    expect(deleteButton.textContent).toBe("Delete note");
    expect(root.querySelector("textarea")!.value).toBe("");
    expect(notes.process).not.toHaveBeenCalled();
    await page.editingSettled();
  });

  it("stops the box saving while a delete runs, and lets it save again afterwards", async () => {
    const { deleteButton, saveButton, type, press, notes, throwAway, settle, box } = await openNote();
    let release = () => {};
    throwAway.mockImplementation(() => new Promise<void>((resolve) => (release = resolve)));
    type(TYPED);
    deleteButton.click();
    deleteButton.click();
    expect(box.readOnly).toBe(true);
    expect(saveButton.disabled).toBe(true);
    expect(deleteButton.disabled).toBe(true);
    await vi.waitFor(() => expect(throwAway).toHaveBeenCalledOnce());
    press("Enter", { ctrlKey: true });
    expect(notes.process).not.toHaveBeenCalled();
    deleteButton.click();
    expect(throwAway).toHaveBeenCalledOnce();
    release();
    await settle();
    expect(box.readOnly).toBe(false);
  });

  it("can't be pressed when a kept draft is shown for a note that isn't there", async () => {
    const drafts = new Drafts({}, () => {});
    new NoteDrafts(drafts).keep(OLD_MILL, { base: LOADED, text: TYPED });
    const { deleteButton, box } = await openNote({ drafts, text: null });
    expect(box.value).toBe(TYPED);
    expect(deleteButton.disabled).toBe(true);
  });

  it("can't be pressed once the note has been deleted elsewhere", async () => {
    const { deleteButton, notes } = await openNote();
    notes.deleteNote();
    expect(deleteButton.disabled).toBe(true);
  });

  describe("with the delete confirmation timing", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("only asks again when the second press comes after four seconds", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const { deleteButton, throwAway } = await openNote();
      deleteButton.click();
      vi.advanceTimersByTime(4001);
      expect(deleteButton.textContent).toBe("Delete note");
      deleteButton.click();
      expect(throwAway).not.toHaveBeenCalled();
      expect(deleteButton.textContent).toBe("Press again to delete");
    });

    it("forgets the first press and its timer when the page is closed", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const { deleteButton, page } = await openNote();
      deleteButton.click();
      expect(vi.getTimerCount()).toBe(1);
      page.closed();
      expect(deleteButton.textContent).toBe("Delete note");
      expect(vi.getTimerCount()).toBe(0);
    });

    it("forgets the first press when a save starts and finishes", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const { deleteButton, type, saveButton, settle, throwAway } = await openNote();
      deleteButton.click();
      type(TYPED);
      saveButton.click();
      await settle();
      expect(deleteButton.textContent).toBe("Delete note");
      deleteButton.click();
      expect(throwAway).not.toHaveBeenCalled();
    });
  });

  it("saves with Ctrl + Enter and Cmd + Enter, and not with Enter alone", async () => {
    const { type, press, notes, settle } = await openNote();
    type(TYPED);
    const plain = press("Enter");
    expect(plain.defaultPrevented).toBe(false);
    expect(notes.process).not.toHaveBeenCalled();
    expect(press("Enter", { ctrlKey: true }).defaultPrevented).toBe(true);
    await settle();
    type(LOADED);
    press("Enter", { metaKey: true });
    await settle();
    expect(notes.writes).toEqual([TYPED, LOADED]);
  });

  it("makes the box read-only while it saves", async () => {
    const { type, saveButton, box, settle } = await openNote();
    type(TYPED);
    saveButton.click();
    expect(box.readOnly).toBe(true);
    expect(saveButton.disabled).toBe(true);
    await settle();
    expect(box.readOnly).toBe(false);
  });

  it("writes nothing over a change made to the note since it was loaded, keeps what was typed, and offers to load the note again", async () => {
    const { type, saveButton, notes, noteDrafts, settle, box, message, reloadButton } = await openNote();
    type(TYPED);
    notes.text = "The wheel is still.";
    saveButton.click();
    await settle();
    expect(notes.process).toHaveBeenCalledOnce();
    expect(notes.writes).toEqual([]);
    expect(notes.text).toBe("The wheel is still.");
    expect(box.value).toBe(TYPED);
    expect(noteDrafts.draftOf(OLD_MILL)).toEqual({ base: LOADED, text: TYPED });
    expect(message()).toBe(CHANGED_ELSEWHERE);
    expect(isShown(reloadButton)).toBe(true);
  });

  it("follows a change made elsewhere when nothing is typed", async () => {
    const { notes, box, message, reloadButton, type, saveButton, settle } = await openNote();
    notes.changeElsewhere("The wheel is still.");
    expect(box.value).toBe("The wheel is still.");
    expect(message()).toBe("");
    expect(isShown(reloadButton)).toBe(false);
    type("The wheel is still. Mira saw it.");
    saveButton.click();
    await settle();
    expect(notes.writes).toEqual(["The wheel is still. Mira saw it."]);
  });

  it("keeps what is typed when the note is changed elsewhere meanwhile, and says so", async () => {
    const { notes, box, message, reloadButton, type } = await openNote();
    type(TYPED);
    notes.changeElsewhere("The wheel is still.");
    expect(box.value).toBe(TYPED);
    expect(message()).toBe(CHANGED_ELSEWHERE);
    expect(isShown(reloadButton)).toBe(true);
  });

  it("ignores changes to other notes", async () => {
    const { notes, box, message, type } = await openNote();
    type(TYPED);
    notes.changeElsewhere("Elsewhere.", "Pale Moon/Places/Gilded Stag.md");
    expect(box.value).toBe(TYPED);
    expect(message()).toBe("");
  });

  it("takes the note coming to read as the box does, such as from its own save or another box, as saved", async () => {
    const { notes, box, message, type, saveButton, noteDrafts, reloadButton } = await openNote();
    type(TYPED);
    notes.changeElsewhere(TYPED);
    expect(box.value).toBe(TYPED);
    expect(message()).toBe("");
    expect(isShown(reloadButton)).toBe(false);
    expect(saveButton.disabled).toBe(true);
    expect(noteDrafts.draftOf(OLD_MILL)).toBeNull();
  });

  it("loads the note again, dropping what was typed, only on a second press", async () => {
    const { page, notes, box, reloadButton, type, noteDrafts, message } = await openNote();
    type(TYPED);
    notes.changeElsewhere("The wheel is still.");
    reloadButton.click();
    expect(reloadButton.textContent).toBe("Press again to drop what you typed");
    expect(box.value).toBe(TYPED);
    reloadButton.click();
    await page.editingSettled();
    expect(box.value).toBe("The wheel is still.");
    expect(noteDrafts.draftOf(OLD_MILL)).toBeNull();
    expect(message()).toBe("");
    expect(isShown(reloadButton)).toBe(false);
  });

  it("keeps what was typed for the next time the note is shown", async () => {
    const drafts = new Drafts({}, () => {});
    const first = await openNote({ drafts });
    first.type(TYPED);
    first.page.closed();
    const again = await openNote({ drafts });
    expect(again.box.value).toBe(TYPED);
    expect(again.saveButton.disabled).toBe(false);
    expect(again.message()).toBe("");
  });

  it("says when the note changed since the kept text was typed, and won't write over it", async () => {
    const drafts = new Drafts({}, () => {});
    new NoteDrafts(drafts).keep(OLD_MILL, { base: LOADED, text: TYPED });
    const { box, message, saveButton, notes, settle } = await openNote({ drafts, text: "The wheel is still." });
    expect(box.value).toBe(TYPED);
    expect(message()).toBe(CHANGED_ELSEWHERE);
    saveButton.click();
    await settle();
    expect(notes.writes).toEqual([]);
  });

  it("keeps the box and what was typed when the note is deleted, and saves nothing", async () => {
    const { notes, box, message, type, saveButton, settle, noteDrafts } = await openNote();
    type(TYPED);
    notes.deleteNote();
    expect(message()).toBe(NOTE_GONE_HERE);
    expect(box.value).toBe(TYPED);
    saveButton.click();
    await settle();
    expect(notes.process).not.toHaveBeenCalled();
    expect(message()).toBe("Couldn't save: The note is gone. What you typed is still in the box.");
    expect(noteDrafts.draftOf(OLD_MILL)).toEqual({ base: LOADED, text: TYPED });
  });

  it("says a note that isn't there is gone, and gives no box to type in", async () => {
    const { box, message, saveButton } = await openNote({ text: null });
    expect(message()).toBe(NOTE_GONE_HERE);
    expect(box.readOnly).toBe(true);
    expect(saveButton.disabled).toBe(true);
  });

  it("lists the links in the box below it, each once, and opens one when it is pressed", async () => {
    const { root, type, actions } = await openNote();
    const section = root.querySelector<HTMLElement>(".dd-note-links")!;
    expect(isShown(section)).toBe(false);
    type("[[Lady Vess]] owns the [[Old Mill#Wheel|wheel]]. [[Lady Vess]] again.");
    const links = Array.from(section.querySelectorAll<HTMLElement>("a"));
    expect(isShown(section)).toBe(true);
    expect(links.map((link) => link.textContent)).toEqual(["Lady Vess", "wheel"]);
    links[1]!.click();
    expect(actions.openLink).toHaveBeenCalledExactlyOnceWith("Old Mill#Wheel", OLD_MILL, false);
  });

  it("shows what is typed in another box for the same note, so typing in either keeps the other's text", async () => {
    const drafts = new Drafts({}, () => {});
    const notes = new FakeNotes(OLD_MILL, LOADED);
    const first = await openNote({ drafts, notes });
    const second = await openNote({ drafts, notes });
    first.type(TYPED);
    expect(second.box.value).toBe(TYPED);
    expect(second.saveButton.disabled).toBe(false);
    second.type(`${TYPED} Rain.`);
    expect(first.box.value).toBe(`${TYPED} Rain.`);
    expect(first.noteDrafts.draftOf(OLD_MILL)).toEqual({ base: LOADED, text: `${TYPED} Rain.` });
  });

  it("doesn't set the text of a box that already shows the draft, so the caret stays put", async () => {
    const drafts = new Drafts({}, () => {});
    const notes = new FakeNotes(OLD_MILL, LOADED);
    const first = await openNote({ drafts, notes });
    const second = await openNote({ drafts, notes });
    const setFirst = vi.spyOn(first.box, "value", "set");
    const setSecond = vi.spyOn(second.box, "value", "set");
    first.type(TYPED);
    expect(setFirst).toHaveBeenCalledOnce();
    expect(setSecond).toHaveBeenCalledExactlyOnceWith(TYPED);
  });

  it("stops listening to the note and the drafts when it is closed", async () => {
    const drafts = new Drafts({}, () => {});
    const stopHearingSaves = vi.fn();
    vi.spyOn(drafts, "subscribe").mockReturnValue(stopHearingSaves);
    const { page, notes } = await openNote({ drafts });
    expect(notes.changedListeners.size).toBe(1);
    expect(notes.goneListeners.size).toBe(2);
    page.closed();
    expect(notes.changedListeners.size).toBe(0);
    expect(notes.goneListeners.size).toBe(0);
    expect(stopHearingSaves).toHaveBeenCalledTimes(2);
  });

  it("opens a note with Windows line endings with its lines in the box and nothing to save", async () => {
    const { box, saveButton, message } = await openNote({ text: WINDOWS_NOTE });
    expect(box.value).toBe(WINDOWS_NOTE_IN_BOX);
    expect(saveButton.disabled).toBe(true);
    expect(message()).toBe("");
  });

  it("saves a note with Windows line endings with them kept", async () => {
    const { type, saveButton, notes, settle } = await openNote({ text: WINDOWS_NOTE });
    type("The wheel turns.\nRain at night.\n");
    saveButton.click();
    await settle();
    expect(notes.writes).toEqual(["The wheel turns.\r\nRain at night.\r\n"]);
  });

  it("follows a change made on another device to a note with Windows line endings when nothing is typed", async () => {
    const { notes, box, message, reloadButton, saveButton } = await openNote({ text: WINDOWS_NOTE });
    notes.changeElsewhere("The wheel is still.\r\nRain.\r\n");
    expect(box.value).toBe("The wheel is still.\nRain.\n");
    expect(saveButton.disabled).toBe(true);
    expect(message()).toBe("");
    expect(isShown(reloadButton)).toBe(false);
  });

  it("saves a note that starts with a byte order mark, and keeps the mark", async () => {
    const { type, saveButton, notes, settle, message } = await openNote({ text: `${BOM}${LOADED}` });
    type(TYPED);
    saveButton.click();
    await settle();
    expect(notes.writes).toEqual([`${BOM}${TYPED}`]);
    expect(message()).toBe("");
  });

  it("leaves the box empty and read-only when the note is read only after the page was closed", async () => {
    const notes = new FakeNotes(OLD_MILL, LOADED);
    const release = notes.holdRead();
    const { page, box, saveButton } = await openNote({ notes, readHeld: true });
    page.closed();
    release();
    await page.editingSettled();
    expect(notes.read).toHaveBeenCalledOnce();
    expect(box.value).toBe("");
    expect(box.readOnly).toBe(true);
    expect(saveButton.disabled).toBe(true);
  });

  it("says when the note was moved out of the campaign, and opens it in Obsidian's editor once nothing typed is unsaved", async () => {
    const { root, type, saveButton, settle, isCampaignNote, openInEditor } = await openNote({ inCampaign: false });
    const notice = root.querySelector(".dd-left-campaign")!;
    const open = root.querySelector<HTMLButtonElement>(".dd-open-in-editor")!;
    expect(isCampaignNote).toHaveBeenCalledExactlyOnceWith(OLD_MILL);
    expect(notice.querySelector("p")!.textContent).toBe(LEFT_CAMPAIGN);
    expect(open.disabled).toBe(false);
    type(TYPED);
    expect(open.disabled).toBe(true);
    saveButton.click();
    await settle();
    expect(open.disabled).toBe(false);
    open.click();
    expect(openInEditor).toHaveBeenCalledExactlyOnceWith(OLD_MILL);
  });

  it("can't be left for the editor before the note is loaded", async () => {
    const notes = new FakeNotes(OLD_MILL, LOADED);
    notes.holdRead();
    const { root } = await openNote({ notes, inCampaign: false, readHeld: true });
    expect(root.querySelector<HTMLButtonElement>(".dd-open-in-editor")!.disabled).toBe(true);
  });

  it("says nothing about leaving for a note of the campaign", async () => {
    const { root } = await openNote();
    expect(root.querySelector(".dd-left-campaign")).toBeNull();
  });
});
