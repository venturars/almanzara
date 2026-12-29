# Nombre del proyecto

<!-- Una o dos frases: qué hace el repo, para quién y la garantía o el límite principal. Patrón: github.com/venturars/swap-p2p-crypto-assets-helper -->

## Requisitos

<!-- Herramientas y versiones mínimas. Enlaza la instalación oficial (uv, Node, Docker…). Indica si hace falta un navegador, API keys o servicios locales. -->

## Arranque local

<!-- Puesta en marcha en un único bloque bash de tres a cinco líneas en orden: copiar .env.example a .env, instalar dependencias, migrar si aplica y lanzar. Sin subapartados ### ni pasos numerados. Seguido de una o dos frases sobre qué abre y dónde viven los datos. -->

```bash
<!-- cp .env.example .env si hay variables de entorno. -->
<!-- Dependencias del manifiesto (uv sync, npm ci…). -->
<!-- Migraciones si aplican (alembic upgrade head, etc.). -->
<!-- Lanzar (uv run uvicorn …, npm run dev…). -->
```

## Configuración en .env

<!-- Opcional: omite esta sección si el proyecto no usa variables de entorno. Tabla de grupos de variables esenciales, no enumeración exhaustiva. Remite a .env.example para el detalle de cada variable y enlaza al cuaderno o doc del procedimiento si hace falta. Explica la prioridad de .env frente al entorno del proceso y que .env no va a git. Avisos en blockquote si hay telemetría o datos personales en la nube. -->

| Grupo | Variables | Para qué |
| --- | --- | --- |
| <!-- Grupo | variables esenciales | uso en una frase. --> |

## Comprobaciones

<!-- Comandos de linter, formato, tests y migración en un único bloque bash, con un comentario de qué hace cada comando. Sin cifras de recuento. -->

```bash
# linter
<!-- Comando de lint del manifiesto (p. ej. uv run ruff check .). -->
# formato
<!-- Comando de formato del manifiesto (p. ej. uv run ruff format --check .). -->
# tests
<!-- Comando de tests del manifiesto (p. ej. uv run pytest). -->
# migración
<!-- Comando de migración del manifiesto (p. ej. uv run alembic check). -->
```

## Documentación

<!-- Opcional: omite esta sección si no hay más documentos que enlazar. Lista con guiones y enlaces relativos; una línea de propósito por documento, sin cifras ni estado. Puede cerrarse con una frase de límite del producto si aplica. -->

- [`docs/CONSTITUTION.md`](docs/CONSTITUTION.md): objetivo, alcance, principios y datos personales.
- [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md): cómo proponer cambios.
- [`AGENTS.md`](AGENTS.md): reglas para agentes de IA.
<!-- Añade CONFIGURATION, USAGE, COMMANDS, ARCHITECTURE, STYLE, etc. según existan o vayan a crearse con otras skills. -->
