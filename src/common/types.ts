/**
 * JSON structural character token kinds.
 *
 * Structural characters:
 * - `"begin-array"`: Left square bracket (`[`)
 * - `"begin-object"`: Left curly bracket (`{`)
 * - `"end-array"`: Right square bracket (`]`)
 * - `"end-object"`: Right curly bracket (`}`)
 * - `"name-separator"`: Colon (`:`)
 * - `"value-separator"`: Comma (`,`)
 *
 * @see {@link https://www.rfc-editor.org/info/rfc8259 | RFC 8259}
 */
export type JSONStructuralCharacter =
  | "begin-array"
  | "begin-object"
  | "end-array"
  | "end-object"
  | "name-separator"
  | "value-separator";

/**
 * JSON primitive value type, representing the three literal names, strings, and numbers.
 *
 * Primitive values:
 * - `"true"`: Literal (`true`)
 * - `"false"`: Literal (`false`)
 * - `"null"`: Literal (`null`)
 * - `"string"`: Unicode character sequence enclosed in quotation marks
 * - `"number"`: Base-10 decimal number
 *
 * @see {@link https://www.rfc-editor.org/info/rfc8259 | RFC 8259}
 */
export type JSONPrimitiveValue = "true" | "false" | "null" | "string" | "number";

/**
 * JSON structured value type.
 *
 * Structured values:
 * - `"object"`: Unordered collection of zero or more name/value pairs
 * - `"array"`: Ordered sequence of zero or more values
 *
 * @see {@link https://www.rfc-editor.org/info/rfc8259 | RFC 8259}
 */
export type JSONStructuredValue = "object" | "array";
