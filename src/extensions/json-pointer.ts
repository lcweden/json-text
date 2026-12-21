/**
 * RFC 6901 JSON Pointer representing an immutable sequence of unescaped reference tokens.
 *
 * @see {@link https://www.rfc-editor.org/info/rfc6901 | RFC 6901}
 * @example
 * ```ts
 * const pointer = new JSONPointer( "/a~1b/0/m~0n" );
 *
 * console.log( pointer.tokens ); // ["a/b", "0", "m~n"]
 * console.log( pointer.toURIFragment() ); // "#/a~1b/0/m~0n"
 * ```
 */
class JSONPointer {
  /**
   * The validated RFC 6901 Section 3 JSON Pointer string.
   */
  #pointer: string;

  /**
   * The frozen list of unescaped reference tokens.
   */
  #tokens: readonly string[];

  /**
   * Initialize a new instance of the JSONPointer class from an RFC 6901 JSON Pointer string.
   *
   * @param pointer An RFC 6901 JSON Pointer string (`""` or starting with `"/"`).
   * @throws {TypeError} If `pointer` is not a string.
   * @throws {SyntaxError} If `pointer` does not conform to RFC 6901 Section 3 syntax.
   */
  constructor( pointer: string ) {
    if ( typeof pointer !== "string" ) {
      throw new TypeError( "pointer must be a string" );
    }

    const tokens: string[] = [];

    if ( pointer.length > 0 ) {
      if ( pointer.charCodeAt( 0 ) !== 0x2F ) {
        throw new SyntaxError( 'Invalid JSON Pointer: must be empty or start with "/"' );
      }

      let start = 1;
      let segment = "";

      for ( let i = 1; i <= pointer.length; i++ ) {
        const code = i < pointer.length ? pointer.charCodeAt( i ) : 0x2F;

        if ( code === 0x2F ) {
          tokens.push(
            segment.length === 0 ? pointer.slice( start, i ) : segment + pointer.slice( start, i ),
          );
          segment = "";
          start = i + 1;

          continue;
        }

        if ( code === 0x7E ) {
          if ( i + 1 >= pointer.length ) {
            throw new SyntaxError( `Invalid JSON Pointer escape sequence at index ${i}` );
          }

          const next = pointer.charCodeAt( i + 1 );

          if ( next !== 0x30 && next !== 0x31 ) {
            throw new SyntaxError( `Invalid JSON Pointer escape sequence at index ${i}` );
          }

          segment += pointer.slice( start, i ) + ( next === 0x30 ? "~" : "/" );
          i++;
          start = i + 1;
        }
      }
    }

    this.#pointer = pointer;
    this.#tokens = Object.freeze( tokens );
  }

  /**
   * Build a {@link JSONPointer} from an iterable of unescaped reference tokens.
   *
   * String tokens are RFC 6901 escaped (`~` → `~0`, `/` → `~1`), and numeric tokens must be
   * non-negative safe integers representing array indices.
   *
   * @param tokens An iterable of unescaped string property names or non-negative integer array indices.
   * @returns A new {@link JSONPointer} instance.
   * @throws {TypeError} If `tokens` is not iterable or any token is neither a string nor a number.
   * @throws {RangeError} If a numeric token is not a non-negative safe integer.
   */
  static from( tokens: Iterable<string | number> ): JSONPointer {
    if (
      tokens === null ||
      tokens === undefined ||
      typeof tokens[Symbol.iterator] !== "function"
    ) {
      throw new TypeError( "tokens must be an iterable" );
    }

    let pointer = "";

    for ( const token of tokens ) {
      if ( typeof token === "string" ) {
        pointer += "/" + token.replaceAll( "~", "~0" ).replaceAll( "/", "~1" );
      } else if ( typeof token === "number" ) {
        if ( !Number.isSafeInteger( token ) || token < 0 ) {
          throw new RangeError( "Numeric reference token must be a non-negative integer" );
        }

        pointer += "/" + token;
      } else {
        throw new TypeError( "Reference token must be a string or number" );
      }
    }

    return new JSONPointer( pointer );
  }

  /**
   * Parse an RFC 6901 Section 6 URI fragment identifier into a {@link JSONPointer}.
   *
   * @param fragment A URI fragment identifier starting with `"#"` (e.g. `"#"` or `"#/c%25d"`).
   * @returns A new {@link JSONPointer} instance.
   * @throws {TypeError} If `fragment` is not a string.
   * @throws {SyntaxError} If `fragment` does not start with `"#"` or decodes to an invalid pointer.
   * @throws {URIError} If `fragment` contains a malformed percent-encoding sequence.
   */
  static fromURIFragment( fragment: string ): JSONPointer {
    if ( typeof fragment !== "string" ) {
      throw new TypeError( "fragment must be a string" );
    }

    if ( fragment.length === 0 || fragment.charCodeAt( 0 ) !== 0x23 ) {
      throw new SyntaxError( 'Invalid URI fragment: must start with "#"' );
    }

    return new JSONPointer( decodeURIComponent( fragment.slice( 1 ) ) );
  }

  /**
   * Get the immutable list of unescaped reference tokens.
   */
  get tokens(): readonly string[] {
    return this.#tokens;
  }

  /**
   * Return the JSON Pointer string for `JSON.stringify()` serialization (RFC 6901 Section 5).
   *
   * @returns The canonical RFC 6901 JSON Pointer string.
   */
  toJSON(): string {
    return this.#pointer;
  }

  /**
   * Return the canonical RFC 6901 Section 3 JSON Pointer string.
   *
   * @returns The JSON Pointer string (`""` for the root document, or starting with `"/"`).
   */
  toString(): string {
    return this.#pointer;
  }

  /**
   * Return the RFC 6901 Section 6 URI fragment identifier representation.
   *
   * @returns A URI fragment string starting with `"#"` with non-fragment characters percent-encoded.
   * @throws {URIError} If the pointer contains an unpaired UTF-16 surrogate.
   */
  toURIFragment(): string {
    return "#" + encodeURI( this.#pointer ).replaceAll( "#", "%23" );
  }
}

export default JSONPointer;
