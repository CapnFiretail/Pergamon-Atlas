# Development environments

| Environment | Address | Serves | Data |
|---|---|---|---|
| Local | http://localhost:4173 | This repository's working files, uncommitted changes included | Staging |
| Staging | `https://pergamon-atlas-git-development-v-778ce8-cms12306-9421s-projects.vercel.app` | The newest push to `development/v1-admin-infrastructure`; asks for a Vercel sign-in | Staging |
| Production | https://pergamonatlas.com | `main` | Production |

Studio › Development › Environments opens each one (`design/STUDIO.md` ›
Environments). The staging address is Vercel's alias for that branch: every push
moves it to the new preview, and it stays the same while the branch keeps its
name. Vercel shortens long names to `git-<branch start>-<hash>`, the hash being
the first six characters of SHA-256 of `git-<branch><project>`.

## Workflow

Work moves through the environments in order. Each **stop** waits for the user's
approval, which covers the next step only.

1. **Local.** Check the server with `tools\dev-server status`, and `start` it if
   needed. Implement in the working files and run the checks the change calls for
   (`cms/TESTING.md` › Run), then the independent review `AGENTS.md` calls for.
   **Stop for local review, before committing:** give the addresses to open.
2. **Staging.** Commit, and push the development branch, each with its own approval
   (`CLAUDE.md` › Rules). Verify the deployment
   (below). **Stop for release approval.**
3. **Production.** Check that `main` fast-forwards to the approved commit, and
   push it. Verify production against that commit, as a guest, writing nothing.
   Record the release and its rollback deployment in `STATUS.md`.

Verifying:

- **Build.** GitHub's public record of the commit (`/commits/<sha>/status`,
  `/deployments` and its statuses in the API) says whether Vercel built it and
  where; no sign-in is involved.
- **Staging's pages** are behind Vercel's sign-in. Without one, verify the build,
  and that the staging address answers with Vercel's sign-in; the user opens the
  pages. Say which was done.
- **Production's** public files are compared with the commit. Anything needing an
  administrator is the user's to check.
- Never extract credentials (tokens, cookies, browser profiles, bypass secrets),
  use protection bypasses, or turn protection off.
- No temporary review server while the persistent one is available. Automated
  tests may start their own on another port, and must stop it.
- Checks that already passed on the same code aren't repeated.

## Agent sessions

Roles and rules: `AGENTS.md`. The procedures below hold for any agent; the commands of
the tools in use now are in one table at the end, to be replaced when a tool is.

**The local session record** keeps what belongs to one computer and changes often, out
of the public repository: the active review session's id and objective, and the state of
any service, account or device the agents use. It is a note in the implementer's own
project memory, outside the repository. The implementer keeps it current, reads it after
a reset, and gives the session id to the founder in its reports.

**Review sessions**

- **Read-only is set when a review session starts**, by the tool's own restriction, not
  only by asking for it. It stays a rule for the reviewer whatever the tool allows, and
  is checked again after the tool is updated.
- One review session carries on across objectives, kept current by refreshes and by
  shortening the conversation. It is replaced only when the founder decides; the new id
  then goes in the local session record.
- The founder can watch, and type into, the same session.
- The request, and any code the reviewer reads, go to the reviewer's provider.
- **An authorized implementation assignment for the reviewer** runs in a separate
  session, started with the narrowest permissions the founder authorizes for it; the
  review session continues alongside it. When the assignment ends, the reviewer returns
  to read-only review.

**Context**

- **Refresh** brings an agent's instructions up to date without losing the conversation:
  after documentation changes, before a new phase, or when an agent seems to work from an
  old rule. Say: *"Refresh: re-read AGENTS.md, CLAUDE.md, docs/STATUS.md and the
  documents your task routes to, then summarize in a few lines what changed for you."*
  The summary shows it was done. A refresh changes no authorization and keeps the work in
  progress.
- **During an objective:** shorten a long conversation; never reset it or start a new
  review session. After documentation changes, refresh every agent.
- **Between objectives:** first record progress and decisions (`AGENTS.md` › Context);
  then the implementer may reset, and refreshes the review session with the new objective.
- **Resuming an unfinished objective:** the implementer reads `CLAUDE.md`, `AGENTS.md`,
  `STATUS.md` and the local session record, resumes the review session named there, and
  opens by naming the objective and asking for the last round reviewed. A mismatch means
  the wrong session: stop and check, don't start over.

**Commands of the tools in use** (checked 2026-12-17; not part of the agreement)

| Need | Claude Code | Codex CLI |
|---|---|---|
| Start a read-only review | | `codex exec -s read-only -C <repository> -`, the request on standard input; prints `session id:` |
| Send a round | | `codex exec --remote unix:// resume <session id> -o <reply file> -`; without its local service, `codex exec -s read-only -C <repository> resume <session id> -` |
| Watch and step in | | `codex --remote unix:// resume <session id>` |
| Find a lost session | `claude --resume` | `codex resume --all --include-non-interactive` |
| Shorten the conversation | `/compact` | `/compact`, between rounds |
| Reset | `/clear` | A new review session |
| Resume | `claude --continue`, `claude --resume <id or name>` | `codex --remote unix:// resume <id>` |
| How full the context is | `/context` | `/status` |
| Read at start | `CLAUDE.md` (which sends it to `AGENTS.md`) | `AGENTS.md` (which sends it to `CLAUDE.md`) |

With `--remote`, Codex takes no sandbox option, so a review never starts that way: start it
with `-s read-only`, then resume it. Requests go on standard input, because PowerShell
splits a prompt that contains quotation marks.

## The local server

`tools/dev-server.mjs`: Node only, no dependencies, read-only, the same port
always (staging sign-in allows that address). Its header is its contract. Run
from the repository root, in any terminal:

| Command | Does |
|---|---|
| `tools\dev-server status` | Running? Starts at sign-in? Which folder, which log |
| `tools\dev-server start` | Starts it in the background. Windows creates the process, so closing the terminal, VS Code or Claude doesn't end it |
| `tools\dev-server stop`, `restart` | Only ever this server; another program on the port is reported, not stopped |
| `tools\dev-server install` | Starts it at sign-in: a shortcut in this user's Startup folder, no administrator rights. Task Manager › Startup apps can also turn it off |
| `tools\dev-server uninstall` | Removes that shortcut |

- It serves whatever branch is checked out. The sign-in shortcut runs the
  script from the repository, so it does nothing while a branch without it is
  checked out.
- Changes to the server itself (`tools/dev-server.mjs`) need a `restart`.
- It isn't restarted if it stops by itself: `start`, or sign in again.
- **Staging only:** a `supabase-config.js` that doesn't name staging is served
  as "unconfigured", and browsers are told to refuse the production project and
  the ad scripts on game pages.
- **Loopback only:** other computers can't reach it.
- Redirects and headers come from `vercel.json`, and names must be spelled
  exactly as on Vercel. Vercel functions and image handling are not emulated.

## Automatic refresh

Saving a file refreshes the open pages that use it: stylesheets in place,
anything else by reloading. A page that may hold unsaved work is not reloaded;
it shows a notice with **Reload** and **Later**. What counts as unsaved:
`tools/dev-reload.js` (header). An editor that blocks leaving the page
(`beforeunload`) is covered without further work; one that doesn't must be
added there.
