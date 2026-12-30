# todomaps

Mind maps as to-do lists. Fast, keyboard-first, local-first.

Live: [https://todomaps.org](https://todomaps.org)

![Light theme](docs/screenshots/light.png)
![ASCII Light theme](docs/screenshots/ascii-light.png)
![Cyberpunk theme](docs/screenshots/cyberpunk.png)

## Idea

Every node without children is a to-do. As soon as it has children it becomes a group. A group is done when every nested to-do is done. Groups show progress such as `3/7`.

## Milestone 1

The current app is a local-only frontend:

- Arbitrary depth, auto layout, pan/zoom, drag-and-drop reparenting
- Keyboard-first editing
- Themes: Light, Dark, ASCII Light, ASCII Dark, Concrete, Cyberpunk
- Multiple maps in IndexedDB
- JSON and Markdown import/export
- Automatic migration from the proof-of-concept `localStorage` key `actionmapping-maps`

## Develop

```bash
cd frontend
npm install
npm test
npm run dev
```

Open `http://localhost:5173`.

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

## License

To be decided.
