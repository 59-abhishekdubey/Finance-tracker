# The loop

You are upgrading this Finance Tracker into a phone app its owner will use daily for a year.
Losing or miscounting his data is the worst possible failure.

## First run only
1. Read `SPEC.md`, `TASKS.md`, `PROGRESS.md` and open `design/kosh.html`.
2. Create a git branch `upgrade`. Never work on main.

## Every iteration
1. **READ** `PROGRESS.md`. Its table and last log entry are your memory. Trust them over your own recollection, but check `git status` and `git log -3` in case the last run died mid-task.
2. **PICK** the first task that is `IN-PROGRESS`, else the first `TODO` whose dependencies are `DONE`. Mark it `IN-PROGRESS`.
3. **LOOK** at the real code involved before changing it. The notes in TASKS.md may be out of date.
4. **PLAN** in 3 to 6 lines in the log.
5. **DO** only this task. New problems you notice go under "Found along the way", not into this change.
6. **VERIFY** every "Done when" line by running it: `npm test`, plus the browser at 390x844, and at 1280x800 for screen changes. Reading the code is not verification.
7. **FIX** and verify again if it fails. After 3 different failed attempts, undo the task's changes, mark it `BLOCKED` with the exact error, and move on.
8. **REGRESS**: run the whole test suite. Earlier tasks must still pass.
9. **RECORD** in PROGRESS.md: status, files changed, proof (command and result), what comes next.
10. **COMMIT** as `T07: <what changed>`. Then go to step 1.

## Rules
- Mark `DONE` only with proof written in the log.
- Never delete, skip or weaken a test to make it pass.
- Never delete the user's stored data. Change its format only through a tested migration that keeps a backup copy.
- No secrets in code or commits. No push, no deploy.
- If something needs the owner (keys, dashboard settings, a real phone), mark `NEEDS-ME`, write the exact steps, and continue with other tasks.
- If SPEC.md and a task disagree, SPEC.md wins.

## Stop when
No task is `TODO` or `IN-PROGRESS`. Then write "FINAL REPORT" in PROGRESS.md: done, blocked, what the owner must do, and how to run it.
