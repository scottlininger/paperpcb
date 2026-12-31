# Data

What Studio keeps on the server, where, and how a board gets there. Who may read and write it is in [SECURITY.md](SECURITY.md) "Rules".

## The tree

The Realtime Database, project `paperpcb`:

```
accounts/{uid}                            name, email, createdAt
boards/{uid}/{boardId}                    name, createdAt, updatedAt, thumbnail, version
boardObjects/{uid}/{boardId}/{objectId}   one object's JSON, as a string
```

Storage:

```
images/{uid}/{hash}                       an image's bytes, once, named by their SHA-256
thumbnails/{uid}/{boardId}                the board's picture for My boards, a PNG
```

* **`accounts/{uid}`** is written by `Auth.mjs` after each sign-in (SECURITY.md "Accounts").
* **`boards/{uid}`** is the list of a person's boards: one small entry each. It is a branch of its own so that listing boards never reads a drawing. `createdAt` and `updatedAt` are the server's time. `thumbnail` is the server's time when the thumbnail was last stored, and absent when the board has none. `version` is the version of the records' format, `BOARD_VERSION` in `Boards.mjs`: there is one, 1, and a board of any other is not opened.
* **`boardObjects/{uid}/{boardId}`** is the drawing: one record per top-level object on the canvas, under the object's id. A record is the object as Fabric serializes it, with its `data`, as a JSON string. A string, because the database cannot hold some characters in keys and turns arrays into objects with gaps.
* **A person reads and writes only under their own uid.** Boards are private.

## The Store

`mjs/Store.mjs` is the only module that talks to the database and to Storage, as `Auth.mjs` is for sign-in. Everything else is handed a Store: `get(path)`, `update(changes)` (several paths in one write, all or none; null deletes), `serverTime()`, and `putBlob`, `getBlob` and `removeBlob` for Storage. `tests/mocks/MockStore.mjs` has the same methods in memory.

`mjs/storeKeys.mjs` has the paths and the ids, with no Firebase, so the tests and the mock load without it. `mjs/Boards.mjs` is the board operations over a Store (list, load, save, rename, remove, thumbnails), and knows nothing of the canvas.

`startstudio.mjs` makes the Store with the Auth, only when there is something to sign in to. With no Store, Save downloads a file and Open reads one.

## Ids

A board's id and an object's id are made by `newId()` in `storeKeys.mjs`: fourteen characters, nine of the time and five random, in digits and lower-case letters. They sort in the order they were made.

Every top-level object on the canvas has one, in `data.oid`. `EditorSite._ensureObjectId` gives it as the object lands on the canvas (Fabric's `object:added`), whatever put it there: a tool, a paste, a file, an ungroup. An object that arrives with an id another object on the canvas already holds gets a new one, which is what gives a pasted copy its own. The id is kept in a downloaded file, and through undo and redo, which put the same object back.

A pin's `data.id` is a different thing: it is what a trace is bonded to, and parts' pins have theirs inside the part (TRACES.md).

**The drawing order is the id order.** A board's records are loaded sorted by id, so objects come back in the order they were made, and `restackByLayer()` then puts traces above parts as it always does. There is no field for the order, so moving one object never rewrites the others.

## Saving

`mjs/BoardSaver.mjs` is the tie between the canvas and a saved board.

* **A drawing is local until its first Save.** File ▸ Save gives it an id, writes its entry and all its objects, and puts the id in the address. Signed out, Save opens sign-in and saves once someone is signed in. Signing in does nothing by itself to the drawing that is open.
* **After that it autosaves.** Every edit goes through the command stack, whose `onChange` calls `boardSaver.touch()`; so does a change to the board's name. A moment later (`SAVE_DELAY`, 1.5 seconds after the last change) the board is saved.
* **Only what changed is written.** A save serializes every top-level object to its record and compares each with what was last saved (`boarddiff.mjs`): new and different records are written, and the records of objects that are gone are deleted, with the entry's `name` and `updatedAt`, in one write. If nothing differs, nothing is written. After a board is opened, the baseline is the canvas as it loaded, so opening writes nothing.
* **Saves never overlap.** Each waits for the one before. A change made while a save is in flight is saved by the next.
* **Objects selected together are saved where they are on the board.** While several are selected, Fabric holds their positions relative to the selection; `EditorSite.serializeObjects()` serializes through the canvas, which puts them back in board coordinates. A downloaded file uses it too.
* **The header says where things stand**, beside the board's name: nothing for a local drawing, then "Unsaved changes", "Saving…", "Saved", or "Not saved" when a save failed. A failed save is tried again by the next change or by Save. Leaving the page with changes unsaved asks first.
* **Live editing is not built.** The canvas does not listen for changes from elsewhere: two tabs on one board overwrite each other, object by object, the last write winning.

A record longer than a million characters is refused by the rules; the save fails and says an object is too large.

## Opening

`BoardSaver.open(boardId)` saves the open board first, reads the entry and the records, puts each record's images back (below), and hands the objects to `EditorSite.loadDocument`, the same door a file comes through, with the same check (SECURITY.md "Opened files"). A board that is refused, or is not in the person's boards, leaves the canvas as it was.

**A board has an address**: `/studio/{boardId}`, which `firebase.json` rewrites to Studio's page. Studio keeps the address in step with the open board (`history.replaceState`), and opens the board an address names once Auth knows who is signed in. Signed out, it asks for sign-in first and then opens it. The address names a board, not its owner, so it only opens for the person whose board it is.

**A file opens as a local drawing.** File ▸ Open a File saves the open board first, and the file's contents are never written into it.

## Signing out

Signing out saves the open board, then clears the canvas to a new empty drawing, so the next person at the computer does not see it. If the board cannot be saved, signing out does not go ahead and says so. A drawing that was never saved stays on the canvas. Signed out from somewhere else (another tab, an expired session), the open board is cleared without a save, since nothing can be written any more.

## Images

On the canvas, in a downloaded file and on the clipboard, an image is embedded as a data URL: that is what keeps a file whole with no account and no library (ARCHITECTURE.md "The file"). In a saved board an image is a reference, `pcb-image:{hash}`, and its bytes are in Storage once, at `images/{uid}/{hash}`, however many objects and boards use it.

* **Out** (`imagerefs.mjs`, `ImageStore.mjs`): as an object is serialized for saving, each embedded image, a Fabric image's `src` or a part's definition's `image.embed`, is hashed (SHA-256 of its bytes), uploaded if this session has not seen it in Storage, and replaced by its reference.
* **In**: as a board opens, each reference is read from Storage and put back as a data URL. So an image is on the canvas as bytes, not as an address, as every image is: the canvas can still be read for a thumbnail and an export, and the rule that an image address is only ever a data URL holds (SECURITY.md "Image addresses"). Reading the bytes needs the bucket's CORS setting, `storage.cors.json`.
* **A missing image does not stop a board opening.** Its object shows a hatched placeholder the size of the image (`missingimage.mjs`), and a notice says how many are missing. The placeholder keeps the missing image's hash, so saving the board keeps the reference, and the placeholder is never uploaded in its place. A failure to read (the network, the rules) is not a missing image: the board does not open.
* **Images are not deleted with a board**, because another board may use them.

## Thumbnails

When a save changes the drawing, `thumbnail.mjs` draws everything on the canvas into a 320 by 200 PNG, which goes to `thumbnails/{uid}/{boardId}`, and the entry's `thumbnail` is set. A board with nothing on it has none. A thumbnail that cannot be made or stored does not fail the save. Deleting a board deletes its thumbnail.
