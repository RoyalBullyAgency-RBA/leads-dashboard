# Review loop

Every PR, whichever session built it (local, cloud or an overnight worker), is reviewed by Sol
before it merges, and only by Sol: a session never reviews its own work (spec #137). The
reviewer is `~/sol-pr-review.py` on Stefan's PC, outside this repo. Reviews happen only while
it runs and the PC is on and awake; until then a labelled PR waits. Running it is Stefan's side
(`~/.claude/docs/sol.md`, "Sol PR review on this PC").

The script's message to the session says what to do next, with the commands. This doc defines
the words those messages use and what the script does around them.

## Words

- **Review N**: Sol's Nth review of a PR, one Sol call covering spec and standards together,
  posted as a `## Sol review N · Clean` (or `· Blocking`) comment. A failed review isn't
  counted. The comment's hidden marker calls it `round=N`; that is the only place "round" means
  a review.
- **Fix round**: the session's work between review N and review N+1: fix or decline each open
  Important finding, push, add the label again.
- **Important**: a finding that blocks the merge. It needs a file and line, plus either a
  failure scenario concrete enough to become a failing test, or a named later cost and the rule
  it breaks. The script counts one without that evidence as a Nit, and the comment says so.
  What counts as Important in this repo, what never to report and what to always check are in
  `REVIEW.md`, which Sol reads in full on every review.
- **Nit**: never blocks; fixing it is optional. A review keeps the first five and names the
  ones it dropped.
- **Pre-existing**: a problem in code the PR didn't change. The script files it as a
  `needs-triage` issue, linked from the review comment, once per finding ID; it doesn't block.
  One that loses or exposes data is tagged Important instead.
- **Class**: the kind of problem a finding names ("write made outside the app logged wrongly").
  A fix covers every case of the class, not only the line cited. From review 2 Sol is given the
  classes raised so far and reuses a name word for word for the same kind.
- **Decline**: the session's answer to a finding whose test it can't make fail: a PR comment
  naming the finding's ID, the reason, and the test that wouldn't fail, with no code change.
  Sol gets one reply on it, in the next review: decline accepted closes it; decline kept open
  stops the loop.
- **Approach note**: what the session writes instead of a fix when review 3 is still blocking:
  a PR comment headed `## Approach note` saying whether the approach is wrong, which class keeps
  recurring, and what it would change. Stefan then picks rework, fix on, or hold.

## What the script does

- **Polls** every 2 minutes for open PRs labelled `needs-sol-review`, checks out the head and
  briefs Sol read-only: the diff, the PR body, each issue it closes (with comments), the PR's
  comments, and `REVIEW.md`.
- **Diff-only re-review.** From review 2, Sol reviews only the change since the last reviewed
  commit, with the full diff for context; if that commit was force-pushed away, it reviews the
  full diff and the comment says so. The brief lists the open findings and the replies posted
  since the last review (PR comments, review threads, review bodies). Sol gives each open
  finding a status: `fixed`, `open`, `decline-accepted` or `decline-kept`. One it gives no
  status stays open. It repeats nothing already posted; a closed finding that comes back keeps
  its old ID and is marked reopened.
- **The `sol-findings` block.** Sol ends its reply with one fenced `sol-findings` JSON block:
  each finding's `id`, `tag` (`important`, `nit`, `pre-existing`), `class`, `file`, `line`, and
  `scenario` or `cost` + `rule`; from review 2, an `earlier` list of statuses. The script, not
  Sol, works out the verdict: **clean** when no Important finding, new or earlier, is open. A
  reply without a readable block is a failed review.
- **State lives on the PR.** Each review comment's marker holds the reviewed commit and every
  finding with its status, so a restart loses nothing.
- **After posting:** it swaps the label to `sol-reviewed`, files the Pre-existing issues, sets
  the `sol-review` commit status (success when clean, failure when blocking) on the reviewed
  commit, appends a row to the PR body's `## Review` table (making the section after
  `## Evidence` if it's missing), adds one line per finding to
  `~/.claude/sol-pr-review/findings.jsonl`, and messages the session. A commit pushed after the
  review has no `sol-review` status, so it never looks reviewed.
- **The outcome**, checked in this order:
  1. **Stop** when a signal fires:
     - **repeated class**: a new Important finding has the class of an Important finding from
       an earlier review (compared lower case, words only);
     - **reopened**: a closed finding, of any tag, came back;
     - **decline kept**: Sol kept a decline open;
     - **spend**: the PR's Sol runs passed 600,000 tokens. The count restarts once Stefan
       re-labels a PR it stopped.
  2. **Approach note** when review 3 is blocking. Only review 3: from review 4 a blocking review
     is a fix again, still subject to the stop signals.
  3. **Merge** when clean.
  4. **Fix** otherwise.
- **Failed review:** a `## Sol review failed` comment and the label removed; adding
  `needs-sol-review` again retries. **Sol out of usage:** nothing is posted and the label stays,
  so the PR stays queued until Sol is back.

## Using the loop

1. **Open the PR** once the checks pass, with its body from the `pr` skill. Answer the
   template's **Tested** (how the change was tested) and **Undo** (how to undo it) prompts. The
   plugin copy, `mattpocock-skills:pr`, lacks them; add them by hand there. The body also has:
   - a `## Review` section after Evidence, with the table header
     `| Step | Time (UTC) | Commit | Verdict |` and a first row saying it's waiting on Sol;
   - `Closes #N`, one keyword per issue;
   - the line that gets the review's messages, which the script reads from the body:
     - **cloud:** the `claude.ai/code/session_…` link (it wins when both are present);
     - **local:** `Claude session: <session id>` on a line of its own, the ID being the name of
       the session's transcript `~/.claude/projects/<project-slug>/<session-id>.jsonl`.

   With neither, the outcome waits on the PR, unread.
2. **Add `needs-sol-review` and stop.** Tell Stefan in one line that the PR is waiting on Sol.
3. **Act on the message.** It names the outcome and its commands: **fix** (then add the label
   again and stop), **merge** (then finish the merge as `docs/agents/lovable-cloud.md` says,
   and add the merge and the live Check as the `## Review` table's last rows), **approach note**,
   or **stop**. Approach note and stop end with Stefan, through a `needs-info` issue. The
   review itself is the newest PR comment starting `## Sol review`.

A local session gets the message in a **fork**: the script resumes the session headless with
`--fork-session` from the folder its transcript records, so the original session, maybe still
open in VS Code, never hears it. Each later fix round resumes the newest fork. To follow a PR
from the original session, read the PR.

## Briefs for other workers

A brief that hands a PR to a worker (an overnight one included) points to this doc and gives
the session line to put in the PR body. It never spells out a loop of its own.
