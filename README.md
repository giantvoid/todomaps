# todomaps

![License: AGPL-3.0-only](docs/license-badge.svg)

Mind maps as to-do lists. Fast, keyboard-first, local-first.

Live: [https://todomaps.org](https://todomaps.org)

The editor is at `/app`. Help is at `/help`. Impressum and Datenschutz are at `/impressum` and `/datenschutz`.

![Light theme](docs/screenshots/light.png)
![ASCII Light theme](docs/screenshots/ascii-light.png)
![Cyberpunk theme](docs/screenshots/cyberpunk.png)

## Idea

Every node without children is a to-do. As soon as it has children it becomes a group. A group is done when every nested to-do is done. Groups show progress such as `3/7`.

## What works now

- Arbitrary depth, auto layout, pan/zoom, drag-and-drop reparenting
- Keyboard-first editing
- Themes: Light, Dark, ASCII Light, ASCII Dark, Concrete, Cyberpunk
- Multiple maps in IndexedDB, usable offline
- JSON and Markdown import/export
- Automatic migration from the proof-of-concept `localStorage` key `actionmapping-maps`
- Optional sign-in with magic link, Google, or GitHub, kept for 30 days
- Sync with per-map versions and a conflict choice
- Account export and account deletion
- Publish a map at a stable read-only link `/p/<slug>`, and retract it
- Personal API tokens and an MCP server at `/mcp`
- Landing page, help, Impressum, and Datenschutz

## Develop

```bash
docker compose up --build
```

Open `http://localhost:5173`. The editor is `http://localhost:5173/app`. API docs: `http://localhost:8080/api/docs`. Mailpit: `http://localhost:8025`. MCP: `http://localhost:8080/mcp` with a bearer token from Account.

Frontend only:

```bash
cd frontend
npm install
npm test
npm run dev
```

Backend tests need Docker:

```bash
cd backend
mvn test
```

## Keyboard

| Key | Action |
| --- | --- |
| Tab | Add child |
| Enter | Add sibling |
| Space | Toggle done |
| Type or F2 | Rename |
| Arrows | Navigate |
| Delete | Delete node |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+K | Search |
| ? | Help |

## Deploy

See [docs/deploy.md](docs/deploy.md). Daily database backups are in [docs/backup.md](docs/backup.md).

## License

Copyright (C) 2026-2027 Andriy Makarevych

todomaps is licensed under the GNU Affero General Public License v3.0 only (`AGPL-3.0-only`). See [LICENSE](LICENSE) and [NOTICE](NOTICE).

Source code: [https://github.com/giantvoid/todomaps](https://github.com/giantvoid/todomaps)
