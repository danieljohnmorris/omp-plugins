// omp extension: per-session opt-in commands for the `ilo` and `sig-dsl` MCP servers.
//
// Nothing is auto-enabled at startup. Keep `ilo` and `sig-dsl` set to
// `"enabled": false` in ~/.omp/agent/mcp.json so normal sessions pay zero
// tool-schema or startup overhead. Inside any session that wants them, run:
//
//   /ilo-on           mount both `ilo` and `sig-dsl` for this session only
//   /ilo-on ilo       mount only `ilo`
//   /ilo-on sig-dsl   mount only `sig-dsl`
//   /ilo-off          unmount both for this session
//   /ilo-off ilo      unmount only `ilo`
//
// `o2ctl` is omp's in-session virtual command exposed inside the bash tool, and
// `o2ctl mcp mount` / `unmount` only mutate the active session (not mcp.json).
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";

export type IloServer = "ilo" | "sig-dsl";

export const ALL_SERVERS: readonly IloServer[] = ["ilo", "sig-dsl"];

export type ParseResult =
  | { ok: true; servers: IloServer[] }
  | { ok: false; error: string };

/** Parse optional command argument into concrete MCP server names. */
export function parseTargets(raw: string): ParseResult {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === "all" || trimmed === "both") {
    return { ok: true, servers: [...ALL_SERVERS] };
  }

  const tokens = trimmed.split(/[\s,+]+/).filter(Boolean);
  const chosen: IloServer[] = [];
  for (const token of tokens) {
    if (token === "ilo") {
      if (!chosen.includes("ilo")) chosen.push("ilo");
    } else if (token === "sig-dsl" || token === "sig") {
      if (!chosen.includes("sig-dsl")) chosen.push("sig-dsl");
    } else {
      return {
        ok: false,
        error: `Unknown target "${token}". Expected: ilo, sig-dsl, or empty (both).`,
      };
    }
  }
  return { ok: true, servers: chosen };
}

/** Format the footer status badge for the currently mounted session set. */
export function statusText(active: ReadonlySet<IloServer>): string | undefined {
  const ordered = ALL_SERVERS.filter((s) => active.has(s));
  if (ordered.length === 0) return undefined;
  return `ilo-kit: ${ordered.join("+")}`;
}

/** Build the in-session bash command that mounts the requested servers. */
export function mountCommand(servers: readonly IloServer[]): string {
  return [...servers.map((s) => `o2ctl mcp mount ${s}`), "o2ctl mcp list"].join(
    " && ",
  );
}

/** Build the in-session bash command that unmounts the requested servers. */
export function unmountCommand(servers: readonly IloServer[]): string {
  return [
    ...servers.map((s) => `o2ctl mcp unmount ${s}`),
    "o2ctl mcp list",
  ].join(" ; ");
}

export default function (pi: ExtensionAPI) {
  pi.setLabel("ilo");
  const active = new Set<IloServer>();

  pi.on("session_start", (_event, ctx) => {
    active.clear();
    ctx.ui.setStatus("ilo", undefined);
  });

  pi.on("session_shutdown", () => {
    active.clear();
  });

  pi.registerCommand("ilo-on", {
    description:
      "Mount `ilo` and `sig-dsl` MCP servers strictly for this session (optional arg: `ilo` or `sig-dsl`)",
    handler: async (args, ctx) => {
      const parsed = parseTargets(args);
      if (!parsed.ok) {
        ctx.ui.notify(parsed.error, "warning");
        return;
      }

      for (const s of parsed.servers) active.add(s);
      ctx.ui.setStatus("ilo", statusText(active));
      ctx.ui.notify(
        `Enabling session-only MCP mount(s): ${parsed.servers.join(", ")}`,
        "info",
      );

      const cmd = mountCommand(parsed.servers);
      pi.sendUserMessage(
        `Run \`${cmd}\` via bash to mount ${parsed.servers.join(" and ")} strictly for this session, then confirm the active tool counts in one line.`,
      );
    },
  });

  pi.registerCommand("ilo-off", {
    description:
      "Unmount session-only `ilo` and `sig-dsl` MCP servers (optional arg: `ilo` or `sig-dsl`)",
    handler: async (args, ctx) => {
      const parsed = parseTargets(args);
      if (!parsed.ok) {
        ctx.ui.notify(parsed.error, "warning");
        return;
      }

      for (const s of parsed.servers) active.delete(s);
      ctx.ui.setStatus("ilo", statusText(active));
      ctx.ui.notify(
        `Unmounting session-only MCP server(s): ${parsed.servers.join(", ")}`,
        "info",
      );

      const cmd = unmountCommand(parsed.servers);
      pi.sendUserMessage(
        `Run \`${cmd}\` via bash to unmount ${parsed.servers.join(" and ")} for this session, then confirm in one line.`,
      );
    },
  });
}
