import type { JSONPrimitiveValue, JSONStructuralCharacter } from "#src/common/types.ts";
import ByteStitcher from "#src/modules/byte-stitcher.ts";
import JSONGrammar from "#src/modules/json-grammar.ts";
import JSONLexer from "#src/modules/json-lexer.ts";
import JSONNameScope from "#src/modules/json-name-scope.ts";

/**
 * Configuration options for {@link JSONTextReader}.
 */
type JSONTextReaderOptions = {
  /**
   * The maximum allowed nesting depth of JSON arrays and objects.
   *
   * @default 10000
   */
  maxDepth?: number;

  /**
   * Whether to require unique property names within the same JSON object.
   *
   * @default true
   */
  uniqueNames?: boolean;
};

/**
 * Streaming-capable JSON text reader operating directly on UTF-8 byte arrays.
 *
 * @see {@link https://www.rfc-editor.org/info/rfc8259 | RFC 8259}
 * @example
 * ```ts
 * const reader = new JSONTextReader();
 * const encoder = new TextEncoder();
 * const decoder = new TextDecoder();
 *
 * reader.push( encoder.encode( '{"a":[1,true]}' ) );
 * reader.close();
 *
 * for ( const token of reader ) {
 *   console.log( decoder.decode( token ) );
 * }
 * ```
 */
class JSONTextReader {
  /**
   * Starting position of an in-progress `readValue()` operation, or `-1` if inactive.
   */
  #anchor: number;

  /**
   * Whether the input stream has been marked as closed.
   */
  #closed: boolean;

  /**
   * Total number of bytes discarded from previous chunks.
   */
  #consumed: number;

  /**
   * UTF-8 text decoder for decoding property names and validating string bytes.
   */
  #decoder: TextDecoder;

  /**
   * The JSON grammar pushdown automaton.
   */
  #grammar: JSONGrammar;

  /**
   * The JSON token lexer.
   */
  #lexer: JSONLexer;

  /**
   * The current read cursor within the active byte view.
   */
  #position: number;

  /**
   * Whether `skipValue()` is currently being invoked internally by `readValue()`.
   */
  #reading: boolean;

  /**
   * The object property name uniqueness scope guard.
   */
  #scope: JSONNameScope;

  /**
   * Whether `readToken()` is currently being invoked internally by `skipValue()`.
   */
  #skipping: boolean;

  /**
   * The byte chunk stitcher managing the active byte view.
   */
  #stitcher: ByteStitcher;

  /**
   * Target container depth for an in-progress `skipValue()` operation, or `-1` if inactive.
   */
  #target: number;

  /**
   * Initialize a new instance of the JSONTextReader class.
   *
   * @param options Optional reader configuration options.
   * @throws {TypeError} If `options` is not an object or any option has an invalid type.
   * @throws {RangeError} If `maxDepth` is not a non-negative integer.
   */
  constructor( options?: JSONTextReaderOptions ) {
    if ( options !== undefined ) {
      if ( typeof options !== "object" || options === null ) {
        throw new TypeError( "options must be an object" );
      }
    }

    this.#anchor = -1;
    this.#closed = false;
    this.#consumed = 0;
    this.#decoder = new TextDecoder( "utf-8", { fatal: true } );
    this.#grammar = new JSONGrammar( options );
    this.#lexer = new JSONLexer();
    this.#position = 0;
    this.#reading = false;
    this.#scope = new JSONNameScope( options );
    this.#skipping = false;
    this.#stitcher = new ByteStitcher();
    this.#target = -1;
  }

  /**
   * Get the current nesting depth of arrays and objects.
   */
  get depth(): number {
    return this.#grammar.depth;
  }

  /**
   * Get whether the top-level JSON value has been completely parsed.
   */
  get done(): boolean {
    return this.#grammar.done;
  }

  /**
   * Get the absolute byte offset from the start of the stream.
   */
  get offset(): number {
    return this.#consumed + this.#position;
  }

  /**
   * Get the current structural path of object property names and array indices
   * referencing the most recently read token or value.
   */
  get path(): readonly (string | number)[] {
    const depth = this.#grammar.depth;
    const path: (string | number)[] = [];
    let objectIndex = 0;

    for ( let level = 0; level < depth; level++ ) {
      const frame = this.#grammar.at( level )!;

      if ( frame.context === "object" ) {
        const name = this.#scope.at( objectIndex++ );

        if ( name !== undefined ) {
          path.push( name );
        }
      } else if ( frame.index >= 0 ) {
        path.push( frame.index );
      }
    }

    return path;
  }

  /**
   * Mark the input stream as closed, indicating no further byte chunks will be pushed.
   */
  close(): void {
    this.#closed = true;
  }

  /**
   * Peek at the next JSON token kind without consuming it.
   *
   * Primitive value kinds:
   * - `"string"`: Literal string
   * - `"number"`: Numeric value
   * - `"true"`: Literal `true`
   * - `"false"`: Literal `false`
   * - `"null"`: Literal `null`
   *
   * Structural character kinds:
   * - `"begin-array"`: Opening bracket (`[`)
   * - `"end-array"`: Closing bracket (`]`)
   * - `"begin-object"`: Opening brace (`{`)
   * - `"end-object"`: Closing brace (`}`)
   * - `"name-separator"`: Colon (`:`)
   * - `"value-separator"`: Comma (`,`)
   *
   * @returns The next token kind, or `undefined` if more input is needed or parsing is complete.
   * @throws {SyntaxError} If the input ends unexpectedly, contains trailing data, or starts with an invalid byte.
   */
  peekKind(): JSONStructuralCharacter | JSONPrimitiveValue | undefined {
    const view = this.#stitcher.bytes;
    const position = JSONLexer.skipWhitespace( view, this.#position );

    this.#position = position;

    if ( position >= view.length ) {
      if ( this.#closed ) {
        this.#grammar.assertDone();
      }

      return undefined;
    }

    this.#grammar.assertNotDone();

    const kind = JSONLexer.getTokenKind( view[position] );

    if ( kind === undefined ) {
      throw new SyntaxError( "Unexpected character" );
    }

    return kind;
  }

  /**
   * Append a new chunk of UTF-8 JSON bytes to the reader.
   *
   * @param chunk The incoming byte chunk to append.
   * @throws {Error} If the reader has already been closed.
   */
  push( chunk: Uint8Array ): void {
    if ( this.#closed ) {
      throw new Error( "Cannot push to a closed reader" );
    }

    const cutoff = this.#anchor >= 0 ? this.#anchor : this.#position;

    this.#stitcher.stitch( chunk, cutoff );

    this.#consumed += cutoff;
    this.#position -= cutoff;

    if ( this.#anchor >= 0 ) {
      this.#anchor = 0;
    }
  }

  /**
   * Consume and return the raw UTF-8 bytes of the next JSON token.
   *
   * Name separators (`:`) and value separators (`,`) are first-class tokens
   * and must be consumed via {@link readToken} before calling {@link readValue}
   * or {@link skipValue}.
   *
   * The returned `Uint8Array` is a zero-copy view into the internal buffer and is
   * valid only until the next {@link push} or {@link reset} call.
   *
   * @returns A zero-copy `Uint8Array` view of the token, or `undefined` if more input is needed or parsing is complete.
   * @throws {SyntaxError} If invalid JSON syntax, duplicate names, or unexpected EOF is encountered.
   * @throws {RangeError} If the maximum nesting depth is exceeded.
   * @throws {TypeError} If invalid UTF-8 is encountered.
   */
  readToken(): Uint8Array | undefined {
    if ( !this.#skipping ) {
      this.#anchor = -1;
      this.#target = -1;
    }

    const view = this.#stitcher.bytes;

    this.#position = JSONLexer.skipWhitespace( view, this.#position );

    if ( this.#position >= view.length ) {
      if ( this.#closed ) {
        this.#grammar.assertDone();
      }

      return undefined;
    }

    this.#grammar.assertNotDone();

    const byte = view[this.#position];

    switch ( byte ) {
      case 0x5B /* [ */: {
        this.#grammar.stepBeginArray();

        const start = this.#position;
        const end = ++this.#position;

        return view.subarray( start, end );
      }
      case 0x5D /* ] */: {
        this.#grammar.stepEndArray();

        const start = this.#position;
        const end = ++this.#position;

        return view.subarray( start, end );
      }
      case 0x7B /* { */: {
        this.#grammar.stepBeginObject();
        this.#scope.push();

        const start = this.#position;
        const end = ++this.#position;

        return view.subarray( start, end );
      }
      case 0x7D /* } */: {
        this.#grammar.stepEndObject();
        this.#scope.pop();

        const start = this.#position;
        const end = ++this.#position;

        return view.subarray( start, end );
      }
      case 0x3A /* : */: {
        this.#grammar.stepNameSeparator();

        const start = this.#position;
        const end = ++this.#position;

        return view.subarray( start, end );
      }
      case 0x2C /* , */: {
        this.#grammar.stepValueSeparator();

        const start = this.#position;
        const end = ++this.#position;

        return view.subarray( start, end );
      }
      case 0x22 /* " */: {
        if ( !this.#grammar.expectsName() ) {
          this.#grammar.assertCanBeginValue();
        }

        const consumed = this.#lexer.consumeString( view, this.#position );

        if ( consumed === 0 ) {
          if ( this.#closed ) {
            throw new SyntaxError( "Unterminated string literal" );
          }

          return undefined;
        }

        if ( consumed < 0 ) {
          throw new SyntaxError( "Bad character in string literal" );
        }

        const bytes = view.subarray( this.#position, this.#position + consumed );

        if ( this.#grammar.expectsName() ) {
          const decoded = this.#decoder.decode( bytes );
          const name = decoded.includes( "\\" ) ? JSON.parse( decoded ) : decoded.slice( 1, -1 );

          this.#scope.add( name );
          this.#grammar.stepName();
        } else {
          if ( !this.#lexer.ascii ) {
            this.#decoder.decode( bytes );
          }

          this.#grammar.stepValue();
        }

        this.#position += consumed;

        return bytes;
      }
      case 0x2D /* - */:
      case 0x30 /* 0 */:
      case 0x31 /* 1 */:
      case 0x32 /* 2 */:
      case 0x33 /* 3 */:
      case 0x34 /* 4 */:
      case 0x35 /* 5 */:
      case 0x36 /* 6 */:
      case 0x37 /* 7 */:
      case 0x38 /* 8 */:
      case 0x39 /* 9 */: {
        this.#grammar.assertCanBeginValue();

        const consumed = this.#lexer.consumeNumber( view, this.#position );

        if ( consumed === 0 ) {
          if ( this.#closed ) {
            throw new SyntaxError( "Unexpected end of data" );
          }

          return undefined;
        }

        if ( consumed < 0 ) {
          throw new SyntaxError( "Unexpected non-digit" );
        }

        if ( !this.#closed && this.#position + consumed === view.length ) {
          return undefined;
        }

        this.#grammar.stepValue();

        const bytes = view.subarray( this.#position, this.#position + consumed );

        this.#position += consumed;

        return bytes;
      }
      case 0x74 /* t */: {
        this.#grammar.assertCanBeginValue();

        const consumed = this.#lexer.consumeTrue( view, this.#position );

        if ( consumed === 0 ) {
          if ( this.#closed ) {
            throw new SyntaxError( "Unexpected keyword" );
          }

          return undefined;
        }

        if ( consumed < 0 ) {
          throw new SyntaxError( "Unexpected keyword" );
        }

        this.#grammar.stepValue();

        const bytes = view.subarray( this.#position, this.#position + consumed );

        this.#position += consumed;

        return bytes;
      }
      case 0x66 /* f */: {
        this.#grammar.assertCanBeginValue();

        const consumed = this.#lexer.consumeFalse( view, this.#position );

        if ( consumed === 0 ) {
          if ( this.#closed ) {
            throw new SyntaxError( "Unexpected keyword" );
          }

          return undefined;
        }

        if ( consumed < 0 ) {
          throw new SyntaxError( "Unexpected keyword" );
        }

        this.#grammar.stepValue();

        const bytes = view.subarray( this.#position, this.#position + consumed );

        this.#position += consumed;

        return bytes;
      }
      case 0x6E /* n */: {
        this.#grammar.assertCanBeginValue();

        const consumed = this.#lexer.consumeNull( view, this.#position );

        if ( consumed === 0 ) {
          if ( this.#closed ) {
            throw new SyntaxError( "Unexpected keyword" );
          }

          return undefined;
        }

        if ( consumed < 0 ) {
          throw new SyntaxError( "Unexpected keyword" );
        }

        this.#grammar.stepValue();

        const bytes = view.subarray( this.#position, this.#position + consumed );

        this.#position += consumed;

        return bytes;
      }
      default: {
        throw new SyntaxError( "Unexpected character" );
      }
    }
  }

  /**
   * Consume and return the raw UTF-8 bytes of the next complete JSON value.
   *
   * The returned `Uint8Array` is a zero-copy view into the internal buffer and is
   * valid only until the next {@link push} or {@link reset} call.
   *
   * @returns A zero-copy `Uint8Array` view of the complete value, or `undefined` if more input is needed.
   * @throws {SyntaxError} If a value is not expected at the current position or contains invalid JSON.
   * @throws {RangeError} If the maximum nesting depth is exceeded.
   * @throws {TypeError} If invalid UTF-8 is encountered.
   */
  readValue(): Uint8Array | undefined {
    if ( this.#anchor < 0 ) {
      this.#target = -1;

      if ( this.peekKind() === undefined ) {
        return undefined;
      }

      this.#anchor = this.#position;
    }

    this.#reading = true;

    try {
      if ( !this.skipValue() ) {
        return undefined;
      }
    } catch ( error ) {
      this.#anchor = -1;

      throw error;
    } finally {
      this.#reading = false;
    }

    const start = this.#anchor;

    this.#anchor = -1;

    return this.#stitcher.bytes.subarray( start, this.#position );
  }

  /**
   * Reset the reader state to its initial configuration for reuse.
   */
  reset(): void {
    this.#anchor = -1;
    this.#closed = false;
    this.#consumed = 0;
    this.#grammar.reset();
    this.#lexer.reset();
    this.#position = 0;
    this.#reading = false;
    this.#scope.reset();
    this.#skipping = false;
    this.#stitcher.reset();
    this.#target = -1;
  }

  /**
   * Consume and skip the next complete JSON value without returning its bytes.
   *
   * @returns `true` if the complete value was skipped, or `false` if more input is needed.
   * @throws {SyntaxError} If a value is not expected at the current position or contains invalid JSON.
   * @throws {RangeError} If the maximum nesting depth is exceeded.
   * @throws {TypeError} If invalid UTF-8 is encountered.
   */
  skipValue(): boolean {
    if ( !this.#reading ) {
      this.#anchor = -1;
    }

    this.#skipping = true;

    try {
      if ( this.#target < 0 ) {
        const kind = this.peekKind();

        if ( kind === undefined ) {
          return false;
        }

        this.#grammar.assertCanBeginValue();

        if (
          kind === "end-array" ||
          kind === "end-object" ||
          kind === "name-separator" ||
          kind === "value-separator"
        ) {
          throw new SyntaxError( "Unexpected character" );
        }

        const depth = this.#grammar.depth;

        if ( !this.readToken() ) {
          return false;
        }

        if ( this.#grammar.depth === depth ) {
          return true;
        }

        this.#target = depth;
      }

      while ( this.#grammar.depth > this.#target ) {
        if ( !this.readToken() ) {
          return false;
        }
      }
    } catch ( error ) {
      this.#target = -1;

      throw error;
    } finally {
      this.#skipping = false;
    }

    this.#target = -1;

    return true;
  }

  /**
   * Iterate over all remaining tokens currently available in the reader.
   *
   * Each yielded `Uint8Array` is a zero-copy view into the internal buffer and is
   * valid only until the next {@link push} or {@link reset} call.
   *
   * @returns An iterable iterator yielding raw UTF-8 `Uint8Array` token views.
   */
  *[Symbol.iterator](): IterableIterator<Uint8Array> {
    let token: Uint8Array | undefined;

    while ( ( token = this.readToken() ) ) {
      yield token;
    }
  }
}

export default JSONTextReader;
export type { JSONTextReaderOptions };
