import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../.apm/skills/docs-review/scripts/docs-review.mjs";

function project({ git = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), "docs-review-"));
  if (git) execFileSync("git", ["init", "-q"], { cwd: root });
  return root;
}
const put = (root, file, text = "") => {
  mkdirSync(join(root, file, ".."), { recursive: true });
  writeFileSync(join(root, file), text);
};
const detect = (root) => JSON.parse(run(["detect", "--root", root]));

const README_OK = `# Demo

App de ejemplo en una frase.

## Requisitos

Node 24.

## Arranque local

\`\`\`bash
npm ci
docker compose up -d
cp .env.example .env
\`\`\`

## Configuración en .env

| Grupo | Variables | Para qué |
| --- | --- | --- |
| Servidor | PORT | Puerto de la API. |

## Comprobaciones

\`\`\`bash
# tests
npm test
# lint
npm run lint
\`\`\`

## Documentación

- [AGENTS.md](AGENTS.md): reglas para agentes.
`;

const README_MINIMAL = `# Demo

App de ejemplo en una frase.

## Requisitos

Node 24.

## Arranque local

\`\`\`bash
npm ci
\`\`\`

## Comprobaciones

\`\`\`bash
npm test
\`\`\`
`;

const CONTRIBUTING_OK = `# Cómo contribuir a demo

## Contexto

Proyecto demo. Lee [README.md](../README.md).

## Reglas que no se rompen

Trabaja desde una issue.

## Qué cambios se aceptan

Correcciones y mejoras acotadas.

## Flujo de trabajo

1. Issue.
2. Rama.
3. Pull request.

## Comprobaciones antes de pedir revisión

\`npm test\`

## Licencia

Ver [LICENSE](../LICENSE).
`;

test("detect en un proyecto vacío marca ausentes y agents con hint", () => {
  const root = project({ git: true });
  const r = detect(root);
  assert.equal(r.files.readme.state, "ausente");
  assert.equal(r.files.license.state, "ausente");
  assert.equal(r.files.agents.state, "ausente");
  assert.equal(r.files.agents.delegated, "setup-constitution");
});

test("write crea docs/CONTRIBUTING.md si existe docs/", () => {
  const root = project();
  put(root, "README.md", "# R\n");
  put(root, "LICENSE", "lic\n");
  mkdirSync(join(root, "docs"));
  const from = join(root, "contrib.md");
  writeFileSync(from, CONTRIBUTING_OK);
  const r = JSON.parse(run(["write", "--doc", "contributing", "--from", from, "--root", root]));
  assert.equal(r.result, "creado");
  assert.equal(r.file, "docs/CONTRIBUTING.md");
  assert.ok(existsSync(join(root, "docs", "CONTRIBUTING.md")));
});

test("detect reconoce CHANGES.md como changelog", () => {
  const root = project();
  put(root, "CHANGES.md", "# Cambios\n");
  const r = detect(root);
  assert.equal(r.files.changelog.state, "existe");
  assert.equal(r.files.changelog.file, "CHANGES.md");
});

test("write crea README y conserva si ya existe", () => {
  const root = project();
  put(root, "AGENTS.md", "# Agentes\n");
  const from = join(root, "readme-fill.md");
  writeFileSync(from, README_OK);
  const created = JSON.parse(run(["write", "--doc", "readme", "--from", from, "--root", root]));
  assert.equal(created.result, "creado");
  assert.ok(existsSync(join(root, "README.md")));
  const again = JSON.parse(run(["write", "--doc", "readme", "--from", from, "--root", root]));
  assert.equal(again.result, "conservado");
});

test("write crea README slim con las secciones nuevas", () => {
  const root = project();
  put(root, "AGENTS.md", "# Agentes\n");
  const from = join(root, "readme-slim.md");
  writeFileSync(from, README_OK);
  const r = JSON.parse(run(["write", "--doc", "readme", "--from", from, "--root", root]));
  assert.equal(r.result, "creado");
  const text = readFileSync(join(root, "README.md"), "utf8");
  const headings = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  assert.deepEqual(headings, [
    "Requisitos",
    "Arranque local",
    "Configuración en .env",
    "Comprobaciones",
    "Documentación",
  ]);
  assert.match(text, /^# Demo\n\nApp de ejemplo/);
  assert.doesNotMatch(text, /## Cuando algo falla|## Desarrollo con agentes/);
  assert.doesNotMatch(text, /^### \d\./m);
  assert.ok(!text.includes("No aplica"));
});

test("write no crea CHANGELOG si existe CHANGES.md", () => {
  const root = project();
  put(root, "CHANGES.md", "# Historial\n");
  const from = join(root, "cl.md");
  writeFileSync(
    from,
    `# Historial

## Sin publicar

### Añadido

- Inicial.
`,
  );
  const r = JSON.parse(run(["write", "--doc", "changelog", "--from", from, "--root", root]));
  assert.equal(r.result, "conservado");
  assert.equal(existsSync(join(root, "CHANGELOG.md")), false);
});

test("write rechaza placeholders y comentarios HTML", () => {
  for (const [extra, pattern] of [
    ["\nTODO\n", /placeholders/],
    ["\n<!-- nota -->\n", /comentarios HTML/],
  ]) {
    const root = project();
    put(root, "AGENTS.md", "# Agentes\n");
    const from = join(root, "bad.md");
    writeFileSync(from, `${README_OK}${extra}`);
    assert.throws(() => run(["write", "--doc", "readme", "--from", from, "--root", root]), pattern);
    assert.equal(existsSync(join(root, "README.md")), false);
  }
});

test("write acepta README sin las secciones opcionales", () => {
  const root = project();
  const from = join(root, "min.md");
  writeFileSync(from, README_MINIMAL);
  const r = JSON.parse(run(["write", "--doc", "readme", "--from", from, "--root", root]));
  assert.equal(r.result, "creado");
  assert.ok(existsSync(join(root, "README.md")));
});

test("write rechaza secciones fuera de la plantilla y no escribe", () => {
  const root = project();
  put(root, "AGENTS.md", "# Agentes\n");
  const from = join(root, "extra.md");
  writeFileSync(from, `${README_OK}\n## Cuando algo falla\n\nRevisa los logs.\n`);
  assert.throws(
    () => run(["write", "--doc", "readme", "--from", from, "--root", root]),
    /Cuando algo falla fuera de la plantilla/,
  );
  assert.equal(existsSync(join(root, "README.md")), false);
});

test("write rechaza cifras volátiles en texto y en comentarios de comandos", () => {
  for (const body of [
    `${README_OK}\n21 tablas, 8 migraciones.\n`,
    README_OK.replace("npm test", "npm test # 576 tests"),
  ]) {
    const root = project();
    put(root, "AGENTS.md", "# Agentes\n");
    const from = join(root, "volatile.md");
    writeFileSync(from, body);
    assert.throws(() => run(["write", "--doc", "readme", "--from", from, "--root", root]), /cifra volátil/i);
    assert.equal(existsSync(join(root, "README.md")), false);
  }
});

test("write rechaza la línea de docs/ERD.md con tablas y migraciones", () => {
  const root = project();
  put(root, "AGENTS.md", "# Agentes\n");
  const from = join(root, "erd.md");
  writeFileSync(
    from,
    `${README_OK}- [docs/ERD.md](docs/ERD.md) — diagrama entidad-relación, 21 tablas, 8 migraciones\n`,
  );
  assert.throws(() => run(["write", "--doc", "readme", "--from", from, "--root", root]), /cifra volátil/i);
  assert.equal(existsSync(join(root, "README.md")), false);
});

test("write acepta cifras en código que no son comentario", () => {
  const root = project();
  put(root, "AGENTS.md", "# Agentes\n");
  const from = join(root, "code.md");
  writeFileSync(from, README_OK.replace("npm test", 'echo "576 tests"'));
  const r = JSON.parse(run(["write", "--doc", "readme", "--from", from, "--root", root]));
  assert.equal(r.result, "creado");
});

test("write acepta cifras con # dentro de comillas en un bloque de código", () => {
  for (const command of ["echo '# 576 tests'", 'echo "# 576 tests"']) {
    const root = project();
    put(root, "AGENTS.md", "# Agentes\n");
    const from = join(root, "quoted.md");
    writeFileSync(from, README_OK.replace("npm test", command));
    const r = JSON.parse(run(["write", "--doc", "readme", "--from", from, "--root", root]));
    assert.equal(r.result, "creado");
  }
});

test("detect sugiere enlaces rotos en ficheros existentes", () => {
  const root = project();
  put(root, "README.md", "# X\n\nVer [faltante](no-existe.md).\n");
  const sug = detect(root).files.readme.suggestions;
  assert.ok(sug.some((s) => s.includes("Enlace roto")));
});

test("detect sugiere secciones fuera de plantilla y cifras volátiles sin editar", () => {
  const root = project();
  put(root, "AGENTS.md", "# Agentes\n");
  const original = `${README_OK.replace("npm test", "npm test # 576 tests")}\n## Cuando algo falla\n\nRevisa los logs.\n`;
  put(root, "README.md", original);
  const sug = detect(root).files.readme.suggestions;
  assert.ok(sug.some((s) => s.includes("Cuando algo falla")));
  assert.ok(sug.some((s) => /cifra volátil/i.test(s)));
  assert.equal(readFileSync(join(root, "README.md"), "utf8"), original);
});

test("la skill tiene ficheros esperados y cabecera válida", () => {
  const dir = join(import.meta.dirname, "..", ".apm", "skills", "docs-review");
  for (const f of [
    "SKILL.md",
    "scripts/docs-review.mjs",
    "assets/README.template.md",
    "assets/LICENSE.template",
  ]) {
    assert.ok(existsSync(join(dir, f)), f);
  }
  const skill = readFileSync(join(dir, "SKILL.md"), "utf8").replace(/\r/g, "");
  assert.match(skill, /^---\nname: docs-review\ndescription: /);
});