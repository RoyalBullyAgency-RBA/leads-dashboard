# One ID space: the GitHub issue number

Migrated tickets carry no `CS-` / `MO-` / `DR-` prefix in their titles. The GitHub issue number is
the only identifier. This was not free — 673 cross-references in ticket prose pointed at the old
per-effort numbering, and three efforts each numbered from `01`.

Two things made a single ID space affordable. First, `call-surface` was numbered `01`–`56` with no
gaps, so importing it first made **`CS-46` land on `#46` exactly** — an identity mapping across the
56 tickets holding most of the references. Second, the 673 references live inside ticket bodies,
which is text the migration controls and rewrote (392 rewrites, each verified against the expected
slug). The remaining efforts shifted to `#57`–`#73` and their references were rewritten explicitly.

## Considered Options

- **Prefix titles (`CS-46 — …`)** — rejected. It preserves every old reference but leaves every
  ticket with two names permanently, while tickets created after the migration have only one.
- **Renumber and rewrite** — chosen.

## Consequences

- Three commit messages and the local session transcripts still reference old IDs and cannot be
  rewritten. `.scratch/mapping.json` in the frozen archive resolves them.
- Each migrated issue body opens with a provenance line naming its original path and old ID.
