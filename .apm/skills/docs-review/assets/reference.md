# Referencia de documentación de raíz

Patrón tomado de [venturars/swap-p2p-crypto-assets-helper](https://github.com/venturars/swap-p2p-crypto-assets-helper): README breve, NOTICE, LICENSE y contribución en `docs/` cuando existe la carpeta.

## README: secciones `##`

| Sección | Uso |
| --- | --- |
| *(párrafo tras el título)* | Qué es el repo, para quién y la garantía o el límite principal (una o dos frases). |
| `## Requisitos` | Herramientas, runtime, servicios externos; enlaces a instalación oficial. |
| `## Arranque local` | Puesta en marcha en un único bloque `bash` de tres a cinco líneas en orden: copiar `.env.example`, instalar, migrar si aplica y lanzar. Sin subapartados `###`. Seguido de una o dos frases sobre qué abre y dónde viven los datos. |
| `## Configuración en .env` | Opcional. Tabla de grupos de variables esenciales; remite a `.env.example` para el detalle y enlaza al cuaderno o doc del procedimiento si hace falta. Prioridad de `.env` frente al entorno del proceso y aviso de que `.env` no va a git. |
| `## Comprobaciones` | Comandos de linter, formato, tests y migración en un único bloque `bash`, con un comentario de qué hace cada comando y sin cifras de recuento. |
| `## Documentación` | Opcional. Lista de enlaces a `docs/*.md` y `AGENTS.md` con una línea de propósito cada uno. |

`## Configuración en .env` y `## Documentación` se omiten si no aplican. Una sección sin datos no se rellena con «No aplica».

## Estilo del README

- Tablas markdown para los grupos de variables en `## Configuración en .env`; sin tabla de códigos de error.
- Bloques `> **Aviso**` para riesgos legales, términos de terceros o datos sensibles cuando aplique.
- Comandos en fences con el gestor real del repo (`uv`, `docker compose`, scripts en `scripts/`).
- Sin recuentos de tests, tablas, migraciones o contratos; sin tutoriales paso a paso de servicios externos o de migración; sin enumeración exhaustiva de variables; sin descripciones de funcionalidades ni cuadernos; sin estado de fases.
- La licencia SPDX y el texto completo viven en `LICENSE` y `NOTICE`; el README no necesita sección `## Licencia` salvo que el equipo quiera una línea al pie (fork, autor upstream).

## Otros ficheros de raíz

| Fichero | Uso |
| --- | --- |
| `LICENSE` | Texto completo de la licencia elegida por el equipo (no la deduzcas). |
| `NOTICE` | Tres líneas: nombre del proyecto, copyright con «y los colaboradores de …», URL del repo. |
| `docs/CONTRIBUTING.md` | Contribución completa si existe `docs/`; no suele haber `CONTRIBUTING.md` en raíz. |
| `CHANGELOG.md` / `CHANGES.md` | Opcional salvo que el equipo lo pida. |
| `SECURITY.md`, `CODE_OF_CONDUCT.md` | Opcionales en raíz. |
| `AGENTS.md` | Lo crea `setup-constitution`, no `docs-review`. |

## CONTRIBUTING en `docs/`

Estructura habitual: Contexto → Reglas → Qué cambios se aceptan → Flujo → Comprobaciones → Convenciones de commits → Cómo se escribe el código → Licencia y NOTICE si aplica.
