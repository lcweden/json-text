/**
 * Shared zero-length UTF-8 byte array sentinel.
 */
export const EMPTY_BYTES = new Uint8Array( 0 );

/**
 * UTF-8 byte sequence for the `false` literal name.
 */
export const LITERAL_FALSE_BYTES = new Uint8Array( [ 0x66, 0x61, 0x6C, 0x73, 0x65 ] );

/**
 * UTF-8 byte sequence for the `null` literal name.
 */
export const LITERAL_NULL_BYTES = new Uint8Array( [ 0x6E, 0x75, 0x6C, 0x6C ] );

/**
 * UTF-8 byte sequence for the `true` literal name.
 */
export const LITERAL_TRUE_BYTES = new Uint8Array( [ 0x74, 0x72, 0x75, 0x65 ] );

/**
 * UTF-8 byte sequence for the begin-array structural character (`[`).
 */
export const STRUCTURAL_BEGIN_ARRAY_BYTES = new Uint8Array( [ 0x5B ] );

/**
 * UTF-8 byte sequence for the begin-object structural character (`{`).
 */
export const STRUCTURAL_BEGIN_OBJECT_BYTES = new Uint8Array( [ 0x7B ] );

/**
 * UTF-8 byte sequence for the end-array structural character (`]`).
 */
export const STRUCTURAL_END_ARRAY_BYTES = new Uint8Array( [ 0x5D ] );

/**
 * UTF-8 byte sequence for the end-object structural character (`}`).
 */
export const STRUCTURAL_END_OBJECT_BYTES = new Uint8Array( [ 0x7D ] );

/**
 * UTF-8 byte sequence for the name-separator structural character (`:`).
 */
export const STRUCTURAL_NAME_SEPARATOR_BYTES = new Uint8Array( [ 0x3A ] );

/**
 * UTF-8 byte sequence for the value-separator structural character (`,`).
 */
export const STRUCTURAL_VALUE_SEPARATOR_BYTES = new Uint8Array( [ 0x2C ] );

/**
 * UTF-8 byte sequence for the CRLF newline sequence (`\r\n`).
 */
export const WHITESPACE_CRLF_BYTES = new Uint8Array( [ 0x0D, 0x0A ] );

/**
 * UTF-8 byte sequence for the LF newline character (`\n`).
 */
export const WHITESPACE_LF_BYTES = new Uint8Array( [ 0x0A ] );

/**
 * UTF-8 byte sequence for the ASCII space character (` `).
 */
export const WHITESPACE_SPACE_BYTES = new Uint8Array( [ 0x20 ] );
