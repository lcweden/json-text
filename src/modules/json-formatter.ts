import {
  EMPTY_BYTES,
  WHITESPACE_CRLF_BYTES,
  WHITESPACE_LF_BYTES,
  WHITESPACE_SPACE_BYTES,
} from "#src/common/constants.ts";

/**
 * Configuration options for {@link JSONFormatter}.
 */
type JSONFormatterOptions = {
  /**
   * Line terminator sequence emitted before indented lines.
   *
   * @default "\n"
   */
  newline?: "\n" | "\r\n";

  /**
   * Indentation unit per nesting level when formatting across multiple lines.
   * Pass an integer between `0` and `10` for space count, or a string of up to 10 characters
   * consisting only of spaces (`0x20`) and horizontal tabs (`0x09`). Empty string or `0` disables
   * multiline indentation.
   *
   * @default ""
   */
  space?: string | number;

  /**
   * Whether to emit a single space (`0x20`) after object name separators (`:`).
   * Defaults to `true` when non-empty `space` is configured, or `false` otherwise.
   */
  spaceAfterNameSeparator?: boolean;

  /**
   * Whether to emit a single space (`0x20`) after value separators (`,`) in single-line mode.
   * Ignored when multiline `space` is active.
   *
   * @default false
   */
  spaceAfterValueSeparator?: boolean;
};

/**
 * Stateful whitespace and indentation formatter for JSON token output.
 */
class JSONFormatter {
  /**
   * Byte length of the fixed newline header in `#cache`.
   */
  #base: number;

  /**
   * Cached byte buffer holding `newline + indent * n` for zero-copy slices.
   */
  #cache: Uint8Array;

  /**
   * Single-level indentation byte sequence.
   */
  #indent: Uint8Array;

  /**
   * Whether multiline indentation is enabled.
   */
  #multiline: boolean;

  /**
   * Pending separator state: `0` none, `1` after begin token, `2` after value separator.
   */
  #pending: 0 | 1 | 2;

  /**
   * Whether to emit a space after `:` name separators.
   */
  #spaceAfterNameSeparator: boolean;

  /**
   * Whether to emit a space after `,` value separators in single-line mode.
   */
  #spaceAfterValueSeparator: boolean;

  /**
   * Initialize a new instance of the JSONFormatter class.
   *
   * @param options Optional formatter configuration options.
   * @throws {TypeError} If `options` is not an object or any option has an invalid type.
   * @throws {RangeError} If `newline` is unsupported, numeric `space` is not an integer between `0` and `10`, or string `space` exceeds 10 characters.
   * @throws {SyntaxError} If string `space` contains characters other than spaces (`0x20`) or tabs (`0x09`).
   */
  constructor( options?: JSONFormatterOptions ) {
    let indent: Uint8Array = EMPTY_BYTES;
    let multiline = false;
    let newline: "\n" | "\r\n" = "\n";
    let spaceAfterNameSeparator: boolean | undefined;
    let spaceAfterValueSeparator = false;

    if ( options !== undefined ) {
      if ( typeof options !== "object" || options === null ) {
        throw new TypeError( "options must be an object" );
      }

      if ( options.newline !== undefined ) {
        if ( typeof options.newline !== "string" ) {
          throw new TypeError( "newline must be a string" );
        }

        if ( options.newline !== "\n" && options.newline !== "\r\n" ) {
          throw new RangeError( 'Invalid newline: must be "\\n" or "\\r\\n"' );
        }

        newline = options.newline;
      }

      if ( options.space !== undefined ) {
        if ( typeof options.space === "number" ) {
          if ( !Number.isInteger( options.space ) || options.space < 0 || options.space > 10 ) {
            throw new RangeError( "Invalid space: must be an integer between 0 and 10" );
          }

          if ( options.space > 0 ) {
            indent = new Uint8Array( options.space ).fill( 0x20 /* [space] */ );
            multiline = true;
          }
        } else if ( typeof options.space === "string" ) {
          if ( options.space.length > 10 ) {
            throw new RangeError( "Invalid space: length must not exceed 10" );
          }

          if ( options.space.length > 0 ) {
            const bytes = new Uint8Array( options.space.length );

            for ( let index = 0; index < options.space.length; index++ ) {
              const code = options.space.charCodeAt( index );

              if ( code !== 0x20 /* [space] */ && code !== 0x09 /* [tab] */ ) {
                throw new SyntaxError( "Invalid space: must contain only spaces or tabs" );
              }

              bytes[index] = code;
            }

            indent = bytes;
            multiline = true;
          }
        } else {
          throw new TypeError( "space must be a string or number" );
        }
      }

      if ( options.spaceAfterNameSeparator !== undefined ) {
        if ( typeof options.spaceAfterNameSeparator !== "boolean" ) {
          throw new TypeError( "spaceAfterNameSeparator must be a boolean" );
        }

        spaceAfterNameSeparator = options.spaceAfterNameSeparator;
      }

      if ( options.spaceAfterValueSeparator !== undefined ) {
        if ( typeof options.spaceAfterValueSeparator !== "boolean" ) {
          throw new TypeError( "spaceAfterValueSeparator must be a boolean" );
        }

        spaceAfterValueSeparator = options.spaceAfterValueSeparator;
      }
    }

    this.#base = ( newline === "\n" ? WHITESPACE_LF_BYTES : WHITESPACE_CRLF_BYTES ).length;
    this.#cache = newline === "\n" ? WHITESPACE_LF_BYTES : WHITESPACE_CRLF_BYTES;
    this.#indent = indent;
    this.#multiline = multiline;
    this.#pending = 0;
    this.#spaceAfterNameSeparator = spaceAfterNameSeparator ?? multiline;
    this.#spaceAfterValueSeparator = spaceAfterValueSeparator;
  }

  /**
   * Return formatting bytes to emit immediately after an object name separator (`:`).
   *
   * @returns A single space byte array when enabled, or empty bytes otherwise.
   */
  afterNameSeparator(): Uint8Array {
    return this.#spaceAfterNameSeparator ? WHITESPACE_SPACE_BYTES : EMPTY_BYTES;
  }

  /**
   * Record that a value separator (`,`) was emitted so the next element receives leading whitespace.
   */
  afterValueSeparator(): void {
    this.#pending = 2;
  }

  /**
   * Return formatting bytes to emit before an opening container token (`[` or `{`) and
   * mark the container as newly opened.
   *
   * @param depth Current nesting depth before entering the container.
   * @returns Leading whitespace bytes for the opening token.
   */
  beforeBegin( depth: number ): Uint8Array {
    const leading = this.beforeValue( depth );

    this.#pending = 1;

    return leading;
  }

  /**
   * Return formatting bytes to emit immediately before a closing container token (`]` or `}`).
   *
   * Empty containers remain compact without inserting newlines or indentation.
   *
   * @param depth Target container nesting depth after closing.
   * @returns Leading whitespace bytes for the closing token.
   */
  beforeEnd( depth: number ): Uint8Array {
    if ( this.#pending === 1 ) {
      this.#pending = 0;

      return EMPTY_BYTES;
    }

    this.#pending = 0;

    if ( !this.#multiline ) {
      return EMPTY_BYTES;
    }

    const required = this.#base + depth * this.#indent.length;

    if ( required > this.#cache.length ) {
      const unit = this.#indent.length;
      const min = Math.max( required, this.#cache.length * 2 );
      const levels = Math.ceil( ( min - this.#base ) / unit );
      const capacity = this.#base + levels * unit;
      const next = new Uint8Array( capacity );

      next.set( this.#cache, 0 );

      for ( let offset = this.#cache.length; offset < capacity; offset += unit ) {
        next.set( this.#indent, offset );
      }

      this.#cache = next;
    }

    return this.#cache.subarray( 0, required );
  }

  /**
   * Return formatting bytes to emit before a primitive value or object property name.
   *
   * @param depth Current container nesting depth.
   * @returns Leading whitespace bytes for the value or property name.
   */
  beforeValue( depth: number ): Uint8Array {
    if ( this.#pending === 0 ) {
      return EMPTY_BYTES;
    }

    const pending = this.#pending;

    this.#pending = 0;

    if ( this.#multiline ) {
      const required = this.#base + depth * this.#indent.length;

      if ( required > this.#cache.length ) {
        const unit = this.#indent.length;
        const min = Math.max( required, this.#cache.length * 2 );
        const levels = Math.ceil( ( min - this.#base ) / unit );
        const capacity = this.#base + levels * unit;
        const next = new Uint8Array( capacity );

        next.set( this.#cache, 0 );

        for ( let offset = this.#cache.length; offset < capacity; offset += unit ) {
          next.set( this.#indent, offset );
        }

        this.#cache = next;
      }

      return this.#cache.subarray( 0, required );
    }

    if ( pending === 2 && this.#spaceAfterValueSeparator ) {
      return WHITESPACE_SPACE_BYTES;
    }

    return EMPTY_BYTES;
  }

  /**
   * Reset pending separator state while retaining configuration and the indentation cache.
   */
  reset(): void {
    this.#pending = 0;
  }
}

export default JSONFormatter;
export type { JSONFormatterOptions };
