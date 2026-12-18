---
title: Command line
description: Commands, options, JSON output, exit codes, and theme overrides.
order: 2
---

## Usage

```bash
npx @triflarejs/powerdocs <command> [options]
```

Running `powerdocs` with no command prints help, and `powerdocs <command> --help`
shows the usage, arguments, and options for one command.
`powerdocs --version` prints the version from the installed package.

Commands can be shortened: `i` for `init`, `b` for `build`, `p` for `preview`,
and `c` for `check`.

## Commands

| Command              | What it does                                                           |
| -------------------- | ---------------------------------------------------------------------- |
| `init [directory]`   | Writes `powerdocs.yml` and `docs/index.md`, then installs peers.       |
| `dev`                | Copies the theme into `.powerdocs/site` and serves it with hot reload. |
| `build`              | Prerenders every page and writes the output directory.                 |
| `preview`            | Serves the existing build with a small Node server.                    |
| `check`              | Validates config, frontmatter, slugs, navigation, and links.           |
| `completion <shell>` | Prints a bash, zsh, or fish completion script.                         |

`init` is non-interactive. It refuses to overwrite an existing config or
starter page. Pass `-f, --force` to replace them, `--name <name>` to set the
name used in the starter page, `--no-install` to skip peer installation, and
`--scripts` to add `docs:dev` and `docs:build` to `package.json`.

`check` follows `check.brokenLinks`: `error` fails, `warn` reports and exits 0,
and `off` skips link validation.

## Options

The CLI uses `@triflarejs/libconsole` for parsing and output.

Global options:

| Option          | Meaning                                                      |
| --------------- | ------------------------------------------------------------ |
| `-h, --help`    | Show help.                                                   |
| `-v, --version` | Show the version. In older versions `-v` meant `--verbose`.  |
| `--json`        | Emit newline-delimited JSON events instead of human output.  |
| `--quiet`       | Show warnings and errors only.                               |
| `--no-color`    | Disable color.                                               |
| `--verbose`     | Include debug output and stack traces for unexpected errors. |

Command options:

| Option             | Commands                           | Meaning                                                    |
| ------------------ | ---------------------------------- | ---------------------------------------------------------- |
| `-c, --config <f>` | `dev`, `build`, `preview`, `check` | Config file path. Defaults to `powerdocs.yml`.             |
| `-p, --port <n>`   | `dev`, `preview`                   | Port. Defaults to 4321.                                    |
| `-o, --out <dir>`  | `build`                            | Output directory, overriding `output.dir`.                 |
| `--strict`         | `build`                            | Treat warnings, such as a missing `site.url`, as failures. |
| `--name <name>`    | `init`                             | Project name used in the starter page.                     |
| `-f, --force`      | `init`                             | Overwrite managed files.                                   |
| `--no-install`     | `init`                             | Skip installing peer dependencies.                         |
| `--scripts`        | `init`                             | Add `docs:dev` and `docs:build` to `package.json`.         |

The config file's directory is the project root. Without `--config`, PowerDocs
reads `powerdocs.yml` in the current directory. A missing config file uses the
defaults.

The old `--cwd`, `--no-config`, `--color <mode>`, `--silent`, `--no-input`, and
`-y, --yes` options are removed. Run commands from the project directory, and
pass `--config` when the config file is elsewhere. Use `--no-color` to disable
color and `--quiet` to suppress non-essential output.

## Shell completion

`completion` prints a script for bash, zsh, or fish. Source it directly or add
it to the shell's completion directory:

```bash
powerdocs completion bash >> ~/.bashrc
powerdocs completion zsh > ~/.zfunc/_powerdocs
powerdocs completion fish > ~/.config/fish/completions/powerdocs.fish
```

The script completes commands, aliases, and options from the live CLI, so a new
command needs no second completion list.

## JSON output

`--json` suppresses the human output. The CLI writes one JSON event per line
(NDJSON). Each event has a `type`, a timestamp, the mode, and the fields for
that event.

`check`, `build`, and `init` finish with a `summary` or `log` event. `build` and
`check` emit a `summary` event:

```json
{
  "type": "summary",
  "ts": "2026-12-18T03:06:58.744Z",
  "mode": "json",
  "ok": true,
  "durationMs": 61,
  "files": 2,
  "errors": 0,
  "warnings": 0,
  "message": "2 pages checked, 1 draft skipped. Everything looks good!",
  "meta": { "pages": 2, "drafts": 1, "warnings": 0, "versions": 1, "brokenLinks": 0 }
}
```

Errors and warnings are `diagnostic` events with a stable code:

```json
{
  "type": "diagnostic",
  "ts": "2026-12-18T02:55:58.976Z",
  "mode": "json",
  "severity": "error",
  "code": "E_UNKNOWN_COMMAND",
  "message": "Unknown command \"inspect\""
}
```

`dev` and `preview` are long-running. Their start event is a `log` event with a
`meta` object that contains `event: "start"`, the URL, and the port.

## Exit codes

| Code | Meaning                                                                 |
| ---- | ----------------------------------------------------------------------- |
| 0    | Success.                                                                |
| 1    | Configuration, content, build, check, or init error.                    |
| 2    | Usage error, such as an unknown command or option, or a bad flag value. |

`--quiet` does not hide failures: the message goes to stderr and the exit code
stays nonzero.

## Theme overrides

Files in `powerdocs/theme/` are copied over the packaged theme before every dev
run and build. Mirror the theme path to replace a file, for example
`powerdocs/theme/components/docs-shell.tsx`.

Overrides are yours to maintain across theme updates, so keep them small. The
packaged files remain the default; a file you do not override keeps receiving
theme fixes.
