# Desktop (Electron) shell

This folder contains the desktop packaging/runtime layer. It must not contain business rules.

Planned components:
- `main.mjs`: Electron main process (window + Next standalone process lifecycle)
- `preload.cjs`: minimal secure bridge
- `config.mjs`: shared desktop runtime config/helpers

Status: F2 bootstrap in progress.
