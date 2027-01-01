// Plugin de opencode: traducción de `execute.before` a la llamada normalizada y rechazo lanzando un error,
// y recorte de salidas grandes de `shell` y `read` en la sesión raíz con `execute.after`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PLUGIN_DIR, apply } from "../.apm/skills/setup-rules-guard/scripts/setup-rules-guard.mjs";

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

/** Proyecto desechable con repositorio git y el plugin instalado por `apply`. */
const project = mkdtempSync(join(tmpdir(), "rules-guard-opencode-"));
git(project, "init", "-q", "-b", "main");
git(project, "config", "user.email", "t@example.com");
git(project, "config", "user.name", "t");
writeFileSync(join(project, "a.txt"), "a\n");
git(project, "add", "a.txt");
git(project, "commit", "-q", "-m", "init");
git(project, "update-ref", "refs/remotes/origin/main", "HEAD");
git(project, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
git(project, "update-ref", "refs/remotes/origin/staging", "HEAD");
git(project, "checkout", "-q", "-B", "work");
apply(project);
test.after(() => rmSync(project, { recursive: true, force: true }));

const plugin = await import(pathToFileURL(join(project, PLUGIN_DIR, "index.ts")).href);

/** Registra el plugin con un contexto falso y devuelve los hooks y el emisor de eventos de sesión. */
async function load() {
  const hooks = {};
  const queue = [];
  let wake;
  const ctx = {
    location: { directory: project },
    tool: { hook: (name, cb) => { assert.ok(name === "execute.before" || name === "execute.after", name); hooks[name] = cb; } },
    event: {
      subscribe: ({ signal }) => ({
        async *[Symbol.asyncIterator]() {
          while (!signal.aborted) {
            if (queue.length) yield queue.shift();
            else await new Promise((r) => { wake = r; setTimeout(r, 20); });
          }
        },
      }),
    },
  };
  const dispose = await plugin.default.setup(ctx);
  return {
    hook: hooks["execute.before"],
    after: hooks["execute.after"],
    emit: async (event) => { queue.push(event); wake?.(); await new Promise((r) => setTimeout(r, 80)); },
    dispose,
  };
}

const rejects = async (hook, event, rule) => {
  await assert.rejects(async () => hook(event), (error) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, new RegExp(`^${rule} ·`));
    return true;
  });
};

test("opencode_rechaza_lanzando_error", async () => {
  const { hook, dispose } = await load();
  try {
    assert.equal(plugin.id, "delivery-workflow.rules-guard");
    assert.equal(plugin.default.id, plugin.id);
    await rejects(hook, { tool: "shell", input: { command: "git push --force origin work" }, sessionID: "root" }, "R1");
    await hook({ tool: "shell", input: { command: "git status" }, sessionID: "root" });
    await rejects(hook, { tool: "shell", input: { command: "git add -A" }, sessionID: "root" }, "R3");
    await rejects(hook, { tool: "read", input: { filePath: ".env" }, sessionID: "root" }, "R5");
    await rejects(hook, { tool: "grep", input: { path: ".env" }, sessionID: "root" }, "R5");
    await hook({ tool: "read", input: { filePath: ".env.example" }, sessionID: "root" });
    await rejects(hook, { tool: "shell", input: { command: "sleep 30" }, sessionID: "root" }, "R6");
    await rejects(hook, { tool: "subagent", input: { agent: "code-tester", prompt: "sin bloque" }, sessionID: "root" }, "R7");
    const ok = "Issue: 390\nHuella: 1a2b\nRonda: 1\nTask: TASK-01\nReporte: /tmp/x.md";
    await hook({ tool: "subagent", input: { agent: "code-tester", prompt: ok }, sessionID: "root" });
    // Herramientas fuera de la lista pasan.
    await hook({ tool: "webfetch", input: { url: "https://x" }, sessionID: "root" });
  } finally {
    dispose();
  }
});

test("opencode_distingue_sesion_raiz_de_hija", async () => {
  const { hook, emit, dispose } = await load();
  try {
    await emit({ type: "session.created", properties: { sessionID: "child", parentID: "root" } });
    // En una sesión hija R6 calla y R8 mira el agente.
    await hook({ tool: "shell", input: { command: "sleep 30" }, sessionID: "child", agent: "code-tester" });
    await rejects(hook, { tool: "write", input: { filePath: join(project, "README.md") }, sessionID: "child", agent: "code-developer" }, "R8");
    await hook({ tool: "write", input: { filePath: join(project, "README.md") }, sessionID: "root", agent: "code-developer" });
    await rejects(hook, { tool: "shell", input: { command: "sleep 30" }, sessionID: "root", agent: "code-tester" }, "R6");
  } finally {
    dispose();
  }
});

test("opencode_traduce_herramientas", () => {
  const cwd = "/p";
  const t = (event) => plugin.toCall(event, cwd);
  assert.deepEqual(t({ tool: "shell", input: { command: "ls" } }), { tool_name: "Bash", tool_input: { command: "ls" }, cwd });
  assert.deepEqual(t({ tool: "read", input: { filePath: "a" } }).tool_input, { file_path: "a" });
  assert.equal(t({ tool: "write", input: { filePath: "a" } }).tool_name, "Write");
  assert.equal(t({ tool: "edit", input: { filePath: "a" } }).tool_name, "Edit");
  assert.equal(t({ tool: "patch", input: { filePath: "a" } }).tool_name, "Edit");
  assert.deepEqual(t({ tool: "grep", input: { path: "a" } }).tool_input, { path: "a" });
  assert.deepEqual(t({ tool: "subagent", input: { agent: "x", prompt: "p" } }), { tool_name: "Task", tool_input: { subagent_type: "x", prompt: "p" }, cwd });
  assert.equal(t({ tool: "otra", input: {} }), null);
  assert.equal("agent_type" in t({ tool: "shell", input: { command: "ls" }, sessionID: "s", agent: "x" }), false);
});

test("opencode_lee_los_campos_reales_de_opencode", () => {
  // Campos capturados con opencode 2.4.3: las herramientas de fichero usan `path`.
  const t = (event) => plugin.toCall(event, "/p");
  assert.deepEqual(t({ tool: "read", input: { path: ".env" } }).tool_input, { file_path: ".env" });
  assert.deepEqual(t({ tool: "write", input: { path: ".env", content: "x" } }).tool_input, { file_path: ".env" });
  assert.deepEqual(t({ tool: "edit", input: { path: ".env", oldString: "a", newString: "b" } }).tool_input, { file_path: ".env" });
  assert.deepEqual(t({ tool: "grep", input: { pattern: "x", path: ".env" } }).tool_input, { path: ".env" });
  assert.deepEqual(t({ tool: "shell", input: { command: "ls", timeout: 5 } }).tool_input, { command: "ls" });
  assert.deepEqual(t({ tool: "subagent", input: { agent: "x", description: "d", prompt: "p" } }).tool_input, { subagent_type: "x", prompt: "p" });
  assert.deepEqual(t({ tool: "read", input: { path: "real", filePath: "otro" } }).tool_input, { file_path: "real" });
});

test("opencode_error_propio_no_rechaza", async () => {
  const { hook, dispose } = await load();
  try {
    // Entrada que rompe la traducción: no lanza, pasa.
    await hook({ tool: "shell", input: null, sessionID: "root" });
    await hook({});
    await hook({ tool: "read", input: "no es objeto" });
  } finally {
    dispose();
  }
});

test("opencode_plugin_sin_reglas_junto_a_el_pasa", async () => {
  const lone = mkdtempSync(join(tmpdir(), "rules-guard-opencode-lone-"));
  try {
    mkdirSync(join(lone, "p"));
    writeFileSync(join(lone, "p", "index.ts"), readFileSync(join(project, PLUGIN_DIR, "index.ts")));
    const lonePlugin = await import(pathToFileURL(join(lone, "p", "index.ts")).href);
    let hook;
    await lonePlugin.default.setup({ location: { directory: lone }, tool: { hook: (name, cb) => { if (name === "execute.before") hook = cb; } } });
    await hook({ tool: "shell", input: { command: "git push --force" } });
  } finally {
    rmSync(lone, { recursive: true, force: true });
  }
});

/** Salida grande de ~60.000 caracteres, en 700 líneas. */
const bigText = () => {
  const rows = [];
  for (let i = 0; i < 700; i++) rows.push(`linea ${i} ${"x".repeat(80)}`);
  return rows.join("\n");
};

test("opencode_recorta_salida_grande_en_sesion_raiz", async () => {
  const { after, dispose } = await load();
  try {
    const secret = `ghp_${"a1B2c3D4e5".repeat(3)}`;
    const full = bigText().replace("linea 350", `token ${secret} linea 350`);
    assert.ok(full.length > 60000);
    const output = { output: full };
    await after({ tool: "shell", sessionID: "root" }, output);
    const truncated = output.output;
    assert.ok(truncated.length <= 10000);
    assert.match(truncated, /^linea 0 /m);
    assert.match(truncated, /linea 699 /);
    assert.ok(!truncated.includes(secret));
    assert.match(truncated, /… \(\d+ caracteres recortados; fichero completo: .+\)/);
    const path = output.metadata.fullOutputPath;
    assert.equal(output.metadata.truncated, true);
    assert.ok(path.startsWith(tmpdir()));
    assert.equal(statSync(path).mode & 0o777, 0o600);
    const saved = readFileSync(path, "utf8");
    assert.equal(saved, full.split(secret).join("[REDACTED]"));
    assert.ok(saved.includes("token [REDACTED] linea 350"));
    rmSync(path);
    // El host también puede traer la salida en el evento, sin segundo argumento.
    const event = { tool: "read", sessionID: "root", status: "completed", result: { output: bigText() } };
    plugin.truncateOutput(event);
    assert.equal(event.result.metadata.truncated, true);
    assert.ok(event.result.output.length <= 10000);
    rmSync(event.result.metadata.fullOutputPath);
  } finally {
    dispose();
  }
});

test("opencode_no_recorta_en_sesion_hija", async () => {
  const { after, emit, dispose } = await load();
  try {
    await emit({ type: "session.created", properties: { sessionID: "child-trunc", parentID: "root" } });
    const full = bigText();
    const output = { output: full };
    await after({ tool: "shell", sessionID: "child-trunc" }, output);
    assert.equal(output.output, full);
    assert.equal(output.metadata, undefined);
  } finally {
    dispose();
  }
});

test("opencode_no_recorta_salida_pequena", async () => {
  const { after, dispose } = await load();
  try {
    const full = "z".repeat(9000);
    const output = { output: full };
    await after({ tool: "shell", sessionID: "root" }, output);
    assert.equal(output.output, full);
    assert.equal(output.metadata, undefined);
    // Justo en el umbral tampoco recorta.
    const limit = { output: "z".repeat(10000) };
    await after({ tool: "shell", sessionID: "root" }, limit);
    assert.equal(limit.output, "z".repeat(10000));
  } finally {
    dispose();
  }
});

test("opencode_error_propio_en_recorte_no_rompe", async () => {
  const { after, dispose } = await load();
  const token = `sk-${"z9y8x7w6v5".repeat(3)}`;
  const original = process.stderr.write;
  const writes = [];
  process.stderr.write = (chunk) => { writes.push(String(chunk)); return true; };
  try {
    // Leer la salida lanza: el hook escribe el diagnóstico enmascarado y pasa la salida.
    const broken = {};
    Object.defineProperty(broken, "output", { get: () => { throw new Error(`fallo con ${token}`); } });
    await after({ tool: "shell", sessionID: "root" }, broken);
    const joined = writes.join("");
    assert.ok(joined.includes("rules-guard: error propio, la salida pasa"));
    assert.ok(!joined.includes(token));
    assert.ok(joined.includes("[REDACTED]"));
  } finally {
    process.stderr.write = original;
    dispose();
  }
});

test("opencode_no_recorta_herramientas_fuera_de_alcance", async () => {
  const { after, dispose } = await load();
  try {
    const full = bigText();
    for (const tool of ["edit", "write", "patch", "grep", "subagent", "webfetch"]) {
      const output = { output: full };
      await after({ tool, sessionID: "root" }, output);
      assert.equal(output.output, full);
      assert.equal(output.metadata, undefined);
    }
    // CB-01: una salida que no es texto tampoco se recorta.
    for (const value of [{ lineas: 1 }, ["texto"], null, 42]) {
      const output = { output: value };
      await after({ tool: "shell", sessionID: "root" }, output);
      assert.equal(output.output, value);
      assert.equal(output.metadata, undefined);
    }
  } finally {
    dispose();
  }
});

test("opencode_acota_los_temporales_a_50_y_borra_el_mas_antiguo", async () => {
  const { after, dispose } = await load();
  const prefixed = () => readdirSync(tmpdir()).filter((name) => name.startsWith("delivery-workflow-output-"));
  const before = prefixed().length;
  const paths = [];
  try {
    // 52 recortes seguidos: con el 51 se borra el primero y quedan acotados a 50.
    for (let i = 0; i < 52; i++) {
      const output = { output: bigText() };
      await after({ tool: "shell", sessionID: "root" }, output);
      paths.push(output.metadata.fullOutputPath);
    }
    assert.throws(() => statSync(paths[0]));
    assert.throws(() => statSync(paths[1]));
    assert.ok(statSync(paths[51]).isFile());
    assert.equal(prefixed().length, before + 50);
  } finally {
    dispose();
    // El `dispose` de la instancia borra los temporales que quedan.
    assert.equal(prefixed().length, before);
  }
});

test("opencode_stderr_roto_no_interrumpe_ni_altera_la_salida", async () => {
  const { after, dispose } = await load();
  const token = `sk-${"q2w3e4r5t6".repeat(3)}`;
  const original = process.stderr.write;
  process.stderr.write = () => { throw new Error("stderr roto"); };
  try {
    // El diagnóstico no puede escribir y aun así la llamada sigue y la salida pasa intacta.
    const broken = {};
    Object.defineProperty(broken, "output", { get: () => { throw new Error(`fallo con ${token}`); } });
    await after({ tool: "shell", sessionID: "root" }, broken);
    assert.equal(broken.metadata, undefined);
    // La salida no se toca: leerla sigue lanzando lo mismo.
    await assert.rejects(async () => broken.output, /fallo con/);
    // El hook sigue funcionando después del fallo de stderr: el siguiente recorte sale bien.
    const output = { output: bigText() };
    await after({ tool: "shell", sessionID: "root" }, output);
    assert.equal(output.metadata.truncated, true);
    assert.ok(output.output.length <= 10000);
  } finally {
    process.stderr.write = original;
    dispose();
  }
});
