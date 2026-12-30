# TAPD 待办

Browse your TAPD to-dos across projects inside Paseo with a native split-view layout, inspect item details with object IDs and rich HTML previews, transition workflow statuses, and view read-only related tasks and comments.

## What it does

- Adds a full-page screen, sidebar header item, workspace and Explorer panel (with per-tab persisted state and dynamic object ID title), Settings screen, Command Center actions, `/tapd` workspace slash command, composer attachment source, and a Markdown matcher that turns `TAPD-R/B/T{id}` references inside agent replies into pressable links.
- Aggregates My To-Dos across all participating TAPD projects (stories, bugs, tasks, and open board cards) with progressive parallel scanning, a thin scan progress bar, keyword and object ID search, category tabs, project picker with todo counts, sort order, updated-year toggle, pagination, freshness timestamps, and per-project partial-failure banners.
- Shows item details in a centered reading column with properties placed above description, a copyable `TAPD-R/B/T{id}` object ID, in-app navigation to parent/related stories, auto-resolved release and iteration names, an interactive status transition modal (including dynamic required fields, inline searchable select and multi-user pickers, quick date chips, self-assign shortcut, and transition comments), DOM-free rich HTML descriptions with auto-linkified plain URLs and chunked image previews with retry, collapsible related tasks, collapsible read-only comments, and external links to TAPD.
- Patches the in-memory to-do list immediately after a status transition and supports live connection verification with participating project counts.
- Supports customizable keyboard shortcuts in Settings > Shortcuts: `Mod+Alt+T` (open screen), `Mod+F` (focus search), `R` (refresh), `J`/`K` (next/previous item), `C` (copy object ID), `S` (open status transition), and `Escape` (close modal or go back).
- Intentionally omits item creation, item editing, standalone comment posting, and workspace launching.

## How it works

The plugin splits into a cross-platform React Native client bundle (`index.client.tsx` and `client/`) and a daemon-side Node backend (`index.server.ts` and `server/`). All TAPD API requests run in the daemon subprocess over HTTPS with Bearer authentication and strict redirect rejection (`redirect: "error"`). Description and comment HTML is parsed into a structured AST without DOM APIs, and TAPD `/tfl/` images are fetched through `files/get_image` and downloaded from `https://file.tapd.cn` without forwarding the API token. Cross-project `TAPD-R/B/T{id}` links resolve against the in-memory to-do scan cache first and fall back to bounded parallel project probing.

## Setup

1. Enable plugins on the target Paseo daemon.
2. Open Settings > Plugins > TAPD 待办 (or open the TAPD 待办 screen or panel).
3. Create a personal access token in TAPD under personal settings and paste it into the token field.
4. Click save to verify the token via `users/info` and persist it on the daemon host.

Supported platforms and versions: Paseo `>=0.23.0` on desktop, web, iOS, and Android.

## Data, permissions, and limits

- Credentials: the personal access token is stored in the daemon's plugin data directory at `tapd-connection.json` with `0600` file permissions and is never returned to client apps or written to logs.
- Device preferences: the time range filter, sort order, selected project, and category filter are stored per device through Paseo device settings.
- Network traffic: API requests go only to `https://api.tapd.cn/`. Signed image downloads go only to `https://file.tapd.cn/` without authorization headers.
- Permissions: all RPCs use Paseo's default `daemon.manage` owner permission because the token belongs to the daemon host.
- Limits: image previews are capped at 6 MiB, comment bodies longer than 6,000 characters are truncated on read, and board cards are read-only without status transitions or comments.
