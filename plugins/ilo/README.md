# ilo

Per-session opt-in [omp](https://github.com/can1357/oh-my-pi) integration for [ilo](https://github.com/ilo-lang/ilo) and [sig-dsl-kit](https://github.com/ilo-lang/sig-dsl-kit), plus an optional `ilo-coder` subagent.

Nothing is auto-enabled at startup. Keep `ilo` and `sig-dsl` disabled in `~/.omp/agent/mcp.json` so normal sessions pay zero tool-schema or startup overhead, and mount them strictly for the active session when needed.

## Commands

| Command | What it does |
| --- | --- |
| `/ilo-on` | Mount both `ilo` and `sig-dsl` MCP servers for this session only (`o2ctl mcp mount`, not saved). |
| `/ilo-on ilo` / `/ilo-on sig-dsl` | Mount just one server for this session. |
| `/ilo-off [ilo\|sig-dsl]` | Unmount the session-only server(s) and clear the `ilo-kit` status badge. |

## Subagent

| Agent | Model | Use |
| --- | --- | --- |
| `ilo-coder` | `@ilo`, else `sparks-ilo/ilo-qwen3-30b-a3b` | Write and verify `.@` scripts with `ilo check --strict` and inline `test` blocks without switching your main session model. |

## Install

```sh
omp plugin marketplace add danieljohnmorris/omp-plugins
omp plugin install ilo@omp-plugins
```

Or link locally during development:

```sh
omp plugin link /path/to/omp-plugins/plugins/ilo
```

## Machine prerequisites

1. Install the `ilo` and `sig-dsl` binaries on your `PATH` (e.g. `~/.local/bin/ilo`, `~/.local/bin/sig-dsl`).
2. Add disabled entries to `~/.omp/agent/mcp.json`:

```json
{
  "mcpServers": {
    "ilo": {
      "type": "stdio",
      "command": "ilo",
      "args": ["mcp"],
      "enabled": false
    },
    "sig-dsl": {
      "type": "stdio",
      "command": "sig-dsl",
      "args": ["mcp"],
      "enabled": false
    }
  }
}
```

3. (Optional) To use `ilo-coder` or `omp --model sparks-ilo/ilo-qwen3-30b-a3b` with a Sparks-hosted `ilo` LoRA, add the `sparks-ilo` provider to `~/.omp/agent/models.yml` (outside any managed block) or map `modelRoles.ilo` in `~/.omp/agent/config.yml`.
