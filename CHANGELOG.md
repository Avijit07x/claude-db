# Changelog

## 0.16.0

### Added

- **The code graph stays on your machine when memory is in a remote database.** Memory is still shared. The
  graph never was: it is keyed by the checkout's path and rebuilt from your working tree, so a copy in the
  shared database could not serve another machine. It now lives in `~/.claude-memory/graph.db`, and the new
  `graph.store` setting picks where: `auto` (the default, local whenever memory is remote), `local` or
  `database`. Each project builds its graph again on the next scan. The old graph tables in the shared
  database are left alone, and the setup guide shows how to drop them.

### Changed

- **A rescan on Turso writes only what changed.** The graph was about 98% of a month's rows written on a real
  Turso database. A rescan now reads the stored rows of the files it rewrites, sends only new rows, moves a
  changed line in place and deletes stale rows by key, in short steps. An edge's id no longer depends on its
  line, so adding a line no longer deletes and re-adds every edge below it. Each project rescans once.
- **`find_usages` is faster.** Each side of an edge is looked up by index, where one `OR` made it walk every
  edge in the project.
- **A prompt is answered sooner.** The prompt hook saves the turn and searches at the same time.
- **Fewer rows are read and written on Turso.** Saving an unchanged session writes nothing, and open work has
  an index.

### Fixed

- **A dropped connection no longer costs a prompt its memories.** A request that fails with `fetch failed`
  or another network error is tried once more. An error from the database itself is not.

By @alok-debnath (#49).

## 0.15.1

### Fixed

- **A to-do that got done is retired.** Turning a chat into facts cut each turn down to its request and its
  last lines, which are usually the commands it ran. The work that finished a to-do was never read, so the
  to-do stayed at the start of every chat. A turn is now read whole when the chat fits, and a turn that is
  still cut keeps its last reply instead of its commands.
- **A one-time instruction is no longer saved as a rule.** Telling Claude how to do one task, such as "don't
  comment, merge it", could become a lasting rule about you, shown in every project. A rule is now only how
  you want work done from now on.

## 0.15.0

### Added

- **Turso, or any libSQL server, can hold memory.** Install `@libsql/client` and run
  `claude-db use "libsql://<db>-<org>.turso.io?authToken=<token>"`. It keeps the schema and keyword ranking of
  the default SQLite store, ranks vector search inside the database, and sends each write as one request. A
  database made with Turso's newer engine has no full-text search, and `use` says so.

### Changed

- **A chat starts faster on a remote database.** The reads for the start block, and keyword and vector search,
  run at the same time instead of one after another. SQLite works as before.

By @alok-debnath (#45, #46).

## 0.14.1

### Fixed

- **Facts keep what a turn concluded.** Saving a long turn and reading it for facts kept only its start, so a
  fix could be remembered as its problem and a later change of plan was missed. Both now keep the request and
  the end.
- **A chat is turned into facts from where it was left.** Each time a chat ended, all of it was read again, and
  its early parts could come back as facts about plans that had since changed.
- **Work outside the project is no longer listed as "Not committed".** A turn that only edited files elsewhere,
  such as notes in another folder, stayed on that list for good. Rows already stuck close on the next save.
- **`get_observations` prints a fact's text once.**
- **A turn is titled by what it concluded.** Its title used to come from its first step, so a turn that ended
  fixed could be titled with the failure it fixed, and it was called a dead end for the same reason. Title and
  kind now come from the final reply, and a title cut short ends in "...".
- **Turns saved before this release are saved again once**, in the background at the next chat start, so their
  titles, kinds and open status follow the new rules. Facts are not touched.

## 0.14.0

### Added

- **A contract test runs the same checks on all three stores.** `npm test` runs it on SQLite, and CI on Postgres
  and MongoDB.
- **`npm run bench:inject -- <project> --compare-rank` compares four search rankings** on your own chats, judged
  by Haiku or by a labels file (`--labels`).

### Changed

- **Install no longer writes to `CLAUDE.md`.** The MCP server's own instructions already tell Claude when to
  search memory. A block an older version wrote into `CLAUDE.local.md` or `~/.claude/CLAUDE.md` is removed at the
  next chat start, and your own text is kept.
- **A grep for a code symbol runs as usual.** The graph's answer is added next to it, only for a symbol lookup
  inside the repository. `CLAUDE_DB_USAGES_HOOK=deny` brings back the old blocking.
- **The start of a chat shows each thing once.** One block replaces the three that could repeat a chat's
  summary, its turns and its open work, and the next prompt's pick skips what the start already showed. The scan
  hint and update notice are shown to you, not to Claude.
- **Shorter `find_usages` and `search` descriptions.**
- **`sync` says what it copies:** rows the other side is missing, and status changes. Edits and deletes do not
  travel.
- **Saving a chat writes only what changed.** A save compares its rows with the stored ones, so a chat with
  nothing new writes nothing. The per-chat lock and `.written` files are gone, and old ones are cleared.
- **`npm test` builds first.**
- **The `capture.tools` and `inject.sessions` settings are removed.** A config that still has them loads.

### Fixed

- **`forget` refuses an empty, wildcard or too-short id.** One could delete memory in every project.
- **`claude-db merge <subfolder>` no longer deletes the project it merges into.**
- **Saving a turn no longer closes open work in other clones of the same repository.**
- **`get_observations` and `timeline` refuse ids that are not observation ids.** An empty id read every row.
- **`find_usages` takes its root from the project and uses `path` only as a filter**, so a path in another
  repository no longer replaces this project's graph. `claude-db scan --path` does the same.
- **The code graph is read again after an upgrade**, and a deleted file no longer keeps it stale.
- **`find_usages` no longer lists false callers** on SQLite and Postgres for names that differ in case or
  contain `_`.
- **A chat summary is no longer lost when a save stops halfway.**
- **With `CLAUDE_CONFIG_DIR` set, chats are found and their read positions are kept.**
- **Haiku calls no longer receive the start block or start a graph scan.**
- **A replaced row is no longer marked done on SQLite.**
- **MongoDB search reads `-word` and quotes as plain words.**
- **Postgres notices pgvector installed after its first run.**
- **Two rows with one id in one save keep the last one on every backend.**
- **An id prefix is matched literally on SQLite and Postgres.** `%` used to match every row.
- **The pick at a prompt always has Claude's previous reply.** A save already running for the chat could make
  it skip.
- **With the daemon on, each hook uses its own environment.** `CLAUDE_CONFIG_DIR` and the `claude` binary for
  Haiku calls came from the shell that started the daemon.
- **A stuck daemon no longer holds up a hook.** One that does not answer within 2 s is replaced, and the hook
  does its own work. A hook used to wait up to 50 s.
- **A failed load of the embedding model is tried again after a minute**, instead of staying off for the life of
  the process.
- **Facts about you follow a changed git email within a minute.**

## 0.13.0

### Added

- **An optional daemon keeps one process warm for the hooks.** Each hook starts node, opens a database
  connection and loads the embedding model before it does any work. `claude-db daemon on` keeps one process
  that the hooks hand their work to, so they skip that cost, and `claude-db daemon off` turns it off. It stops
  after `daemon.idleMinutes` (15) with nothing to do and starts again with the next hook. It is off by default.

### Changed

- **Hooks send fewer queries to a remote database.** A folder's project scope is read once per process, a batch
  of memories is saved in one statement on Postgres, the session row is written once per prompt, and the prompt
  is embedded while the keyword search runs.
- **A grep in a repository with no code graph no longer asks the database.** The hook remembers for ten minutes
  that the project has no graph.
- **A chat's read position is kept when it ends**, so a resumed chat no longer saves its earlier turns again.
  Read positions of chats that are gone are cleared once a day.
- **Session end no longer starts distill when the day's budget is used up or paused.**
- **`find_usages` and background graph refreshes no longer read every file when nothing changed since the
  scan.**

### Fixed

- **A dropped connection to a remote Postgres no longer stops memory.** An idle connection closed by the server,
  as Neon does, could end the MCP server for the rest of the chat.
- **One slow load of the embedding model no longer turns vectors off for good.** The model is used as soon as it
  loads, and all calls in a process share one wait of `embeddings.timeoutMs`.
- **Only one save of a chat runs at a time.** Two hooks that saved the same chat at once embedded and wrote the
  same turns twice.
- **A background job never runs twice at once.** A stale lock is taken over by one process only, and long jobs
  keep their lock fresh.
- **Code graph changes are saved in one transaction**, so a reader never sees a changed file with no symbols.
- **Closed work stays closed when its row is saved again.**

By @alok-debnath (#38, #39, #41).

## 0.12.4

### Fixed

- **`find_usages` finds a path between two symbols anywhere in the code graph.** The search used to load only
  the first 20,000 links of a project, so on a large repository it often said there was no path when there was
  one. It now walks out from both ends and asks the database only for the links it needs.
- **Each request's memories are saved once.** The last request of a chat is read again on the next save, and it
  was embedded and written again even when nothing in it had changed. It is now skipped.

### Changed

- **claude-db downloads far less from a remote database.** Memories are read without their vectors unless a copy
  needs them, and without their text where only titles are shown. Counting facts, finding imported Claude
  memories and finding rows that need a vector now happen in the database instead of reading every row. This
  matters most on a hosted Postgres that bills for data sent out, such as Neon.
- **`graphology` and `graphology-shortest-path` are no longer dependencies.**

By @alok-debnath (#36).

## 0.12.3

### Fixed

- **`distill` no longer stops on Postgres.** A Claude memory file with no `modified` time made it fail with
  `invalid input syntax for type bigint`, so chats waited for days. Times are now whole milliseconds.
- **Rows saved without a vector get one later.** A row is saved as text only when the embedding model is still
  loading, or when its width differs from the Postgres column. The next chat start fills such rows in the
  background, at most every 6 hours, once an embedder of the right width loads. It never replaces a vector from
  another embedder.
- **Background jobs keep their output.** It goes to `~/.claude-memory/logs/background.log`, which rolls over at
  1 MB.
- **The waiting-chats warning names `claude-db distill --backfill`**, which works through them.
- **`claude-db languages` lists TypeScript, TSX and JavaScript** as built in.

### Changed

- **A grep for a symbol that is not in the graph is faster.** The hook no longer runs a "did you mean" scan it
  never shows.
- **`claude-db adoption` is faster.** It looks each symbol up once, several at a time, and shows a counter on a
  terminal.

## 0.12.2

### Fixed

- **A new chat knows what the other chats did, even while they are still open.** The start of each chat shows
  the newest 5 requests from other chats, grouped by chat, with a chat's summary once it has ended. A request is
  saved as soon as Claude finishes the reply, and one that another chat is still working on, also in a
  background task, is shown as not finished yet. A handoff note stays, marked `older than the last chat` once a
  later request has moved past it. `/catchup` shows the same and leaves out the chat it runs in.

## 0.12.1

### Changed

- **Memories shown with a prompt are picked by Haiku 5.5.** When the account or provider cannot use it, the
  pick falls back to `haiku` on its own. `claude-db pick` shows both. Turning chats into facts still uses
  `haiku`.

## 0.12.0

### Added

- **Imports are followed in seven languages.** TypeScript, JavaScript, Python, Go, Rust, Java and Kotlin bind
  an import to the exact file and symbol it names, so two symbols with one name in different modules stay
  apart. `usages` lists the importing files in an `Imported by` group, and a name exported under another
  name is followed too.
- **Java and Kotlin method calls reach the right method.** `x.method()` goes to the method of the declared
  type of `x`, through parent classes and chained calls. A call on a value of unknown type stays `INFERRED`
  and is listed once, under all the definitions it could be.
- **Kotlin is read with real syntax after install.** Grammars now ship as one small package per platform,
  so nothing is downloaded and the install is about 44 MB smaller. `claude-db languages` shows how each
  language is read; `languages add` and `remove` have nothing left to do. Where no grammar package fits,
  such as Alpine Linux, those languages are read by pattern.

### Changed

- **`find_usages` and `claude-db usages` answer from the graph by default.** References are grouped under
  the definition they belong to, and lines that `git grep` finds but the graph cannot link come last, so
  nothing a search would find is lost. Before the first `scan`, the answer comes from text and says so.
- **Scans re-read only what changed.** A local cache keeps each file's parse, so a refresh after an edit
  takes well under a second. The first scan after upgrading re-reads every file once.
- **Hooks never wait for the graph.** The grep hook says when files changed since the last scan and
  refreshes the graph in the background.

### Development

- `npm run bench:usages` measures `find_usages` against compilers and independent checkers on 28 pinned
  public repositories, with a nightly check for regressions.
- Code graph tests are fixture files run by one runner.

### Docs

- A shorter CONTRIBUTING, with separate pages for adding a language and for releasing.

## 0.11.1

### Fixed

- **Facts no longer repeat a rule you saved by hand.** When a chat ended, the fact-making call saw the
  earlier facts but not the rules you saved with `remember`, so it saved the same rule again and the start
  of a chat listed it twice. The call now sees those rules and is told not to repeat them. Rules already
  duplicated stay until you remove one with `claude-db forget <id>`.
- **`uninstall --project` leaves nothing empty behind.** It used to leave an empty `.mcp.json` and
  `.claude/settings.local.json`, and an empty `.claude/skills` folder. It now removes them when nothing else
  is in them. Your own settings, servers and skills are never touched, and a machine-wide uninstall is
  unchanged.

### Changed

- **`/handoff` keeps more, in a fixed size.** The note can now hold Decided, Rejected, Watch out and State
  lines, with the reason after "because", and carries still-true lines forward. It is capped at 8 lines of
  about 200 characters. At the start of a chat only those 8 lines are shown, each cut at 220 characters, with
  a line saying how many more there are. The first line ends with the note's id, so the full text can be
  read with `get_observations`.
- **`/catchup` shows the branch and how many files are uncommitted**, and the recent decisions and dead
  ends, so a handoff can be written from facts and not only from the chat.

### Docs

- A shorter setup guide and README, and a cleaner docs site with a Skills page and a clearer code block.

## 0.11.0

### Added

- **Projects are matched by git remote.** A repository with an `origin` remote is now one project wherever
  it is cloned, so a laptop and a Mac share memory when they use the same Postgres or MongoDB database.
  The `ssh` and `https` addresses of one repository match. Any token in the address is dropped and never
  stored. A folder with no remote is matched by its path, as before. A fork has its own remote, so it is
  its own project. The new setting `project.remote` picks another remote than `origin`. Memory saved before
  this, under a folder path, is still found and is not moved. A second machine needs this version to share
  notes by remote. A machine still on 0.10.x keeps working on the same database but does not see notes
  saved by remote, so update every machine that shares a database. Each folder links itself to its remote
  the first time you use 0.11.0 in it, and notes saved under that folder's path are found by other machines
  from then on. Postgres moves to schema version 5 on first use and adds one table, `project_links`.
  MongoDB gets the same collection.
- **`/catchup` and `/handoff` skills.** `/catchup` says where you stopped, in three groups: done, open and
  next, from the last chat, the recorded to-dos, the last handoff and git. `/handoff` writes the same three
  lines, saves them as the project's current handoff, and prints them. The next chat sees the handoff at the
  start for 14 days. `claude-db catchup` prints the facts both skills use. If you already have a skill with
  one of these names, claude-db keeps yours and says so.
- **`claude-db --version` and `-v`.**
- **`doctor` shows which `claude` it found and where from**, for example `from saved path`. With no
  `claude` it says so and how to fix it. `doctor --deep` also makes one small real Haiku call. `doctor` lists
  the installed skills.
- **`status` warns when chats have waited over a day** and no fact-making call was tried.

### Changed

- **`distill --backfill` shows progress.** It says how many chats are waiting, shows a spinner on a terminal,
  prints one line per finished chat, and ends with the reason if it stops. A pipe or a file gets plain lines.
- **A session start shows the newest handoff** with its done, open and next lines.
- **`status` and `projects` count notes saved by another clone** of the same repository as this project's.
  A fact saved by two clones is shown once.

### Fixed

- On macOS, a `claude` found by name only could be saved as the useless path `claude`. A bare name is now
  left to the `PATH` search.

## 0.10.3

### Fixed

- **Picks and facts can now find Claude when `claude` is not on `PATH`.** Both call
  Claude through its binary. Claude Code does not pass that path to its hooks, so
  on a machine where `claude` is not on `PATH`, for example when Claude Code runs
  inside an editor, every call failed with `claude was not found`, and the feature
  paused. Each hook now looks up the Claude process that started it and saves
  its path in `~/.claude-memory/claude-binary`. Background jobs and commands run
  in a terminal use that path when `CLAUDE_CODE_EXECPATH` is not set. A saved path
  that no longer exists, for example after an editor update, is replaced by the
  next hook run. Linux and macOS only.

## 0.10.2

### Changed

- **A failed Haiku call now says why, and pauses grow instead of staying fixed.**
  `status`, `pick` and `distill` print the reason, for example `paused until
  ... after a failed call: exited with code 1: error: not logged in`, or `timed
  out after 30 s`, or `claude was not found`. Before, they only said a call
  failed, and the cause could not be found. The first failure pauses the
  feature for an hour, a second in a row for six hours, and later ones for a
  day; a working call resets it. Facts used to lose a whole day to one
  failure. The command line, which holds the prompt, is never part of the
  reason.

## 0.10.1

### Fixed

- **A second claude-db process no longer fails with `database is locked`.** The
  SQLite database was opened with no wait time, so a hook that started while a
  background job was writing (the clean-up or repair that runs after an update)
  failed at once, and that session started without its memory block. The
  connection now waits up to 3 seconds for the lock, which is under the 5 second
  limit of the shortest hook. It showed up as one flaky macOS test after 0.10.0
  was merged. SQLite only: Postgres and Mongo manage their own connections.

## 0.10.0

### Changed

- **Claude Haiku picks the memory shown with a prompt.** Search finds the ten
  closest memories from other chats. If one shares two content words with the
  prompt, Haiku reads them with the prompt and the end of Claude's previous
  reply, and picks at most two, each with one sentence it must copy from the
  memory; the code checks the sentence is there. The pick runs in the
  background and reaches Claude with its first tool call, so typing is never
  held up. Each line reads `- Oct 1: asked "<earlier question>": <copied
  sentence> (id)`. Replaying the same 300 real prompts with old and new side by
  side: 61% to 65% of shown memories judged useful on the final run of the
  shipped code (70% on the labels the picks were studied with) against 23%, and
  memory on 30% of prompts instead of 56%. Nothing from the current chat is
  shown back to it.

- **At most 150 picks a day.** A failed call pauses picking for an hour.
  Without Haiku (off, over the limit, or paused) only a strong word match is
  shown: the closest memory, if it shares four content words with the prompt.
  `claude-db pick [on|off]` turns it off or shows today's count, and `status`
  reports it. Saved configs still on earlier defaults (`promptResults: 4`,
  `minOverlap: 1`, or the 0.9 `promptResults: 3`) move to two memories; values
  you changed are kept.

- **Prompts nobody typed get no memory.** Subagent reports, task
  notifications, slash commands and local command output matched on noise,
  useful once in eleven. Image paths are stripped before searching, since their
  path words matched other image prompts and nothing else.

- **The recall cost is measured, not assumed.** `bench:ab` priced recall with
  a fixed 180 tokens. It now replays real chats through the prompt hook
  (`--recall-from <project>`) and runs this build rather than whatever
  `claude-db` is on `PATH`, with Haiku picking as it ships (`--no-pick` for
  words only). Measured on 300 prompts: ~20 tokens a prompt, with nothing
  injected on 69% of them, so one lookup pays for 34 prompts of recall.

  The old figures used the assumed 180 tokens a prompt. Recall now costs about
  a ninth of that, and one lookup saves 685 tokens (1,338 by hand against 653
  with it) instead of 597 (1,115 against 518):

  | A session of | Recall cost, before | Recall cost, now | Lookups to break even, before | Lookups to break even, now |
  | ------------ | ------------------: | ---------------: | ----------------------------: | -------------------------: |
  | 1 prompt     |                 180 |               20 |                           0.3 |                        0.0 |
  | 5 prompts    |                 900 |              101 |                           1.5 |                        0.1 |
  | 10 prompts   |               1,800 |              202 |                           3.0 |                        0.3 |
  | 20 prompts   |               3,600 |              405 |                           6.0 |                        0.6 |
  | 60 prompts   |              10,800 |            1,214 |                          18.1 |                        1.8 |

### Added

- **Chats become facts.** When a chat ends, one Claude Haiku call reads its
  saved rows and the facts already known, and writes back short rules,
  decisions with their reasons, dead ends, to-dos and lasting facts. Each has a
  stable key, so a later chat updates it in place, and Haiku retires a fact the
  chat shows is no longer true. The start of a chat shows them as about you,
  this project, and where you stopped (`- Decided (Oct 5): ...`), and `search`
  finds them. Above a prompt, picks come from earlier chats: offered to Haiku,
  facts were useful 60% of the time against 69% for chat rows. On by default,
  through your own Claude
  Code login, in the background: at most 30 calls a day, a day's pause after a
  failed call, a long chat read in windows of about 40,000 characters, and
  older chats from the last 90 days turned into facts newest first.
  `claude-db distill [on|off]` turns it off or shows what it has done, and the
  first session after updating says so once.

- **Only a rule follows you everywhere.** A rule about how you work is filed
  under your git email and recalled in every project, and never reaches a
  teammate on a shared database. Everything else stays in its project, whatever
  scope the model asked for: on a real database it filed career details as
  facts about the user.

- **Claude Code's own memory files are imported as facts,** at no AI cost, kept
  current as the files change and retired when one is deleted. On the machine
  where Claude already reads them they are not repeated.

- **A setup guide,** `docs/setup-guide.md`, ships with the package: requirements,
  install, how to check it works, how to give a fresh install a head start, the
  habits and settings that change results most, what each Haiku feature sends
  and costs, teams, upkeep and troubleshooting.

- **Existing installs get the new tool-call hook on their own.** The session
  start refresh that already kept the skill and instructions current now also
  adds missing claude-db hooks, only in settings files that already point at
  the same copy of claude-db. No reinstall is needed after updating.

- **`status` reports facts and how many chats are still waiting.**

- **`/compact` no longer loses the chat's own work.** The start hook sees
  `source: compact`, saves the latest turns, and puts back what the chat decided
  and left uncommitted under "Earlier in this chat". What the chat had been
  shown before is forgotten, since compaction just dropped it.

- **MCP server instructions.** A short note on what `<memory>` lines are and
  when to search, which Claude Code adds to the system prompt for global and
  project installs alike.

- **`npm run bench:inject`** replays a project's prompts in time order through
  the hook's own code and reports how many got memory, how much came from the
  same chat, the cost per prompt, and with `--judge` how much was useful, as a
  range over two Haiku passes.

### Development

- **ESLint with type-aware rules, knip, c8, publint and arethetypeswrong.**
  `npm run lint` runs the house rules and ESLint, `npm run knip` finds unused
  code and packages, `npm run coverage` measures the suite, and
  `npm run check:package` checks the packed tarball and its types. CI runs all
  of them, and CodeQL scans every pull request. Fixing what they found removed
  about a hundred unused imports, typed JSON that was `any`, and kept the cause
  on rethrown errors.

- **Test fixtures cannot hold real secrets or personal paths, and the isolated
  test scripts cannot touch your real home.** `npm run lint` now also runs
  `check:fixtures`, which fails on token-like strings, known key prefixes and
  personal home paths in tracked files. `npm run check:fixtures -- --local`
  also compares docs and tests with your own saved memory and Claude Code
  chats and lists any six-word run they share, so private text is caught
  before a push. The scripts under `scripts/unit/isolated` now refuse to run
  unless `runIsolated` started them in a temporary home: run by hand, they
  used the real home and database.

- **The plan, the results and every finding from this work are in one document,**
  `docs/memory-improvements.md`, dated 2026-10-06.

- **The MCP tools, the end-of-chat hook and the CLI are tested end to end,**
  through the real server, hook and binary in a temporary home: install,
  status, doctor, uninstall, remember, search, forget, export, import, reset,
  prune, stats, projects, flush, view, pick and use.

- **`npm audit` is clean.** Five advisories in packages the MCP SDK pulls in
  were patched within their existing ranges.

### Fixed

- **The usefulness judge in `bench:inject` was close to chance.** It graded 20
  items from different prompts per call and answered by position, so one slip
  shifted every answer after it; its two passes agreed at kappa 0.14. It now
  grades one prompt per call, labels every candidate by id without knowing
  which were shown, sees the end of the previous reply, uses Sonnet by default,
  and prints the agreement (kappa 0.80 on 2,521 pairs). Usefulness figures in
  this release were re-measured with it.

- **Secrets written as `NAME=value` are redacted, including in memory already
  saved.** Redaction caught a value after a name like `token` or `password`
  only in quotes, so a pasted `GITHUB_TOKEN=...` or `DATABASE_PASSWORD=...` was
  stored as typed. Unquoted values are now redacted too, when they have a
  letter and are 8 or more characters, so `MAX_TOKENS=4096` is left alone. The
  same redaction runs on memory text sent to Haiku and on every line shown with
  a prompt. Memory saved earlier is cleaned once, in the background, on the
  first session after updating, for each database; a cleaned chat summary is
  marked newer so `sync` carries it. `claude-db redact` runs the same clean-up
  on demand.

- **The real minimum is Node 22.16, and it is now enforced.** claude-db said
  22.5, and its install check let 22.5 through, but `node:sqlite` needs a flag
  before 22.13 and has no full-text search (FTS5) before 22.16, so the default
  database failed on every version below 22.16. Checked on real Node 22.5.1,
  22.12, 22.13, 22.15 and 22.16 binaries. The install check, `engines`, the docs
  and CI now say 22.16, CI tests 22.16 itself, and an older Node now gets a
  plain message instead of `no such module: fts5`.

- **`install --project` warns about `.mcp.json` when there is no `.gitignore`.**
  It stayed quiet exactly when nothing kept the file out of a commit.

- **The driver install command is right for a global install.** The error and
  four docs said `npm install pg` or `npm install mongodb`, which a globally
  installed claude-db does not see. They now say `npm install -g pg` and
  `npm install -g mongodb`, checked against a packed copy installed into a
  throwaway prefix. The install page also named the wrong hooks and skill path.

- **`claude-db view` no longer crashes when loading fails.** It sent the
  success header before loading the data, so a failure tried to send a second
  header and the unhandled rejection stopped the viewer. It now builds the whole
  response first.

- **A deleted source could still ship as compiled output.** The build never
  cleared `dist/`, so a file removed from `src/` stayed in the package. The
  build now removes compiled files whose source is gone.

- **Two store tests passed without testing anything.** `createStore` was never
  imported, so the scheme routing checks caught their own `ReferenceError` and
  passed. They now import it, and the unknown-scheme check requires the real
  message.

- **`npm run lint` checks new files too,** not only files git already tracks.

- **`sync` now keeps the newer chat summary.** Chats record when their summary
  was written, so a summary rebuilt on one side, or cleared on purpose, wins over
  an older copy, and a chat already turned into facts is marked so on both
  sides.

- **The privacy notes were out of date.** They said nothing leaves your machine
  and that a configured database is the only network traffic; the daily update
  check already contacted the npm registry. They now list every outside call and
  how to turn each one off.

- **VS Code's notes about the open file no longer count as part of a prompt.**

- **A pasted image cost the user's own words.** Claude Code stores an image, a
  skill's instructions and a subagent report as separate hidden messages after
  the typed one, and capture started a new turn at each. The work was filed
  under `Asked: [Image: source: ...]` and the request itself was dropped: 141 of
  551 rows in one real database. Hidden messages and task notifications no
  longer start a turn, saved text has image paths removed and slash commands
  read as `/name args`, and ids still come from the raw prompt so re-ingesting
  updates rows in place.

- **Memory saved under the old rules is repaired once, in the background.** The
  first session after updating runs `claude-db flush --repair`: every chat that
  already has memory and whose transcript is still on disk is re-saved, and rows
  it no longer produces are marked `replaced`. They stay in the database, and in
  export and sync, but leave search, the timeline, `view` and `stats`. On the
  database above: 140 rows replaced, 109 lost requests recovered, nothing else
  touched. Chats Claude Code has already deleted keep their rows as they are.

- **`sync` carries status across.** It only copied rows the other side lacked,
  so work closed or replaced on one machine stayed open on the other. Status now
  moves forward on both sides, open to done to replaced, never back.

- **AI summaries never ran in VS Code,** which does not put `claude` on `PATH`.
  Headless calls now use the running binary first. They also waited 3 seconds
  for stdin on every call (8.5s down to 5.1s), and were saved as chats that
  showed up in `/resume`; both are fixed, with a retry for older CLIs that do
  not know `--no-session-persistence`.

- **`fatal: not a git repository` leaked from the hooks** in a folder that is
  not a git repo.

- **Code blocks on the docs site showed a white scrollbar in dark mode.** The
  page never told the browser its colour scheme, so wide code blocks, the home
  demo and the command boxes drew the default light scrollbar over a dark
  surface. The page now sets `color-scheme` for both themes, so the table and
  sidebar scrollbars follow the theme too, and those three dark surfaces use a
  thin scrollbar that matches them.

## 0.9.1

### Fixed

- **Commands printed database passwords in plain output.**
  ([#21](https://github.com/Avijit07x/claude-db/pull/21))
  `status`, `doctor`, `install`, `projects` and `reset` interpolated
  `config.database` verbatim, and `view --export` wrote it into the generated
  HTML, so a hosted Postgres or Mongo URL showed its password on screen and in
  any file or bug report built from that output. SECURITY.md already stated
  that these credentials are masked in command output; six call sites were not.
  They now go through the existing `redact()`, as `use` already did, which
  leaves the host readable and a SQLite path untouched. A new lint rule,
  `no-raw-database-url`, fails the build on any future interpolation of
  `config.database` without it.

## 0.9.0

A correctness release. Everything below was found by reviewing the whole
codebase rather than reported, so most of it had been failing quietly.

**Stored graphs rebuild on the first scan after upgrading.** Extraction and
edge ids both changed, so `SCAN_VERSION` is bumped and the old rows are
discarded rather than left to disagree with the new ones.

### Fixed

- **`claude-db merge` could permanently delete observations.** `list()` ordered
  by `created_at` alone while `after` was a strict `>`, so any row sharing a
  timestamp with a batch boundary was stepped over by every caller that pages
  through the store. `merge` copies page by page and then removes the source
  project, deleting exactly the rows its own loop had skipped. Git-seeded
  observations take the commit date, which has one-second resolution, so ties
  are routine. Paging is now a keyset walk over `(created_at, id)`.
  `export` and `sync` were dropping the same rows without deleting them.

- **A session's last turn was lost when the prompt was still being written.**
  The flush cursor advanced to the raw end of the transcript even when the file
  ended mid-line, so the next read began inside the JSON, the entry was dropped,
  and the prompt with all its work never appeared again. The cursor now stops at
  the last complete line.

- **`find_usages` hid the real caller of any method.** Inbound edges were
  matched on the destination name, but a member call is stored under its
  qualified name, so the actual `repo.save()` caller was fetched and then
  discarded, leaving only the class that declares it.

- **A repeated name in one file pointed its edge at the wrong declaration.**
  0.8.5 gave each declaration its own id, but the resolver still matched by
  name and took the first one in the file, so the second `run()` got an edge to
  the first, stamped at the confidence tier that means "read from the syntax".

- **`implements` never produced an edge, and neither did `extends` in `.js` or
  `.jsx`.** Those rules capture a whole clause, whose text includes the keyword,
  and the whitespace guard dropped it.

- **An incremental `scan` broke every cross-file edge it touched**, rewriting it
  with no destination at full confidence, until someone ran `--force`.

- **Two edges on one line could overwrite each other**, because the edge id
  ignored the relation and the call it came from. `trim(value.trim())` lost the
  direct call entirely.

- **A file over 1 MB or containing a NUL made the graph reparse the whole repo
  forever**, and kept its stale symbols indefinitely.

- **A standing rule stopped being injected** once a project had more than 100
  preferences, and `view` showed months-old rows as the current state past 500
  observations. Both asked for the oldest N and sorted afterwards.

- **Committed work was announced as "not committed yet".** Landed work was
  closed before the new rows were inserted, so a session's final turn was always
  left open. Renamed files were also mis-parsed out of `git status`, closing
  work whose rename had not landed.

- **A memory dropped by the prompt budget was suppressed for the rest of the
  session**, having been marked as shown without being rendered.

- **An unclosed `<private>` tag was not redacted**, so a pasted credential was
  stored and injected back into context. The README promises it is stripped.

- **The grep hook ignored `grep --recursive <symbol>`**, because its
  invert-flag guard also matched `--recursive` and `--devices`.

- **`export` and `import` carried no sessions**, so a restored database reported
  "none yet for this project" against a full memory. One truncated line also
  aborted `import` after earlier batches had committed, with no report of what
  had landed.

- **Postgres and Mongo diverged from SQLite in four places**: Mongo read a
  zero-row timeline request as unlimited, scored Atlas vector hits on a
  different scale so the relevance floor passed everything, and moved a
  session's start time to when it ended; Postgres kept a stale vector when a row
  was re-inserted without one, and could leave keyword search permanently broken
  if it crashed while rebuilding the `tsv` column.

- **`usages --mode path X --target Y` searched for a target named `--target`.**

### Added

- `ListFilter` takes `newest` and `afterId`; `EdgeFilter` takes `dstName`;
  stores expose `sessionProjects()`.

## 0.8.5

### Added

- **Using a type now produces a graph edge.**
  ([#19](https://github.com/Avijit07x/claude-db/issues/19))
  A type in argument, return, annotation or type-argument position matched no
  rule, so all 985 interfaces and type aliases on one 214k-line repo had zero
  inbound edges and `find_usages` reported every one of them as unused.
  `type_identifier` is now a reference rule. Matching it directly would also
  hit declaration sites and emit a self-edge for each, so `ReferenceRule` takes
  an optional `excludeParents`, and the rule skips the seven parents that mean
  a type is being declared rather than used. Measured on this repo: 2,387
  reference edges and zero self-edges. This completes the second half of the
  issue; rendering a component shipped in 0.8.4.

### Fixed

- **Two declarations sharing a name and kind in one file collapsed into one
  symbol.** ([#18](https://github.com/Avijit07x/claude-db/issues/18))
  `symbolId` hashed project, file, name and kind with nothing positional, so
  any two functions in a file that each declared `const total` produced a
  single symbol and one of them was lost. On claude-db's own source that was 89
  colliding groups and 115 symbols never stored. The id now carries the
  occurrence index of the name within its file. The first occurrence keeps the
  id it always had, so existing graphs do not churn; only the second and later
  duplicates gain new ids. `SCAN_VERSION` is bumped so stored graphs rebuild.

## 0.8.4

### Fixed

- **Postgres: `scan` issued one round-trip per symbol and per edge, making it
  unusable against a hosted database.**
  ([#16](https://github.com/Avijit07x/claude-db/issues/16))
  `upsertGraph` looped over `scan.symbols`, `scan.edges` and `scan.files`, and
  awaited a separate `INSERT` for each row. Parsing a 639-file React Native repo
  takes 1.5s and produces 50,353 rows; against a Neon instance with a 100ms
  round-trip that is 84 minutes of pure network wait, and the scan never
  completed. Rows are now written 500 per statement, which takes the same repo
  to 20s end to end. SQLite used a prepared statement and MongoDB used
  `bulkWrite` already; only Postgres wrote row by row.
- **Postgres: changing embedding dimensions permanently disabled vector search,
  and `reembed` could not repair it.**
  ([#14](https://github.com/Avijit07x/claude-db/issues/14))
  Installing `@xenova/transformers`, which `doctor` recommends, moves `auto`
  from the 256d builtin embedder to 384d MiniLM. `ensureVectorColumn` only ever
  created the `embedding` column, never widened an existing one, so every write
  was rejected for width and `searchVector` returned nothing on every query.
  Rows were still stamped with the new `embedder`, and `reembed` skipped any row
  whose label already matched, so the corpus could not recover: on one 455-row
  database, 291 rows kept stale 256d vectors, 164 had none, and search silently
  ran keyword-only for weeks. `reembed` now rebuilds the column at the new width
  and re-embeds every row, `embedder` is only written when the vector is stored,
  and rows missing a vector are treated as stale. The Postgres adapter also
  hydrates `embedding` on read, as SQLite and MongoDB already did.

### Added

- **Rendering a component in `.tsx` now produces a graph edge.**
  ([#19](https://github.com/Avijit07x/claude-db/issues/19))
  The TSX spec was TypeScript with a different label, and JSX has no rule, so
  `<Card />` matched nothing: a presentational component had no inbound edges at
  all and `find_usages` reported it as unused. `jsx_opening_element` and
  `jsx_self_closing_element` are now reference rules, filtered to capitalised
  names via a new optional `namePattern` on `ReferenceRule` so host elements
  like `div` and `span` are not mistaken for components. The same rules apply to
  `.jsx`, which resolves to the JavaScript spec. On a 639-file React
  Native repo this adds 7,904 edges, 3,477 of them resolving to a symbol in the
  repo, for 0.2s of extra parse time.

## 0.8.3

### Fixed

- **No transcripts were found for a project whose path contained an underscore,
  a space or any non-ASCII character.**
  ([#13](https://github.com/Avijit07x/claude-db/issues/13))
  The transcript directory name was built by replacing only `/` and `.` with
  `-`, but Claude Code replaces every non-alphanumeric character. A project at
  `/home/f/work/epiclin_2` was looked up under `-home-f-work-epiclin_2` while
  its transcripts sat in `-home-f-work-epiclin-2`, so `flush`, `adoption` and
  `setup` all reported nothing to ingest. The name is now derived the same way
  Claude Code writes it, one dash per non-alphanumeric character, which also
  covers paths with spaces, `@`, `~` or accented characters.

## 0.8.2

### Fixed

- **Hooks failed on Windows with MODULE_NOT_FOUND.** Hook commands were written
  with backslash paths, but Claude Code runs them through bash whenever Git Bash
  is present, and there a backslash is an escape character: an unquoted
  `C:\Users\...\hooks\session-end.js` collapses to
  `C:UsersAppData...hookssession-end.js`, which Node then resolves against the
  project directory. Every hook failed. Paths are now written with forward
  slashes, which Node accepts on Windows and bash leaves alone. The MCP server
  was never affected, because its path is passed as an argument rather than
  inside a command string. Reported and fixed by @bspangler21 (#10, #12).

- **`status` claimed claude-db was not installed on Windows**, and session start
  never found the MCP server there. Both compared a path built with the
  platform separator against a file that stores it differently — with forward
  slashes now, and JSON-escaped backslashes before that — so the comparison
  could not match. Path comparisons are now separator-insensitive.

- **The temporary-install guard did not work on Windows.** It split the install
  path on forward slashes to look for `_npx`, so on a backslash path it found
  nothing and let an install proceed from a directory that npx would delete.

## 0.8.1

### Fixed

- **A wrong session summary could not be corrected, and kept teaching itself.**
  Summaries are injected at every session start, but nothing could delete one:
  the upsert coalesces a null summary to the existing value, so a summary was
  write-once in practice. One carrying a false claim was therefore re-injected
  into every new session, restated as fact, and captured back as fresh
  observations that outranked the correction — memory records what was said,
  not what is true, so a wrong statement gains credibility by being repeated.
  `claude-db forget --session <id>` now clears one, on all three backends,
  after which it stops being served. Clearing reports whether anything actually
  changed, so the adapters agree rather than SQLite and Postgres counting a
  matched row where MongoDB counted a change.

- **Scripted sessions are no longer captured by default.** A headless run —
  a test harness, a cron job, anything driving `claude -p` — writes memory that
  looks like your work but is not, and a fabricated test fixture becoming
  project knowledge is exactly how the summary above was poisoned. Claude Code
  identifies those sessions as `sdk-cli`, and they are now skipped.
  `capture.scripted: true` captures them anyway, for anyone whose real work
  runs through the SDK.

  Detection has one blind spot worth stating: a `claude -p` spawned from inside
  another Claude session inherits the parent's entrypoint and is
  indistinguishable from it. `CLAUDE_DB_CAPTURE=off` covers that case and any
  other session that should stay unrecorded, while leaving recall working.

## 0.8.0

### Added

- **Every language now reaches the code graph.** Ruby is parsed properly, which
  closes the gap a Rails user reported: `scan` skipped `.rb` files entirely, so
  `usages` could not answer anything about a Rails codebase. Beyond that, 29
  more languages — Java, C, C++, C#, Objective-C, Swift, Kotlin, Scala, PHP,
  Perl, Lua, R, Julia, Dart, Elixir, Erlang, Clojure, Haskell, OCaml, F#,
  Groovy, shell, PowerShell, SQL, Zig, Nim, Crystal, Solidity and Vala — are
  read by a shared table of declaration patterns. That tier finds classes,
  modules, functions and methods, matches references by name, and tags every
  edge it produces `INFERRED`. A reference matching no declaration anywhere in
  the repository produces no edge at all rather than a guess. It is less
  precise than a real parse deliberately: the alternative for those languages
  was nothing. Measured against ast-grep on this repository's TypeScript, the
  pattern tier recovers 29% of symbols, which is why the seven parsed
  languages keep their grammars.

- **`claude-db view` shows your memory in the browser.** A local page with the
  memory stream, standing rules, recent sessions and live search. The server
  runs only while the page is open and stops with Ctrl+C — no daemon, no
  background process, nothing added to the install. `--export <file>` writes a
  standalone HTML snapshot instead.

- **Session start offers `claude-db scan`** when a project has no code graph
  yet, since `find_usages` and the symbol-grep hook are inert until it has run
  and nothing said so.

- **Opt-in AI session summaries.** `capture.summarize: "on"` in
  `~/.claude-memory/config.json` writes the end-of-session summary with your
  own Claude Code CLI — no API key, no new dependency — and stores it prefixed
  with `AI: ` so it is distinguishable from extracted text. It runs Opus at low
  effort, which measured faster than the smaller models on this one-shot task
  because nothing here needs reasoning; `capture.summarizeModel` accepts
  `sonnet` or `haiku` instead. Default is `off`: capture stays deterministic
  and free unless you ask otherwise, and any failure, timeout, refusal or
  missing CLI silently keeps the deterministic summary.

- **House-rule linting.** `npm run lint` enforces what this codebase actually
  requires and no general linter knows about: no comments in `src`, no `any`,
  relative imports ending in `.js`, no leftover TODO markers, files under 250
  lines, and no `console.log` in hooks, whose stdout is a protocol. It has no
  dependencies. CI now runs it alongside a formatting check, which was never
  enforced before.

### Changed

- **Injected memory has to be relevant.** Search always returned its top
  matches, so a prompt with no real match still got memory pasted above it —
  measured at one useful injection in nine. Entries must now share at least
  one content word with the prompt, which drops 16% of injections on a replay
  of real sessions while keeping every match a person would call related.
  Tunable with `inject.minOverlap`, `0` to switch it off. The fused search
  score could not be used for this: rank fusion discards magnitude by design.

- **`decision` no longer means everything.** It covered 57% of stored
  observations, which makes filtering by it pointless. Instrumenting the
  classifier showed the cause was not user language but the assistant's own
  narration — "verify rather than guess" — with `rather than` alone firing on
  130 of 184 decisions. Comparative phrases now only count in the user's
  prompt; committed language like "chose" or "trade-off" still counts
  anywhere. Measured on 321 real observations: 57% to 36%, with no true
  decision reclassified. A rule buried in a long pasted prompt is also no
  longer filed as a preference. Run `claude-db flush` to reclassify existing
  memory in place.

- **Both injections state their cost**, ending with an approximate token
  count, so the standing price of recall is visible rather than assumed.

- **`status` prints when this project was last worked in** next to when memory
  last recorded something. Capture failing silently is the failure mode this
  project keeps hitting; two dates side by side make it obvious.

- **`doctor` checks the wiring itself** — duplicate hook registrations and
  hooks pointing at an install that no longer exists — and says when search is
  running on the built-in embedder, with the two commands that upgrade it.
  `install` reports the same thing, so the better option is discoverable at
  the moment it is easiest to act on.

### Fixed

- **Inherited symbols were mangled for every language.** A superclass arrived
  wrapped in its own syntax, so Python recorded a class named `(Base)` and no
  `extends` edge resolved. Ruby exposed it; the fix is shared.

- **Method names ending in `?` or `!`** are now valid symbols, which Ruby needs
  and no other language minds.

- **AI summaries could be killed at the finish line.** The model call's timeout
  matched the harness hook timeout exactly, so a slow one was terminated at the
  moment it would have completed, wasting the call. It now runs with headroom.
  Found before release; the feature ships opt-in either way.

- **`prettier --check` failed on committed code**, and nothing noticed because
  CI never ran it. Fixed, and now enforced.

## 0.7.0

### Changed

- **The usages hook now directs instead of offering.** Replaying 1,871 Bash
  commands from real transcripts showed the additive wording ("the grep below
  still runs") produced 0% unprompted tool adoption — the graph answer arrived
  and was ignored. The hook now names the grepped symbol and instructs the
  agent to use `find_usages`, with the graph answer still inline so the
  instruction is self-justifying.

- **Plain lowercase words count as symbols when the graph holds a real
  declaration.** The symbol filter only matched camelCase, PascalCase and
  snake_case, so single-word names — `search`, `forget`, `timeline`, exactly
  the vocabulary a project's public surface tends to use — could never fire
  the hook. Words of four or more characters now qualify, gated on resolving
  to a declared function, method or class rather than a local `const`, so
  greps for `value` or `result` stay silent. Measured on the replay corpus:
  +9 fires, no regressions.

- **`git grep` and `rg` count as searching the tree.** Both are recursive by
  default, but the hook required a `-r` flag or a path argument, so every
  `git grep <symbol>` and bare `rg <symbol>` passed unseen. A piped `rg` is
  still treated as output filtering. Space-separated flag values
  (`rg -t ts`, `grep -A 3`) no longer confuse pattern extraction.

- **A preference's title is now the rule itself.** Titles were built from
  the assistant's reasoning, so a turn that stated a standing rule while work
  was in flight could be filed as a preference titled "140 checks pass" —
  junk in the new session-start index. Preference titles now come from the
  user's own words.

- **The installed instructions speak in the first person.** "This project has
  persistent memory" reads as someone else's feature; "you have persistent
  memory of this project" reads as the model's own recall. The installed
  block now uses the second framing, matching how the model treats memory it
  actually uses. Already-installed projects pick the new text up automatically
  at the next session start.

### Added

- **Session start injects a standing-rules index.** The model uses whatever is
  already in its context and skips what costs a call, so memory it cannot see
  is memory it does not use. The startup injection now lists the most recent
  preference observations — one line each, with the id to expand via
  `get_observations` — so recalling a standing rule becomes expanding a line
  already on screen instead of discovering whether one exists. Rules recorded
  explicitly with `remember` list ahead of auto-classified ones.

- **Symbol greps are blocked by default, with the graph answer in the deny
  reason.** A blind A/B on a real task showed the block outperforms the
  nudge: the agent pivots to `find_usages` immediately, loses no turn — the
  answer it needed rides in the deny reason — and non-symbol greps pass
  through untouched. `CLAUDE_DB_USAGES_HOOK=directive` keeps the softer
  inject-only mode; `off` disables the hook entirely.

- **`claude-db adoption` measures whether any of this works.** It reads the
  project's transcripts and reports Bash commands vs greps vs hook fires vs
  memory tool calls — the grep-to-memory ratio that motivated this release,
  reproducible on any project with one command.

### Fixed

- **`claude-db install` stacked duplicate hooks whenever the install path
  changed.** Registration deduped by exact command string, so reinstalling
  from a new location — a repo build vs the global install, or any node
  upgrade under nvm moving the global path — appended a second registration
  with the same matcher: two node processes and two database opens on every
  Bash call. Install now replaces its own hook entries by file name wherever
  they point, and uninstall removes them from any path, not just the one it
  is run from.

- **The graph could not answer for the MCP tool names themselves.**
  `find_usages("forget")` returned nothing: tool names existed only as string
  literals with anonymous handlers, so there was no declaration to index.
  Handlers are now named functions matching their tools (`search`, `forget`,
  `timeline`, `remember`, `get_observations`, `find_usages`), so the graph
  answers questions about the project's own public surface.

## 0.6.0

### Fixed

- **`scan` served a stale graph after every upgrade.** The scan cache keyed on
  file content hash alone, so when an extractor changed, users' files did not —
  and `scan` reported `N unchanged, 0 parsed` while continuing to serve edges
  built by the previous extractor. Fixes shipped in 0.5.3 never reached anyone
  who upgraded; only `scan --force` surfaced them, and nothing told you to run
  it. The cache key now mixes in a `SCAN_VERSION` and a fingerprint of the
  language rules, so an upgrade reparses once, automatically, and a rule edit
  invalidates the cache without anyone remembering to bump a constant.
  Verified against a cache written by the old extractor: 240 files skipped
  before, 204 reparsed after, and an unchanged file is still skipped on the
  next scan.

- **One common word in a query returned the whole corpus.** SQLite keyword
  search ORs every token, so `"quantum entanglement recipes for sourdough"`
  matched 30 rows on the strength of `for` alone, and an all-stopword query
  matched everything. Postgres and Mongo were never affected — `plainto_tsquery`
  and Mongo's `$text` strip stopwords already — so SQLite, the default backend,
  was the only one exposed. Stopwords are now removed before the query is built,
  and a query with no content words returns nothing instead of the corpus. The
  filtering lives in `src/search`, not the adapter, so every backend behaves the
  same. Note this could not be fixed after ranking: RRF discards score magnitude
  by design, so the fused score is not a relevance measure and cannot be
  thresholded.

- **`get_observations` answered with an empty string.** An id that resolved to
  nothing produced no output at all rather than saying so, which reads as a
  broken tool. It now names the ids that did not resolve, and a partial batch
  appends which ones were missing instead of silently dropping them.

- **`timeline` could not tell a bad id from a quiet session.** Both produced
  `No matching observations.`; the two now read differently.

### Added

- **A `PreToolUse` hook that answers symbol searches from the code graph.**
  When a shell `grep` or the Grep tool searches for something shaped like a code
  symbol, the hook runs the graph lookup and returns the definition and every
  reference alongside the search — the grep still runs, so nothing is blocked and
  no second call is needed. It stays silent for plain text, piped output
  filtering, `-v`, regexes, lowercase words, and any project with no graph
  scanned. `CLAUDE_DB_USAGES_HOOK=off` disables it. Registered by `install` and
  removed by `uninstall` like the other hooks.

- **`find_usages` suggests near names on a miss.** A miss used to end at
  `No usages of that symbol found`, which is where people give up and go back to
  grep. `embedObservation` now suggests `embedObservations`, `find_symbols`
  suggests `findSymbols`, and a name with no near match still suggests nothing
  rather than something incidental.

### Changed

- **Tool descriptions now say when to reach for the tool.** `search`, `timeline`
  and `get_observations` opened with `Layer 1/2/3`, an internal concept that
  never stated a trigger, and `find_usages` opened by describing itself as a live
  `git grep`. They now lead with the condition that should make you call them,
  and `search` explains what to try when nothing matches.

- **`src/mcp/server.ts` split 303 lines into one module per tool group.**
  `server.ts` is 37 lines of bootstrap; the tools live in `src/mcp/tools/`. The
  tool logic is importable and unit-testable for the first time — previously
  anything in `server.ts` self-started a stdio transport on import.

## 0.5.4

### Fixed

- **`reembed` could exhaust memory on a large database.** ([#7](https://github.com/Avijit07x/claude-db/issues/7))
  Embedding walked the store 500 rows at a time and handed all 500 to a single
  `embedder.embed()` call, which became one forward pass over 500 sequences in
  the local model. Peak memory was set by that batch, so a database whose rows
  were long enough went to swap and never came back. Embedding is now chunked by
  `embeddings.batchSize`, so peak memory is a property of the chunk rather than
  of the database: re-embedding 1,400 observations holds ~0.8 GB and takes the
  same time per row as re-embedding 128. The chunking lives in
  `embedObservations`, the one call every path routes through, so `flush`,
  `seed` and `manual` capture are bounded by the same change — `seed` had the
  identical ceiling and would have hit it on a large enough repo.

### Added

- **`embeddings.batchSize`, default 8.** Measured on `all-MiniLM-L6-v2` with
  worst-case 512-token observations, peak RSS runs 0.8 GB at 8, 1.3 GB at 16,
  2.4 GB at 32 and 4.5 GB at 64 — while wall-clock stays flat from 1 to 8,
  because CPU inference is compute-bound and the token count is the same however
  it is grouped. Batching buys no speed here and only costs memory, so the
  default is deliberately small; lower it further if you are tight on RAM.

- **`reembed --project`.** `reembed` re-embedded every project on the machine
  with no way to narrow it. On a database holding several projects that is the
  difference between minutes and seconds, and the work skipped is work that
  never has to be bounded. Without the flag the behaviour is unchanged.

## 0.5.3

### Fixed

- **`timeline` could not accept the ids it was shown.** Every id that reaches a
  caller is shortened to 13 characters for display, and `get_observations`
  resolves those by prefix — but `timeline` matched exactly, in all three
  adapters, and its miss surfaced as the plausible "No matching observations."
  rather than an error. The tool had never worked over MCP. It now resolves the
  anchor the same way `get_observations` does; the smoke test that missed this
  fed it a full id straight from the store, the one input shape no real caller
  produces, and now feeds a short one.
- **`Class.method()` did not count as a reference to `Class`.** A member call
  produced edges to the method and to the qualified name, never to the object,
  so a class only ever built through a static factory looked unreferenced —
  including every store backend in this project, where `SqliteStore.create(uri)`
  is the sole construction site. A blast-radius check would have reported one
  caller (itself) and a rename on that basis breaks the store factory.
- **Callers inside anonymous functions were named after a nearby variable.**
  `const ctx = await createContext()` attributed the call to `ctx`, and
  `const result = await flushSession(...)` to `result` — assignment targets, not
  callers, and every hook entry point in this codebase is an anonymous callback.
  A variable declared on the line making the call is no longer treated as the
  enclosing scope; those sites now name the file, which is at least true.
- **One call was reported as two edges, and destructuring patterns as symbols.**
  `ctx.store.insertObservations()` appeared once qualified and once bare, and
  `const { turns, nextOffset } = ...` stored the pattern text as a symbol name.
  The two edges are now merged into one, keeping the qualified name for reading
  and the resolved target for traversal — the qualified edge resolves to nothing
  on its own, so dropping the bare one instead would have severed the only
  working link.

### Changed

- **Stopped pre-expanding a full observation body on every prompt.** The
  per-prompt block pasted in the top hit's entire body, up to 900 characters,
  before anything had asked for it — layer 3 of a three-layer disclosure design,
  paid unconditionally for a roughly 1-in-9 chance of being used. `expandTop`
  now defaults to `0`, and the index line carries the matched snippet instead,
  which is capped at 110 characters and shows *why* a result matched. Measured
  across four real prompts, the block goes from ~1,560 to ~520 characters, a 67%
  cut, and still names the id to expand on demand. `promptMaxChars` rises 500 ->
  700 so the budget fits the four results `promptResults` asks for.

  Existing installs materialise every config value to disk, so a schema default
  alone would have reached nobody. A saved `inject` block still holding both old
  defaults exactly is now treated as untouched and picks up the new ones; anyone
  who tuned either value keeps what they set.
- **Stopped re-injecting what a session had already been shown.** Every prompt
  got a `<recalled-memory>` block from a fresh search, and because the best
  match for one prompt is usually the best match for the next, the same
  observations were pasted in over and over. Measured across 25 real sessions,
  **56% of everything injected was already in the conversation** — roughly 950
  wasted tokens per session. Each session now tracks which observations it has
  surfaced and skips them; when every match is already in context it injects
  nothing at all, which happened on 28% of prompts in the replay. Nothing is
  lost: the content was in the transcript either way.

## 0.5.2

### Fixed

- **A turn that answered a question was never stored.** Capture kept a turn only
  if it edited a file or ran a command, so an entire session spent explaining a
  design, weighing an approach, or answering "why is it like this" left nothing
  behind — the reasoning most worth recalling was the reasoning most reliably
  dropped. A turn with no files and no commands is now kept when the question
  was a real one and the answer reports something concrete. Re-reading this
  project's own transcripts recovers 66 observations that were silently
  discarded; `claude-db flush` backfills them, since ids are content-derived and
  a re-read rewrites rather than duplicates.
- **A compaction summary was read as your prompt.** When a session is compacted,
  Claude Code writes an 18,000-character recap into the transcript as a user
  entry. Capture treated it as a real prompt, so every turn after a compaction
  was filed under `Asked: This session is being continued from a previous
  conversation…` and that recap was indexed as if it were a memory. Those
  entries are now skipped by the flag the transcript already carries.
- **`scan` was missing from `claude-db --help`.** The command shipped in 0.5.0
  and worked, but nothing in the help text mentioned it, and the `usages` line
  still described the old grep-only behaviour with no sign of `--mode`.
- **Underscores were stripped out of titles.** Title generation treated `_` as
  markdown emphasis, so `find_usages` was stored as `findusages` and every other
  snake_case identifier was mangled. Snippets stopped doing this in 0.3.0;
  titles now match.

## 0.5.1

### Fixed

- **A turn that touched no files stayed open forever.** Work closes when every
  file it touched has been committed, but a turn that only ran commands has no
  files to land, so it could never close and sat in `status` and in the
  SessionStart injection permanently. Those turns are now recorded as already
  done, and a row with no outstanding files closes rather than being skipped.
  Found by reading the list on a clean tree: four entries, none of them real
  work

## 0.5.0

`find_usages` could only ever answer "where does this string appear". It could
not say *how* two things relate — a call, an import, an inherit — or trace how
one symbol reaches another, and it re-paid the full search cost on every
question.

### Added

- **A code graph, built by `claude-db scan`.** Every source file is parsed with
  ast-grep and stored as symbols plus the relationships between them. Parsing
  is local, deterministic and costs no tokens; a rescan re-parses only files
  whose contents changed, so it is seconds the first time and milliseconds
  after. TypeScript, TSX, JavaScript, Python, Go and Rust, with the parser
  shipped as a prebuilt binary per platform so nothing compiles at install
- **Three new `find_usages` modes**, on the CLI and over MCP: `usages` lists
  what references a symbol with the relation on each line, `explain` adds what
  the symbol reaches, and `path` traces how two symbols connect. `text` remains
  the default and still needs no scan
- **Every edge carries its confidence.** `EXTRACTED` means it was read literally
  out of the syntax tree; `INFERRED` means the target was matched by name across
  files, and carries a score. Name matching is the one guess this makes, so it
  is labelled rather than presented as fact
- **A class links to the members it defines**, so a path can cross the class
  boundary — `boot --> App --> start --> helper` rather than stopping dead at
  the class, which is where the obvious chain used to break
- **Work is tracked as unfinished until it is committed.** A captured turn is
  stored `open` and closes once every file it touched has landed in a commit,
  which the existing flush already checks — there is no new hook to stop
  firing. `claude-db status` lists what is still open, and SessionStart injects
  the newest few, so a fresh chat can answer "what was I doing" instead of
  searching for words that a prompt like "do the last task" does not contain.
  Closing is one-way: touching a file again does not reopen finished work, and
  rows written before this release stay `done` rather than all appearing
  unfinished
- **Updating the package is now enough.** The skill and the standing
  instruction were copied to disk at install time, so `npm i -g claude-db` left
  them frozen at whatever shipped when install was last run — you had to
  remember to re-run it. The hooks are registered by absolute path into the
  package, so they always run the current code; SessionStart now compares those
  copies against the packaged ones and repairs them. It only ever refreshes
  what already exists, so nothing is installed behind your back and an
  uninstalled skill is not resurrected
- **`/cdb-scan` now runs in two passes** — the deterministic graph first, then
  the written `profile:*` notes on top of it

### Fixed

- **A NUL byte in `src/capture/manual.ts` made the whole file invisible to**
  **`find_usages`.** It was committed, renders as a space in every editor, and
  made git classify a source file as binary — which `-I` then skipped, so a
  lookup for `remember` returned 32 matches and omitted `remember()`'s own
  definition. The separator is now written as an escape, which is byte-identical
  so no stored id changed. A check now fails if any tracked source file contains
  a NUL, since any such file would be invisible the same way
- **`--context` counted context lines as matches.** `git grep -z` replaces both
  the match and context separators with the same NUL, so `-B`/`-A` output could
  not be told apart from real hits: `total` was inflated, truncation was wrong,
  and context lines consumed the `limit` budget. Context is now reconstructed
  from disk after the real matches are known
- **A `path` pointing at a single file threw instead of scoping to it**, though
  the tool documented that it accepted one — `git -C` requires a directory
- **MongoDB's Atlas vector path scored across embedding models.** Every other
  search path filtered on the embedder that produced a vector; the indexed
  Atlas path did not, so switching models silently ranked incomparable vectors

### Changed

- Prettier now formats the project, with the config checked in
- The CLI, the three store adapters and the test scripts are split by
  responsibility; no source file is over 250 lines

### Upgrading

Nothing changes until you run `claude-db scan`, which builds the graph and adds
three tables. Postgres gains its tables on first connection after the upgrade.

This release adds real dependencies for the first time — the ast-grep parser
and graphology — so an install is roughly 23 MB larger. They are prebuilt, so
there is still no compile step.

## 0.4.1

### Fixed

- **`find_usages`'s `path` param only chose which repository to search, and**
  **never actually scoped the search** — described as "directory to search
  from," but no pathspec was ever passed to `git grep`, so a lookup scoped to
  one folder still searched the whole repository. Caught by using the tool: a
  search for `resolveProject` scoped to `src/usages/` (which does not use it)
  still returned 41 matches from across the repo. An explicit `path` now
  narrows the search for real; omitting it still searches the whole
  repository, since a blast-radius check that silently narrowed by default
  could hide a real usage and give false confidence nothing else depends on it
- The fix itself had the same bug this project keeps tripping on: comparing
  `mkdtempSync`'s temp path against `git rev-parse --show-toplevel`'s result
  failed on macOS, where `/var/folders/...` is a symlink to
  `/private/var/folders/...` — the exact class of mismatch `resolveProject()`
  already guards against with `realpathSync`. Applied the same fix here

### Changed

- The standing instruction written at install sharpens the `find_usages`
  boundary: it is the default for any symbol/identifier lookup, not only
  before editing a shared name; grep still wins for plain text, log files,
  comments, strings, and scoping with grep flags this tool does not expose

## 0.4.0

Claude has had no better option than raw Bash `grep` for "what uses X" or "if
I change this, what breaks" — text matching with no idea whether a hit is the
definition, a real caller, or an unrelated word.

### Added

- **`find_usages`**, a sixth MCP tool, plus `claude-db usages <symbol>`. Wraps
  `git grep`, never a persisted index: this project has already shipped three
  silent-staleness bugs, and a symbol index that drifts from an edit is the
  same failure shape in a new place. A live grep re-derives the answer from
  the current source on every call, so there is nothing to invalidate. Scope
  resolution deliberately does not reuse `resolveProject()` — that can point
  at a directory pooling several sibling repos for memory partitioning, which
  `git grep` cannot search — and resolves its own repo root instead. No
  usage-kind classification (import vs call vs type): the `classifyTurn`
  `because` regression is the direct precedent for why that regex heuristic
  goes wrong. The one exception is a best-effort `[definition?]` marker that
  only annotates an already-shown line rather than filtering anything

### Fixed

- **Untracked and binary files were mishandled in the first pass of the above**
  before it shipped: a brand-new file that hasn't been `git add`ed yet is
  exactly the blast-radius case the tool exists for, and was invisible
  without `--untracked`; a binary file matching the term printed a headerless
  line that corrupted the parser without `-I`. Both caught in review, both
  covered by their own test
- A search-result snippet that only echoes words already in the title is now
  dropped rather than shown, since it was paying for a line that told the
  reader nothing new

## 0.3.0

Every defect shipped so far was silent — hooks swallow their errors so a memory
layer can never break a session, which is the right call and means nothing ever
reports that capture has stopped. This release is mostly about the tool proving
it works, plus the first two answers to "it knows nothing yet".

### Added

- **`status` reports when memory was last written**, and warns when this project
  has been worked in for two days with nothing recorded. Work happening while
  capture doesn't is the signal every failure so far has left, and nothing
  surfaced it
- **`doctor --deep`** writes an observation, searches for it, expands it and
  deletes it — through the real adapter, embedder and index. Reachability was
  all `doctor` ever proved, and every silent failure had a reachable database
- **`claude-db seed --from-git`** builds memory from commit history: subject,
  body, changed files, author and date. A fresh install knows nothing for weeks,
  which is the worst moment to ask anyone to trust it. Merges and releases are
  skipped, and ids come from the sha, so re-running adds rather than duplicates
- **`claude-db sync <url>`** two-way merges with another database. Content-derived
  ids make it nearly free: an id on one side and not the other is memory the
  other has never seen. Session recaps travel with it. Dry run without `--yes`
- **`/cdb-scan`**, installed alongside the hooks: Claude surveys the codebase
  once into five notes — stack, layout, conventions, workflows, architecture.
  Tagged `inferred`, because everything else in the database is a record of what
  happened and this is a reading of the code
- **`search --tag <name>`**, and `tag` over MCP. Tags recorded the repository or
  directory an observation touched and only ever nudged ranking, so a workspace
  pooling several repositories could not ask about one of them
- **`remember --key <name>`**, and `key` over MCP: a stable identity, so a note
  meant to be kept current is replaced rather than duplicated on every run

- **A snippet of the matching body in every search result.** The index was
  built on the assumption that a title tells you which row holds the answer,
  and it often does not: fifteen results dated the same day, titled things like
  "Committed as 30daa92", leave nothing to choose on, so you expand two at
  random and pay a full body for each guess. Measured over five real searches,
  snippets add about 19 tokens a row and one avoided expansion saves about
  1000. FTS5 `snippet()` and `ts_headline` centre the fragment on the match;
  MongoDB's `$text` has no equivalent and returns the head of the body. Rows
  found by vector similarity alone carry none — there are no query terms in
  them to centre on — and were 20% of results in that measurement
- **`get_observations` takes a `chars` limit**, default 2000. The cost argument
  that made the index terse was never applied one layer down, where a single
  call may ask for twenty-five bodies at once. The remainder is counted rather
  than dropped in silence

### Fixed

- **Titles still fell back to narration.** 0.2.2 skipped sentences that announce
  the work; a sentence that merely says nothing still won, so "Working through
  the improvements now." was a stored title. Titles now take the first sentence
  carrying evidence — a filename, a number, a past-tense verb — and fall back
  only when none does
- **`use` stranded your memory in silence.** Switching backends left everything
  already recorded behind and started the new one empty. It now says so, and
  says how to bring it across
- **`use` wrote into whatever it was pointed at.** One in anger resolved to a
  live application database; two tables were created inside it without a word.
  It now reports what else is in there, before adding anything
- **`kind` barely filtered.** `decision` matched on the bare word *because*,
  which explains as readily as it decides — 98 of 471 stored decisions matched
  on nothing else, and half the database was one kind. It now needs a weighed
  alternative
- A certificate error from a managed Postgres now names the fix, not just the
  problem
- Cursors for transcripts that no longer exist are swept during `flush`.
  `clearCursor` landed in 0.2.0 and never covered anything written before it

### Changed

- **Postgres `init()` costs one round trip instead of four.** Every hook is its
  own process, so nothing is pooled and the whole setup ran again on every
  prompt. Against a managed instance — 49ms at best, 1045ms at the median for a
  single round trip — that was most of why a remote backend felt broken. A
  version row now short-circuits it, and anything unexpected falls through to
  the full setup

### Upgrading

Postgres gains a `claude_db_meta` table on first connection, which is why this
is a minor release rather than a patch: `updates: auto` will report it and leave
it to you.

Titles and kinds are rewritten by re-ingesting, per project:

```bash
cd <project> && claude-db flush
```

## 0.2.3

### Added

- **Update notifications.** A newer release is reported once a day at session
  start. The check runs detached at session end and writes a local file the next
  session reads, so neither the network nor npm is ever on the prompt path
- `updates: notify | auto | off`. Notify is the default — installing on
  someone's behalf means executing code they did not choose, in a process
  holding their whole memory database. `auto` is available for anyone who wants
  it, and stops at the caret boundary: 0.2.x takes 0.2.z but not 0.3.0, since a
  release outside that range may migrate the database on first connection
- `claude-db update` to check and install on demand
- `doctor` reports the running version, which nothing did before

## 0.2.2

### Fixed

- **Titles announced the work instead of reporting it.** `buildTitle` took the
  reply's opening sentence, which mid-task is a transition rather than an
  outcome — "Now the use command and the top-level handler:", "Right — let me
  do that properly". Measured on a real database, half of all titles read like
  that. Since the title is the whole payload of a search result and of the
  block injected above each prompt, a turn whose body held the answer was
  unreachable. Titles now skip announcing sentences and take the first that
  carries a claim

### Changed

- The memory instructions written at install now ask the agent to search
  **before re-deriving** something the project already knows — grepping or
  reading git history to reconstruct a past decision — not only before saying
  it lacks context, which never fires when it silently reconstructs instead

### Upgrading

Existing titles are rewritten by re-ingesting, per project:

```bash
cd <project> && claude-db flush
```

Embeddings are recomputed as part of that; no separate `reembed` is needed.

## 0.2.1

### Fixed

- **`use` saved the connection string before testing it**, so a typo or a
  retired host was written to the config permanently. Every hook then pointed
  at a database that was not there, and because hooks swallow their errors,
  memory silently stopped recording. It now connects and pings first, keeping
  the previous database otherwise; `--force` saves unverified
- Errors from a database driver printed a raw stack trace instead of a message
- Credentials in a connection string (`user:password@host`) were not redacted,
  and were stored verbatim in memory
- `remember` applied no redaction at all — dictated memory was stored raw

## 0.2.0

Memory becomes writable, is keyed on the repository rather than the directory
you happened to launch from, and behaves the same on all three backends.

### Fixed

- **SQLite orphaned an FTS row on every re-ingest.** `INSERT OR REPLACE` skips
  the delete triggers that maintain the mirror unless `recursive_triggers` is
  on. Existing databases repair themselves once, guarded by `user_version`
- **Postgres stored nothing on a default install.** The embedding column was
  hardcoded to 384 dimensions while the built-in embedder produces 256, so
  every insert failed and rolled the batch back. The column is now sized to the
  vectors actually written
- **Postgres discarded corrections**, using `ON CONFLICT DO NOTHING` where the
  other adapters overwrite, pinning every observation to its first, partial
  capture
- **Postgres keyword search was narrower than the rest.** `plainto_tsquery`
  ANDs every term, so a natural-language prompt matched nothing and per-prompt
  injection never fired. Tags were not indexed there at all
- Vectors of different widths were compared and scored a meaningless number;
  they now score zero and fall below the relevance floor
- Observation titles were never redacted, though they are injected above every
  prompt
- Non-Latin prompts recalled nothing: three ASCII-only tokenisers, one of which
  gave CJK text a zero vector
- `uninstall` left the MCP server registered when it was the only one
- `upsertSession` never updated `project` on SQLite or Postgres

### Added

- `remember` and `forget`, as MCP tools and CLI verbs. Capture is inferred from
  events, and a rule is not an event, so a standing preference was the one
  thing that could never be recorded
- `export`, `import`, `prune`, `reembed`, `stats` and `merge`
- `search --all`, and `project: "*"` over MCP, for cross-project recall
- `author` and `embedder` recorded per observation
- Install writes standing memory instructions to `CLAUDE.local.md`, so recall
  is a default rather than something to ask for each session

### Changed

- Memory is keyed on the repository root, so working from a subdirectory no
  longer starts a second, invisible memory. `$HOME` is refused, so a dotfiles
  repo cannot collapse every project into one
- Session summaries carry across flushes and rank by kind
- Observations are tagged with the repository or top-level directory they
  touched
- The embedder is bounded by `embeddings.timeoutMs`, so a first model download
  cannot hang a prompt
- Redaction covers private keys, AWS keys, Slack tokens and JWTs
- A global install registers through `claude mcp add -s user` instead of
  rewriting `~/.claude.json`, and every settings write is atomic
- `MemoryStore.clear()` is replaced by `remove(filter)`, alongside a new paged
  `list(filter)`

### Notes

Postgres and MongoDB are now covered by CI rather than by argument. The suite
is 138 checks.

## 0.1.0

First release.

### Capture

- Reads Claude Code session transcripts rather than watching tool calls, so
  observations carry the prompt (intent) and the agent's reasoning, not just
  file paths
- Groups a transcript into turns: a prompt plus everything until the next one
- Content-derived observation ids, so reprocessing rewrites rather than
  duplicating
- Flushes on every prompt, so sessions that crash or never close are still
  recorded
- Byte-offset cursor per session, so each flush parses only the new tail
- Shell commands filtered by an allowlist of consequential operations
  (dependency changes, tests, builds, history-changing git, migrations,
  infra). Exploration is dropped
- Secrets redacted and excluded paths dropped before anything is written

### Storage

- One `MemoryStore` interface, three adapters: SQLite, MongoDB, Postgres
- Connection-string scheme selects the backend; drivers load lazily
- SQLite via Node's builtin `node:sqlite`: no native build step
- Project scoping indexed inside FTS rather than applied as a post-filter
- Brute-force vector scans bounded by `embeddings.maxScanCandidates`

### Recall

- Three-layer progressive disclosure: `search`, `timeline`,
  `get_observations`, exposed as MCP tools
- Hybrid retrieval fused by Reciprocal Rank Fusion, with a recency boost
- Automatic injection at session start and on every prompt, with the best
  match expanded in full
- Relevance floor per embedder, so an unrelated prompt injects nothing
- Zero-dependency builtin embedder; optional upgrade to all-MiniLM-L6-v2

### CLI

`install`, `uninstall`, `status`, `doctor`, `use`, `search`, `projects`,
`flush`, `reset`. Aliased as `cdb`.

- `--project` scopes to one repo instead of the whole machine
- `install` refuses to run from an npx cache, since hooks store absolute paths
- `reset` is a dry run unless given `--yes`
