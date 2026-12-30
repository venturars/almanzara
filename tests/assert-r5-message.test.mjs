// El mensaje de R5 es uno solo: el módulo compartido y los cuatro ficheros que lo importan.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { R5_MESSAGE, assertR5Message } from "./assert-r5-message.mjs";
import { check as checkR5 } from "../rules-guard-codex/.apm/hooks/scripts/rules/r5-env-file.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const GUARD_TESTS = [
  "tests/rules-guard.test.mjs",
  "tests/rules-guard-codex.test.mjs",
  "tests/rules-guard-cursor.test.mjs",
  "tests/rules-guard-opencode.test.mjs",
];

test("el módulo compartido exporta el mensaje y su aserción", () => {
  assert.ok(Array.isArray(R5_MESSAGE) && R5_MESSAGE.every((p) => p instanceof RegExp), "R5_MESSAGE es una lista de patrones");
  assert.equal(typeof assertR5Message, "function", "assertR5Message es una función");
  const real = checkR5({ tool: "Read", input: { file_path: ".env" }, commands: [] });
  assertR5Message(real);
  assert.throws(() => assertR5Message("otro texto"), "falla con un texto que no es el mensaje");
});

test("el mensaje compartido describe el rechazo real de R5 en las tres vías", () => {
  const vías = [
    checkR5({ tool: "Read", input: { file_path: ".env" }, commands: [] }),
    checkR5({ tool: "Bash", input: { command: "cat .env" }, commands: [{ argv: ["cat", ".env"] }] }),
    checkR5({ tool: "Grep", input: { path: ".env" }, commands: [] }),
  ].filter((m) => m !== null);
  assert.equal(vías.length, 3, "las tres vías devuelven mensaje");
  for (const message of vías) assertR5Message(message);
  assert.ok(vías.every((m) => m === vías[0]), "las tres vías comparten el mismo mensaje");
});

test("los cuatro ficheros de tests importan el módulo y no tienen copias locales", () => {
  for (const file of GUARD_TESTS) {
    const text = readFileSync(join(root, file), "utf8");
    assert.match(text, /import \{ assertR5Message(?:, R5_MESSAGE)? \} from "\.\/assert-r5-message\.mjs";/, `${file}: importa el módulo compartido`);
    assert.doesNotMatch(text, /(const|function|let)\s+(R5_MESSAGE|assertR5Message)\b/, `${file}: sin copia local del mensaje ni de la aserción`);
  }
  const shared = readFileSync(join(root, "tests/assert-r5-message.mjs"), "utf8");
  assert.match(shared, /export const R5_MESSAGE/, "el módulo exporta R5_MESSAGE una sola vez");
  assert.match(shared, /export function assertR5Message/, "el módulo exporta assertR5Message una sola vez");
});
