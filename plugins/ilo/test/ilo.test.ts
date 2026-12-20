import { expect, test } from "bun:test";
import ext, {
  mountCommand,
  parseTargets,
  statusText,
  unmountCommand,
  type IloServer,
} from "../index.ts";

type EventHandler = (event: unknown, ctx: Harness["ctx"]) => void | Promise<void>;
type CommandHandler = (args: string, ctx: Harness["ctx"]) => void | Promise<void>;

interface Harness {
  ctx: {
    ui: {
      setStatus: (key: string, text: string | undefined) => void;
      notify: (msg: string, level: string) => void;
    };
  };
  run: (cmd: string, args?: string) => Promise<void>;
  fire: (event: string) => void;
  statuses: Array<{ key: string; text: string | undefined }>;
  notifications: Array<{ msg: string; level: string }>;
  messages: string[];
  labels: string[];
}

function harness(): Harness {
  const events = new Map<string, EventHandler[]>();
  const commands = new Map<string, CommandHandler>();
  const statuses: Harness["statuses"] = [];
  const notifications: Harness["notifications"] = [];
  const messages: string[] = [];
  const labels: string[] = [];

  const pi = {
    setLabel: (label: string) => labels.push(label),
    on: (event: string, handler: EventHandler) => {
      events.set(event, [...(events.get(event) ?? []), handler]);
    },
    registerCommand: (
      name: string,
      def: { description: string; handler: CommandHandler },
    ) => {
      commands.set(name, def.handler);
    },
    sendUserMessage: (msg: string) => messages.push(msg),
  };

  ext(pi as unknown as Parameters<typeof ext>[0]);

  const ctx: Harness["ctx"] = {
    ui: {
      setStatus: (key, text) => statuses.push({ key, text }),
      notify: (msg, level) => notifications.push({ msg, level }),
    },
  };

  return {
    ctx,
    run: async (cmd, args = "") => {
      const handler = commands.get(cmd);
      if (!handler) throw new Error(`command not registered: ${cmd}`);
      await handler(args, ctx);
    },
    fire: (event) => {
      events.get(event)?.forEach((h) => void h({}, ctx));
    },
    statuses,
    notifications,
    messages,
    labels,
  };
}

test("parseTargets handles default, single, alias, multi, and invalid inputs", () => {
  expect(parseTargets("")).toEqual({ ok: true, servers: ["ilo", "sig-dsl"] });
  expect(parseTargets("  both ")).toEqual({ ok: true, servers: ["ilo", "sig-dsl"] });
  expect(parseTargets("ilo")).toEqual({ ok: true, servers: ["ilo"] });
  expect(parseTargets("SIG")).toEqual({ ok: true, servers: ["sig-dsl"] });
  expect(parseTargets("sig-dsl, ilo")).toEqual({
    ok: true,
    servers: ["sig-dsl", "ilo"],
  });
  expect(parseTargets("ilo ilo")).toEqual({ ok: true, servers: ["ilo"] });
  const bad = parseTargets("python");
  expect(bad.ok).toBe(false);
});

test("statusText keeps canonical order and hides when empty", () => {
  expect(statusText(new Set<IloServer>())).toBeUndefined();
  expect(statusText(new Set<IloServer>(["sig-dsl"]))).toBe("ilo-kit: sig-dsl");
  expect(statusText(new Set<IloServer>(["sig-dsl", "ilo"]))).toBe(
    "ilo-kit: ilo+sig-dsl",
  );
});

test("mountCommand and unmountCommand emit expected o2ctl chains", () => {
  expect(mountCommand(["ilo", "sig-dsl"])).toBe(
    "o2ctl mcp mount ilo && o2ctl mcp mount sig-dsl && o2ctl mcp list",
  );
  expect(unmountCommand(["ilo"])).toBe(
    "o2ctl mcp unmount ilo ; o2ctl mcp list",
  );
});

test("plugin stays dormant on session_start and tracks incremental /ilo-on and /ilo-off", async () => {
  const h = harness();
  expect(h.labels).toEqual(["ilo"]);

  h.fire("session_start");
  expect(h.messages).toHaveLength(0);
  expect(h.statuses.at(-1)).toEqual({ key: "ilo", text: undefined });

  await h.run("ilo-on", "ilo");
  expect(h.statuses.at(-1)?.text).toBe("ilo-kit: ilo");
  expect(h.messages.at(-1)).toContain("o2ctl mcp mount ilo && o2ctl mcp list");

  await h.run("ilo-on", "sig-dsl");
  expect(h.statuses.at(-1)?.text).toBe("ilo-kit: ilo+sig-dsl");

  await h.run("ilo-off", "ilo");
  expect(h.statuses.at(-1)?.text).toBe("ilo-kit: sig-dsl");
  expect(h.messages.at(-1)).toContain("o2ctl mcp unmount ilo ; o2ctl mcp list");

  await h.run("ilo-off");
  expect(h.statuses.at(-1)?.text).toBeUndefined();
});

test("unknown target warns without emitting a message", async () => {
  const h = harness();
  await h.run("ilo-on", "nope");
  expect(h.messages).toHaveLength(0);
  expect(h.notifications.at(-1)?.level).toBe("warning");
});
