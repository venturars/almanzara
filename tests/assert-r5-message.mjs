// Mensaje de rechazo de R5 compartido por los tests del guardián de reglas.
import assert from "node:assert/strict";

export const R5_MESSAGE = [
  /^R5 ·/,
  /lo leen los scripts/,
  /gh\.sh/,
  /check-status/,
  /issue-spec/,
  /manifiesto/,
  /API pública/,
  /sin abrirlo/,
  /nunca el valor/,
];

export function assertR5Message(text) {
  for (const pattern of R5_MESSAGE) assert.match(text, pattern);
}
