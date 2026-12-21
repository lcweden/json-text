# Project Guidelines

`json-text` is an RFC 8259 compliant, streaming-capable JSON text library built with Deno and
TypeScript, operating directly on UTF-8 `Uint8Array` chunks.

## Tooling & Commands

- Type check & format check: `deno task check` (`deno check && deno fmt --check`)
- Lint & doc lint: `deno task lint` (`deno lint && deno doc --lint src`)
- Test & coverage: `deno task test` (`deno test --clean --coverage`)
- Format: `deno task format`
- Import aliases (defined in `deno.json`):
  - Use `#src/` for internal imports inside `src/`.
  - Use `@src/` for source imports inside `tests/`.
  - Use `@std/expect` for test assertions.
  - Always use `import type` for type-only imports.

## Directory & Module Architecture

- `src/common/`: Cross-module shared.
- `src/core/`: Public RFC 8259 JSON-text I/O classes.
- `src/extensions/`: Standalone RFC extensions (e.g., RFC 6901 `JSONPointer`).
- `src/modules/`: Internal stateful building blocks.
- `src/utils/`: Stateless byte-level helper functions.
- `src/index.ts`: Public package entrypoint (`exports["."]`).

## Core Design Principles

### 1. RFC Fidelity

- Follow RFC 8259 terminology verbatim.
- Do not invent non-standard state code constants or meta-abstractions when RFC terminology
  suffices.

### 2. Strict CQS & Atomicity

- Separate read-only queries and assertions from state-mutating transitions; queries and assertions
  must never mutate state.
- Validate syntax and capacity invariants before mutating state (strong exception safety).
- Keep `JSONLexer` non-throwing (`> 0` consumed, `0` incomplete, `-1` invalid); centralize error
  throwing in grammar, scope, and public API layers.

### 3. Options Delegation & Explicit Initialization

- Each module owns the defaults and validation of only its own options; orchestrators pass `options`
  directly to internal submodules without re-wrapping.
- Do not use `= {}` default parameters.
- Validate `options` (non-null object, field types, value ranges) before assigning `#` private
  fields.
- Declare public `*Options` types explicitly rather than intersecting unexported internal option
  types.

### 4. Native Web APIs & Minimal Surface

- Prefer configured standard Web API instances (e.g., `TextDecoder`) over thin wrapper utilities.
- Avoid speculative unused APIs (YAGNI).

## Naming, Ordering & Formatting Conventions

- **Class prefixes**:
  - `JSONText*` for UTF-8 JSON-text I/O and stream pipelines (`JSONTextReader`, `JSONTextWriter`,
    `JSONTextSelectorStream`).
  - `JSON*` for RFC standard concepts and specs (`JSONStructuralCharacter`, `JSONPrimitiveValue`,
    `JSONStructuredValue`, `JSONPointer`, `JSONPath`).
- **Internal classes**: Explicit domain-qualified nouns (`ByteBuffer`, `ByteStitcher`,
  `JSONFormatter`, `JSONGrammar`, `JSONLexer`, `JSONNameScope`).
- **Filenames**: Match class names 1-to-1 in kebab-case across `src/` and `tests/` (e.g.,
  `json-text-reader.ts` ↔ `json-text-reader.test.ts`, `json-name-scope.ts` ↔
  `json-name-scope.test.ts`).
- **Options**: Prefer positive boolean names defaulting to strict `true` where natural
  (`uniqueNames`) to avoid double negation. Use RFC `name` / `property name` terminology
  consistently across options, methods, error messages, and docs.
- **Variables & parameters**:
  - `bytes`: general `Uint8Array` byte buffer parameter.
  - `chunk`: incoming streaming `Uint8Array` chunk.
  - `start` / `end`: slice bounds (matching `subarray( start, end )`).
  - `offset`: byte offset parameter or absolute stream offset getter; `#position`: cursor within
    active view.
- **Member ordering**: Keep imports, `#` private fields, getters, and methods in alphabetical order
  (`constructor` placed right after fields).
- **Formatting** (enforced by `deno.json`):
  - 2-space indent, 100-char line width, double quotes, semicolons, `spaceAround: true`,
    `useBraces: "always"`.
  - Keep inline hex byte comments (`0x5B /* [ */`) rather than introducing large ASCII constant
    tables.

## Documentation Style

- Always use multi-line `/**\n * ...\n */` blocks, including for private `#` fields.
- Summaries must end with a period (`.`):
  - Classes, types, constants: noun phrases.
  - Constructors: `Initialize a new instance of the <Class> class.`
  - Getters: `Get ...` (do not add `@returns` on getters).
  - Methods & functions: imperative verbs (`Assert ...`, `Advance ...`, `Consume ...`, `Record ...`,
    `Escape ...`).
- Tag order: `@param` → `@returns` → `@throws` → `@default` → `@see` → `@example`.
- RFC references: `@see {@link https://www.rfc-editor.org/info/rfc8259 | RFC 8259}`.
- Include `@example` on public API classes (`src/core/*`, `src/extensions/*`); omit on internal
  modules.
- Do not add `@private` (native `#` is used) or `@internal`.
- Add `@module` when populating public entrypoints such as `src/index.ts`.

## Testing Conventions

- Use `Deno.test` with `@std/expect` and nested `test.step`:
  - `Deno.test("[unit] <module>")`, `Deno.test("[integration] <module>")`,
    `Deno.test("[e2e] <module>")`,
  - `test.step("[scenario] <group>")`
  - `test.step("[case] should <expected behavior>")`
- Always cover constructor option validation (`null`, non-object, wrong type, out-of-range), error
  atomicity (state remains uncorrupted after thrown errors), and incremental chunk boundary
  resumption.
