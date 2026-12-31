# Studio: security

What Studio trusts and what it checks.

## Accounts

Studio works with nobody signed in: drawing, the parts library, and saving to and opening from a file need no account. An account is for what is kept on the server.

* **Two ways in**: Google, and an email with a password. No anonymous accounts.
* **`mjs/Auth.mjs` is the one module that talks to Firebase Auth.** Everything else is handed an Auth and never sees Firebase; the tests hand over a stand-in (`tests/mocks/FakeAuth.mjs`).
* **Firebase is not loaded unless there is something to sign in to**: an `apiKey` in `config.mjs`'s `FIREBASE_CONFIG`, or the local emulators. `startstudio.mjs` decides with `mjs/emulator.mjs`, which imports nothing, and only then imports `Auth.mjs`. With neither, the account button stays empty.
* **The account button** (`mjs/AccountButton.mjs`, in the header) draws from Auth's state: Sign in when nobody is, the person's name with a Sign out menu when someone is. A click only asks Auth to do something; the button redraws when Auth says who is signed in changed.
* **The sign-in panel** (`mjs/SignInPanel.mjs`) opens in a dialog: Continue with Google, then email and password, with Forgot password? and Create an account. What it shows after each answer from Firebase is decided in `mjs/signinflow.mjs`, which has no DOM, so every path is tested. Its inputs are plain `<input>`s in a real `<form>`, so password managers can fill them.
* **One email, one account.** When a sign-up meets an email that already has an account, the panel offers the ways into it. When Google meets an email that has a password account, the panel asks for the password once and adds Google to that account.
* **Google's window names paperpcb.org.** `FIREBASE_CONFIG.authDomain` is `paperpcb.org`, not the project's `firebaseapp.com` address, so the popup says "to continue to paperpcb.org". It works because Hosting serves Firebase's sign-in handler on that domain (`/__/auth/handler`), the Google client lists `https://paperpcb.org/__/auth/handler` among its authorized redirect URIs, and `paperpcb.org` is one of Auth's authorized domains. Local development uses the same handler, on the live site.
* **Google One Tap** (`mjs/GoogleIdentity.mjs`) shows only when `GOOGLE_CLIENT_ID` is set and Google's script loads. Without it the panel's own Google button, Firebase's popup, still works.
* **The account record.** After every sign-in, and when a session is restored on page load, `Auth.mjs` writes `accounts/{uid}`: the name and email as they are now, and `createdAt` the first time only. A failed write is logged and the person stays signed in.
* **No email verification yet.** Nothing depends on an address being proven until a board can be shared with a named person.

## Rules

The Realtime Database's rules are the only thing that protects its data: the web app's configuration is public. They are written in `rules/database.rules.src`, built into `database.rules.json` by `rules/build.mjs` (which fills in `@include` lines, since the rules language has none), and the built file is committed so git shows exactly what is deployed. `npm test` fails when it is stale, and `firebase deploy --only database` refuses to deploy a stale one.

The same goes for Storage, whose rules are `storage.rules`, written by hand and deployed as they are.

* **Nothing is readable or writable** unless a rule says so.
* **`accounts/{uid}`** is readable and writable only by the person signed in as that uid, who may also delete it. It holds exactly `name` (text, up to 100 characters, may be empty), `email` (the address in the person's own token) and `createdAt` (the server's time when first written, and never changed after).

* **`boards/{uid}/{boardId}`**, a person's list of boards, is readable and writable only by that person. A board's id is fourteen digits and lower-case letters. An entry holds exactly `name` (text, 1 to 100 characters), `createdAt` (the server's time, set once), `updatedAt` and `thumbnail` (the server's time whenever written; `thumbnail` may be absent) and `version` (a number).
* **`boardObjects/{uid}/{boardId}/{objectId}`**, a board's drawing, is readable and writable only by that person. A record is a string of at most a million characters, under an id of the same shape, and only under a board that is in the person's list.
* **`images/{uid}/{hash}`** in Storage is readable, writable and deletable only by that person. A file there is named by 64 hex characters, is a PNG, JPEG, GIF, WebP or SVG by its content type, and is at most 10 MB. The rules cannot check that the name is the hash of the bytes; a wrong one only harms its owner's own boards.
* **`thumbnails/{uid}/{boardId}`** in Storage is the same, named by a board's id, and at most 1 MB.

What is in a record is not checked by the rules: it is checked when the board is opened, as a file is ("Opened files"). `rules/tests/` tries each of these as real signed-in clients against the emulators (`npm run test:emulator`).

## User content

A string that comes from a person or a file is never parsed as markup. That covers a board's name, a part's name, meta, labels, parameter names, option texts and values, and anything read from a KiCad footprint.

* **Text goes in as text.** The parts list, the drag preview, the toolbar and the Inspector's form are built with `createElement` and `textContent` or a property (`value`, `checked`). `innerHTML` is used only for templates written in the code, with nothing from outside in them.
* **Text on the canvas** is drawn by Fabric as pixels, not as HTML.
* **A downloaded file's name** is the board's name with everything but letters, digits, dots and dashes replaced (`EditorSite._projectName()`).
* **A toast's message** is set as text.

`tests/userContentTests.mjs` puts a part with markup for a name through the parts list and the Inspector and checks that it shows character for character and that nothing runs.

## Icon names

An icon's name becomes part of the address its SVG is fetched from, and Shoelace puts the SVG it gets into the page. The icon sets are on a CDN that also serves other people's files, so a name such as `../../gh/someone/repo/evil` would fetch and insert an SVG of someone else's choosing.

Two checks, both in `mjs/text.mjs`:

* `safeIconName(name)`: where a part's icon is drawn (the parts list, the drag preview), a name that isn't lowercase letters, digits and underscores becomes the fallback icon.
* `isIconName(name)`: the icon sets themselves (`mjs/icons.mjs`) answer any name with a dot or a slash in it with an empty address, whoever asked.

## Image addresses

The only image address a file, the clipboard or a saved board's record may hand to the canvas is an image embedded as a data URL (`isImageDataUrl` in `mjs/text.mjs`: PNG, JPEG, GIF, WebP or SVG). An SVG is loaded as an image, where scripts in it don't run. A remote address is refused: opening a file must not make the browser fetch something from a server of the file's choosing.

A saved board names its images by hash (`pcb-image:{hash}`, DATA.md "Images"). A reference is never used as an address: the bytes are read from the person's own folder in Storage and put back as a data URL before the objects are checked and loaded. A thumbnail in My boards is shown the same way.

The library's own definitions name their images by path. Those paths are resolved against the library's folder and never come from a file: `documentcheck.mjs` drops a path and a base address from any part that arrives in one.

## Opened files

Fabric rebuilds whatever a file describes. So before Fabric sees it, a board's objects are held to what the editor itself writes (`mjs/documentcheck.mjs`, `checkObjects`), in two places: File ▸ Open (`EditorSite.loadDocument`), and a paste whose payload came from the system clipboard (`Clipboard._onPaste`), which another tab or another program could have written.

A file is refused, whole, at the first of these:

* **A type the editor doesn't make.** The Fabric types are rect, circle, text, group, image and polyline; the entity kinds are pin, trace, component, raster-image and text.
* **A number that isn't a finite number** within a million millimetres of zero: positions, sizes, scales, angles, stroke widths, points.
* **A colour that isn't a plain string.** A pattern fill can name an address to load.
* **A clip path, or filters on an image.** The editor writes neither.
* **An image that isn't embedded**, on an image object or in a part's definition.
* **Too much**: more than 20,000 objects, groups nested more than 8 deep, a text over 10,000 characters, a line with more than 10,000 points.

A refused file leaves the open board as it was: the check runs before the canvas is cleared. `tests/documentCheckTests.mjs` covers each rule, and that what the editor saves, it opens.

The check is about the file's shape. It does not decide whether a board makes sense: a trace whose pins are missing is dropped later, by the loader (TRACES.md "Pin ids").

## Third-party code

Every module comes from a pinned version through `mjs/deps.mjs` (ARCHITECTURE.md "Third-party code"). They are loaded from public CDNs at run time, with no integrity hashes: a compromised CDN would be a compromised Studio. Serving them from this site is the fix, and is in the backlog with self-hosted fonts.
