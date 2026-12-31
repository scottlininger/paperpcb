# Ground rules

How work on PaperPCB is planned and done. Claude Code follows these too (`CLAUDE.md` points here).

## Where things live

* [PLAN.md](PLAN.md): the current phases only, with checkboxes, and what was decided for them. Nothing finished, nothing far off.
* [BACKLOG.md](BACKLOG.md): everything not started yet.
* [VOCAB.md](VOCAB.md): what each word means (board, source file, layer, flavor…). A new notion gets its word here before it reaches code or docs.
* [design/](design/): source artwork (PSDs). Never served.
* The as-built docs: `STRUCTURE.md` for the site and its build, and `studio/` for Studio. They describe the code as it is now, with no history: git keeps that. Each is written by the phase that builds what it describes.

## How a phase goes

* **Grill it first.** Talk it through until the open questions are answered, then write it into PLAN.md as phases with checkboxes.
* **Pause after each phase for Scott's code review**, unless he waives it. Don't start the next phase until he approves. Tick boxes as work lands.
* **Leave the local server running for the review** (`npm run dev`, http://localhost:5070), and say that it is. Scott reviews the site in the browser as well as the code. Don't stop it after your own checks; restart it if a change to `firebase.json` needs it.
* **When a phase is done,** fold its lasting facts into the as-built docs and delete it from PLAN.md. Anything it leaves undone goes to BACKLOG.md.
* **When code changes how something works,** update its topic doc in the same change, and keep every heading that code comments cite (`research/studio/X.md "Section"`).

## Done means

* Logic with edge cases has tests, written in the same phase.
* Every test suite the repo has is green, and `npm run build` passes its own checks.
* What changed was checked in the browser (chrome-devtools, isolated contexts).

## Commits and deploys

* Never commit or push unless Scott asks for that commit in so many words; nothing else (a finished phase, a release, a doc that says "commit") is a reason to. Until he asks, leave every change unstaged: no `git add`, and so no `git mv` or `git rm` either.
* Deploy only on an explicit "deploy", and name the target (`--only hosting`, `--only database`, `--only storage`). Never a bare `firebase deploy`.
* The site stays out of search until Scott calls a launch.
* No secrets in git.
