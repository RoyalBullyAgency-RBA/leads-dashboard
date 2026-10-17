# Tickets live in GitHub Issues, not `.scratch/`

Issues and specs used to live as markdown under `.scratch/`, gitignored so that working notes
never reached `origin` — which is shared with Lovable. That reasoning was sound for *git history*
but did not extend to **GitHub Issues**, which are not part of the git tree and which Lovable
never reads. The tracker was therefore moved: 73 tickets were imported into
`RoyalBullyAgency-RBA/dial-pro-suite`, and `.scratch/` is frozen as a local archive.

## Considered Options

- **Keep `.scratch/`** — no migration cost, but no query layer. The consequence is recorded in
  the artefact it produced: `board.md` reached 1,523 lines with thirteen `START HERE` sections,
  twelve superseded, plus a section headed *"THE BOARD WAS FOUR TICKETS BEHIND"*. A hand-maintained
  index of state that the tickets already hold will drift, and this one demonstrably did.
- **Mirror both** — rejected. Two trackers is the drift problem twice.
- **Move to GitHub Issues** — chosen.

## Consequences

- The board's *index* job disappears: it becomes a query, which cannot go stale. Its *ordering*
  job does not disappear — it moves to a GitHub Project column that a human still maintains.
- Effort and direction both become labels, so no ticket has to choose one axis. Milestones are
  deliberately unused: they permit one per issue, and ValHolla ships continuously through Lovable
  with no release boundary for a milestone to measure against.
- `.scratch/` remains the primary source if a conversion is ever disputed. It is not deleted.
