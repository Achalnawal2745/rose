# Contributing to Rose

Thanks for helping. Rose controls a real mouse and keyboard, so changes are
reviewed with extra care for safety and privacy.

## Set up

You need Node.js 22.13 or newer and Git. On Windows you can also build the
native helper with the stable Rust toolchain, but it is optional for most work.

```sh
git clone https://github.com/Achalnawal2745/rose.git
cd rose
npm ci
npm start        # launch the app
node --test      # run the test suite
```

`npm ci --ignore-scripts` is enough if you only want to run the tests. They
never start Electron.

## Where things live

| Path                 | What it holds                                                        |
| -------------------- | -------------------------------------------------------------------- |
| `app/`               | The Electron app: main process, windows, AI providers, commands      |
| `app/controls/`      | Per-platform control of other apps (Windows, macOS, Linux)           |
| `app/headless/`      | The terminal client behind `bin/rose-cli.js`                         |
| `native/rose-win/`   | The Rust helper for Windows (UI Automation, capture, safe input)     |
| `test/`              | Tests, run with Node's built-in runner                               |
| `scripts/`           | Build, packaging checks and manual smoke tests                       |
| `.github/workflows/` | `test.yml` (every push and PR), `build.yml` (Windows), `release.yml` |

## Before you open a pull request

- Run `node --test`. It must pass.
- If you touch `native/rose-win`, also run
  `cargo test --manifest-path native/rose-win/Cargo.toml` on Windows.
- Add or update a test for behaviour you change. Command phrases live in
  `app/commands.js`, `app/rose-commands.js` and `app/phrases.json`, and each has
  tests next to the others in `test/`.
- User-facing text goes through `tr("...")` in `app/i18n.js`. When you add or
  change an English string, add its translations there too.
- Never log or display a credential. Anything that may contain one goes through
  `app/redact.js` first.

## Naming

Rose started from the MIT-licensed Opensky project. A few internal identifiers
still use the old name on purpose, for example the `OPENSKY_*` environment
variables, the `opensky:` IPC channel names and the Linux executable name.
They are not shown to users, and renaming them is a separate change.

## Reporting security problems

Please do not open a public issue. See [SECURITY.md](SECURITY.md).
