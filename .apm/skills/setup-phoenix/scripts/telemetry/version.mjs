// Versión del paquete: apm.lock.yaml del consumidor, o apm.yml en este repo.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const PACKAGE_NAME = "delivery-workflow";
// Se conserva la coordenada anterior para leer lockfiles de proyectos que ya tenían instalado el paquete.
const PACKAGE_REPOS = new Set(["venturars/almanzara", "venturars/delivery-workflow"]);

const VERSION = /^\s*version:\s*["']?([0-9]+\.[0-9]+\.[0-9]+)/m;
const NAME = /^\s*name:\s*["']?([^\s"']+)/m;
const REPO = /^\s*repo_url:\s*["']?([^\s"']+)/m;

function readText(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

function versionFromApmYml(text) {
  if (!text) return null;
  const m = /^version:\s*["']?([0-9]+\.[0-9]+\.[0-9]+)["']?\s*$/m.exec(text);
  return m?.[1] ?? null;
}

function repoIsPackage(repo) {
  const path = repo
    .replace(/#.*$/, "")
    .replace(/^[a-z+]+:\/\/[^/]+\//i, "")
    .replace(/^[^/]+@[^:]+:/, "")
    .replace(/\/+$/, "")
    .replace(/\.git$/i, "");
  return PACKAGE_REPOS.has(path);
}

// Entradas de `dependencies:`, cortadas por la sangría de los elementos de lista, no por una clave concreta.
function dependencyBlocks(text) {
  const blocks = [];
  let inDeps = false;
  let baseIndent = null;
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    if (!inDeps) {
      if (/^dependencies:[ \t]*(?:#.*)?$/.test(line)) inDeps = true;
      continue;
    }
    if (/^\S/.test(line) && !/^-[ \t]/.test(line)) break;
    const item = /^([ \t]*)-[ \t]/.exec(line);
    if (item) {
      const indent = item[1].length;
      if (baseIndent === null || indent <= baseIndent) {
        baseIndent = indent;
        current = [line.slice(item[0].length)];
        blocks.push(current);
        continue;
      } else if (current) {
        current.push(line);
        continue;
      }
    }
    if (current) current.push(line);
  }
  return blocks;
}

function versionNearExact(text, needle) {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(
    `(?:^|[\\s/"'])${escaped}(?:[.][gG][iI][tT])?(?=$|[\\s"'#])[\\s\\S]{0,200}?version:\\s*["']?([0-9]+\\.[0-9]+\\.[0-9]+)`,
    "m",
  );
  return re.exec(text)?.[1] ?? null;
}

function versionFromLock(text) {
  if (!text) return null;
  let fromRepo = null;
  for (const block of dependencyBlocks(text)) {
    const body = block.join("\n");
    const version = VERSION.exec(body)?.[1];
    if (!version) continue;
    if (NAME.exec(body)?.[1] === PACKAGE_NAME) return version;
    const repo = REPO.exec(body)?.[1];
    if (!fromRepo && repo && repoIsPackage(repo)) fromRepo = version;
  }
  if (fromRepo) return fromRepo;
  // Respaldo: coincidencia exacta del nombre o de las coordenadas completas cerca de una versión.
  const looseName = versionNearExact(text, `name: ${PACKAGE_NAME}`);
  if (looseName) return looseName;
  for (const repo of PACKAGE_REPOS) {
    const found = versionNearExact(text, repo);
    if (found) return found;
  }
  return null;
}

/**
 * Resuelve la versión de delivery-workflow en el proyecto.
 * Preferencia: apm.lock.yaml → apm.yml (este repo / manifiesto local).
 */
export function resolvePackageVersion(cwd = process.cwd()) {
  const lockCandidates = ["apm.lock.yaml", "apm.lock"];
  for (const name of lockCandidates) {
    const path = join(cwd, name);
    if (!existsSync(path)) continue;
    const v = versionFromLock(readText(path));
    if (v) return v;
  }
  const yml = join(cwd, "apm.yml");
  if (existsSync(yml)) {
    const v = versionFromApmYml(readText(yml));
    if (v) return v;
  }
  return null;
}
