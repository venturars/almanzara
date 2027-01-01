// Plugin OpenCode V2 de rules-guard: aplica las reglas R1 a R8 antes de cada herramienta y
// recorta las salidas grandes de herramientas en la sesión raíz después de ejecutarlas.
// Traduce lo que recibe `execute.before` a la llamada normalizada de `rules-guard.mjs` (que `apply`
// deja en esta misma carpeta) y rechaza lanzando un error con el motivo de la regla.
// Un error propio no rechaza: se escribe por stderr y la llamada pasa.
import { randomBytes } from "node:crypto";
import { chmodSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const id = "delivery-workflow.rules-guard";

type JsonRecord = Record<string, unknown>;
type ToolEvent = { tool?: string; input?: unknown; sessionID?: string; agent?: string };
type ToolOutput = { output?: unknown; metadata?: JsonRecord; [key: string]: unknown };
type AfterEvent = ToolEvent & { status?: string; result?: ToolOutput };
type Call = { tool_name: string; tool_input: JsonRecord; agent_type?: string; cwd: string };
type PluginCtx = {
  location?: { directory?: string };
  event?: {
    subscribe: (opts: { types?: string[]; signal?: AbortSignal }) => AsyncIterable<{ type?: string; properties?: JsonRecord; data?: JsonRecord }>;
  };
  tool: {
    hook: {
      (name: "execute.before", callback: (event: ToolEvent) => Promise<void> | void): unknown;
      (name: "execute.after", callback: (event: AfterEvent, output?: ToolOutput) => Promise<void> | void): unknown;
    };
  };
};

/** Umbral de recorte, en caracteres, de la salida de una herramienta del chat raíz. */
export const OUTPUT_LIMIT = 10_000;
const HEAD_LINES = 40;
const TAIL_LINES = 20;
const OUTPUT_PREFIX = "delivery-workflow-output-";
const MAX_OUTPUT_FILES = 50;
const REDACTED = "[REDACTED]";

/** Sesiones hijas (subagentes), por `session.created` con `parentID`. */
const childSessions = new Set<string>();

/** Temporales creados por llamadas directas a `truncateOutput` sin instancia de plugin. */
const standaloneOutputFiles: string[] = [];

let projectDir = process.cwd();

function text(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}

// Copia de `maskSecrets` de setup-phoenix/scripts/telemetry/mask.mjs: `apply` instala el plugin
// sin las rutas del paquete, así que no puede importarlo en tiempo de ejecución.
const OBVIOUS_SECRETS = [
  /\bghp_[A-Za-z0-9_]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bgho_[A-Za-z0-9_]{20,}\b/g,
  /\bghu_[A-Za-z0-9_]{20,}\b/g,
  /\bghs_[A-Za-z0-9_]{20,}\b/g,
  /\bghr_[A-Za-z0-9_]{20,}\b/g,
  /\bglpat-[A-Za-z0-9_-]{20,}\b/g,
  /\bsk-[A-Za-z0-9]{20,}\b/g,
  /\bBearer\s+[A-Za-z0-9._\-+=/]{20,}\b/gi,
];

function parseEnvValues(envText: string | null): string[] {
  const values: string[] = [];
  if (!envText) return values;
  for (const raw of envText.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let value = m[2].trim().replace(/\s+#.*$/, "").trim();
    value = value.replace(/^(["'])(.*)\1$/, "$2");
    if (value.length >= 8) values.push(value);
  }
  return values;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function maskSecrets(value: string, envText: string | null): string {
  let masked = String(value);
  for (const re of OBVIOUS_SECRETS) masked = masked.replace(re, REDACTED);
  const envValues = parseEnvValues(envText).sort((a, b) => b.length - a.length);
  for (const secret of envValues) {
    if (!secret || secret.length < 8) continue;
    masked = masked.split(secret).join(REDACTED);
    try {
      masked = masked.replace(new RegExp(escapeRegExp(secret), "g"), REDACTED);
    } catch {
      /* ignore */
    }
  }
  return masked;
}

function readEnvText(): string | null {
  try {
    return readFileSync(join(projectDir, ".env"), "utf8");
  } catch {
    return null;
  }
}

function diagnostic(error: unknown): void {
  let detail = "error desconocido";
  try {
    detail = maskSecrets(String((error as Error)?.message ?? error), readEnvText());
  } catch {
    /* sin detalle */
  }
  try {
    process.stderr.write(`rules-guard: error propio, la salida pasa: ${detail}\n`);
  } catch {
    /* sin salida de diagnóstico */
  }
}

function completedResult(event: ToolEvent | undefined): ToolOutput | undefined {
  const after = event as AfterEvent | undefined;
  if (!after || after.status !== "completed") return undefined;
  return after.result && typeof after.result === "object" ? after.result : undefined;
}

function removeOutputFile(path: string): void {
  try {
    rmSync(path, { force: true });
  } catch {
    /* ignore */
  }
}

function writeFullOutput(content: string, files: string[]): string {
  const path = join(tmpdir(), `${OUTPUT_PREFIX}${Date.now()}-${randomBytes(8).toString("hex")}.txt`);
  try {
    writeFileSync(path, content, { encoding: "utf8", flag: "wx", mode: 0o600 });
    chmodSync(path, 0o600);
  } catch (error) {
    removeOutputFile(path);
    throw error;
  }
  files.push(path);
  while (files.length > MAX_OUTPUT_FILES) {
    const oldest = files.shift();
    if (oldest) removeOutputFile(oldest);
  }
  return path;
}

function cutTail(value: string, chars: number): string {
  return chars > 0 ? value.slice(-chars) : "";
}

/** Primeras ~40 líneas, línea de aviso con la ruta y últimas ~20 líneas, sin pasar del umbral. */
function buildTruncated(fullText: string, path: string): string {
  const markerMax = `… (${fullText.length} caracteres recortados; fichero completo: ${path})`;
  const budget = Math.max(0, OUTPUT_LIMIT - markerMax.length - 2);
  const lines = fullText.split("\n");
  let head: string;
  let tail: string;
  if (lines.length > HEAD_LINES + TAIL_LINES) {
    head = lines.slice(0, HEAD_LINES).join("\n");
    tail = lines.slice(-TAIL_LINES).join("\n");
    if (head.length + tail.length > budget) {
      const headBudget = Math.floor(budget * (2 / 3));
      head = head.slice(0, headBudget);
      tail = cutTail(tail, budget - headBudget);
    }
  } else {
    const headBudget = Math.floor(budget * 0.6);
    head = fullText.slice(0, headBudget);
    tail = cutTail(fullText, budget - headBudget);
  }
  const removed = fullText.length - head.length - tail.length;
  const marker = `… (${removed} caracteres recortados; fichero completo: ${path})`;
  return `${head}\n${marker}\n${tail}`;
}

/**
 * Recorta la salida de `shell` y `read` en la sesión raíz si supera `OUTPUT_LIMIT`, guardando el
 * texto íntegro enmascarado en un temporal. Devuelve la salida (mutada) o la original intacta si
 * no aplica o si un error propio impide recortar.
 */
export function truncateOutput(event: ToolEvent, output?: ToolOutput): ToolOutput | undefined {
  return truncateOutputWith(event, output, standaloneOutputFiles);
}

function truncateOutputWith(event: ToolEvent, output: ToolOutput | undefined, files: string[]): ToolOutput | undefined {
  try {
    const target = (output && typeof output === "object" ? output : undefined) ?? completedResult(event);
    if (!target) return output;
    const tool = text(event?.tool);
    if (tool !== "shell" && tool !== "read") return output;
    const sessionID = text(event?.sessionID);
    if (sessionID && childSessions.has(sessionID)) return output;
    const value = target.output;
    if (typeof value !== "string" || value.length <= OUTPUT_LIMIT) return output;

    const masked = maskSecrets(value, readEnvText());
    const path = writeFullOutput(masked, files);
    target.output = buildTruncated(masked, path);
    const metadata =
      target.metadata && typeof target.metadata === "object" && !Array.isArray(target.metadata) ? target.metadata : {};
    metadata.truncated = true;
    metadata.fullOutputPath = path;
    target.metadata = metadata;
    if (event && (event as AfterEvent).status === "completed" && output === undefined) {
      (event as AfterEvent).result = target;
    }
    return target;
  } catch (error) {
    diagnostic(error);
    return output;
  }
}

/** Traduce una herramienta de opencode a la llamada normalizada, o null si no se evalúa. */
export function toCall(event: ToolEvent, cwd: string): Call | null {
  const input = event.input && typeof event.input === "object" ? (event.input as JsonRecord) : {};
  const file = text(input.path) ?? text(input.filePath) ?? text(input.file_path);
  let call: Call | null = null;
  switch (event.tool) {
    case "shell":
      call = { tool_name: "Bash", tool_input: { command: input.command }, cwd };
      break;
    case "read":
      call = { tool_name: "Read", tool_input: { file_path: file }, cwd };
      break;
    case "write":
      call = { tool_name: "Write", tool_input: { file_path: file }, cwd };
      break;
    case "edit":
    case "patch":
      call = { tool_name: "Edit", tool_input: { file_path: file }, cwd };
      break;
    case "grep":
      call = { tool_name: "Grep", tool_input: { path: file }, cwd };
      break;
    case "subagent":
      call = { tool_name: "Task", tool_input: { subagent_type: text(input.agent), prompt: text(input.prompt) }, cwd };
      break;
    default:
      return null;
  }
  // `event.agent` no distingue chat principal de subagente: solo cuenta si la sesión es hija.
  const agent = text(event.agent);
  if (event.sessionID && childSessions.has(event.sessionID)) call.agent_type = agent ?? "subagent";
  return call;
}

export async function setup(ctx: PluginCtx) {
  const cwd = ctx.location?.directory || process.cwd();
  projectDir = cwd;
  const controller = new AbortController();
  const outputFiles: string[] = [];

  if (ctx.event?.subscribe) {
    void (async () => {
      try {
        for await (const event of ctx.event!.subscribe({ types: ["session.created"], signal: controller.signal })) {
          const props = (event.data ?? event.properties ?? {}) as JsonRecord;
          const sessionID = text(props.sessionID) ?? text(props.sessionId);
          if (sessionID && props.parentID) childSessions.add(sessionID);
        }
      } catch {
        /* abort */
      }
    })();
  }

  await ctx.tool.hook("execute.before", async (event) => {
    let reason: string | null = null;
    try {
      const call = toCall(event, cwd);
      if (!call) return;
      const guard = await import(new URL("./rules-guard.mjs", import.meta.url).href);
      reason = await guard.evaluate(call);
    } catch (error) {
      process.stderr.write(`rules-guard: error propio, la llamada pasa: ${(error as Error)?.stack ?? error}\n`);
      return;
    }
    if (reason) throw new Error(reason);
  });

  try {
    await ctx.tool.hook("execute.after", async (event, output) => {
      try {
        truncateOutputWith(event, output, outputFiles);
      } catch (error) {
        diagnostic(error);
      }
    });
  } catch (error) {
    // Un host sin `execute.after` no debe tumbar el plugin de reglas: la salida pasa sin recorte.
    diagnostic(error);
  }

  return () => {
    controller.abort();
    for (const file of outputFiles.splice(0)) removeOutputFile(file);
  };
}

/** Forma compatible con Plugin.define({ id, setup }) de OpenCode V2. */
export default { id, setup };
