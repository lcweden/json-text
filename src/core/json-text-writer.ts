import {
  LITERAL_FALSE_BYTES,
  LITERAL_NULL_BYTES,
  LITERAL_TRUE_BYTES,
  STRUCTURAL_BEGIN_ARRAY_BYTES,
  STRUCTURAL_BEGIN_OBJECT_BYTES,
  STRUCTURAL_END_ARRAY_BYTES,
  STRUCTURAL_END_OBJECT_BYTES,
  STRUCTURAL_NAME_SEPARATOR_BYTES,
  STRUCTURAL_VALUE_SEPARATOR_BYTES,
} from "#src/common/constants.ts";
import JSONTextReader from "#src/core/json-text-reader.ts";
import ByteBuffer from "#src/modules/byte-buffer.ts";
import JSONFormatter from "#src/modules/json-formatter.ts";
import JSONGrammar from "#src/modules/json-grammar.ts";
import JSONLexer from "#src/modules/json-lexer.ts";
import JSONNameScope from "#src/modules/json-name-scope.ts";

/**
 * Configuration options for {@link JSONTextWriter}.
 */
type JSONTextWriterOptions = {
  /**
   * The maximum allowed nesting depth of JSON arrays and objects.
   *
   * @default 10000
   */
  maxDepth?: number;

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

  /**
   * Whether to require unique property names within the same JSON object.
   *
   * @default true
   */
  uniqueNames?: boolean;
};

/**
 * Streaming-capable JSON text writer producing validated UTF-8 byte arrays.
 *
 * @see {@link https://www.rfc-editor.org/info/rfc8259 | RFC 8259}
 * @example
 * ```ts
 * const writer = new JSONTextWriter( { space: 2 } );
 * const encoder = new TextEncoder();
 * const decoder = new TextDecoder();
 *
 * writer.writeToken( encoder.encode( "{" ) );
 * writer.writeToken( encoder.encode( '"a"' ) );
 * writer.writeToken( encoder.encode( ":" ) );
 * writer.writeValue( encoder.encode( "[1,true]" ) );
 * writer.writeToken( encoder.encode( "}" ) );
 * writer.close();
 *
 * console.log( decoder.decode( writer.pull() ) );
 * ```
 */
class JSONTextWriter {
  /**
   * The growable output byte buffer.
   */
  #buffer: ByteBuffer;

  /**
   * Whether the writer has been marked as closed.
   */
  #closed: boolean;

  /**
   * Total number of bytes previously extracted via `pull()`.
   */
  #consumed: number;

  /**
   * UTF-8 text decoder for decoding property names and validating string bytes.
   */
  #decoder: TextDecoder;

  /**
   * The whitespace and indentation formatter.
   */
  #formatter: JSONFormatter;

  /**
   * The JSON grammar pushdown automaton.
   */
  #grammar: JSONGrammar;

  /**
   * The JSON token lexer used to validate input tokens.
   */
  #lexer: JSONLexer;

  /**
   * The object property name duplicate-name scope tracker.
   */
  #scope: JSONNameScope;

  /**
   * Initialize a new instance of the JSONTextWriter class.
   *
   * @param options Optional writer configuration options.
   * @throws {TypeError} If `options` is not an object or any option has an invalid type.
   * @throws {RangeError} If `maxDepth`, `newline`, or `space` has an invalid value.
   * @throws {SyntaxError} If string `space` contains characters other than spaces (`0x20`) or tabs (`0x09`).
   */
  constructor( options?: JSONTextWriterOptions ) {
    if ( options !== undefined && ( typeof options !== "object" || options === null ) ) {
      throw new TypeError( "options must be an object" );
    }

    this.#buffer = new ByteBuffer( 1024 );
    this.#closed = false;
    this.#consumed = 0;
    this.#decoder = new TextDecoder( "utf-8", { fatal: true } );
    this.#formatter = new JSONFormatter( options );
    this.#grammar = new JSONGrammar( options );
    this.#lexer = new JSONLexer();
    this.#scope = new JSONNameScope( options );
  }

  /**
   * Get the current nesting depth of arrays and objects.
   */
  get depth(): number {
    return this.#grammar.depth;
  }

  /**
   * Get whether the top-level JSON value has been completely written.
   */
  get done(): boolean {
    return this.#grammar.done;
  }

  /**
   * Get the total number of output bytes written since initialization or last reset.
   */
  get offset(): number {
    return this.#consumed + this.#buffer.size;
  }

  /**
   * Get the current structural path of object property names and array indices
   * referencing the most recently written token or value.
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
   * Mark the writer as closed and verify that a complete JSON document was written.
   *
   * @throws {SyntaxError} If the JSON document is incomplete (`done` is `false`).
   */
  close(): void {
    this.#grammar.assertDone();
    this.#closed = true;
  }

  /**
   * Extract and return all buffered output bytes produced since initialization or the previous `pull()`.
   *
   * @returns A standalone `Uint8Array` containing the newly written JSON bytes.
   */
  pull(): Uint8Array {
    const size = this.#buffer.size;
    const output = this.#buffer.pull();

    this.#consumed += size;

    return output;
  }

  /**
   * Reset the writer state and clear buffered output for reuse.
   */
  reset(): void {
    this.#buffer.reset();
    this.#closed = false;
    this.#consumed = 0;
    this.#formatter.reset();
    this.#grammar.reset();
    this.#lexer.reset();
    this.#scope.reset();
  }

  /**
   * Validate and write a single JSON token (structural character or primitive value).
   *
   * Name separators (`:`) and value separators (`,`) are first-class tokens and must
   * be explicitly written between object members and container elements.
   *
   * @param token Raw UTF-8 bytes representing exactly one JSON token (surrounding whitespace allowed).
   * @throws {Error} If the writer has already been closed.
   * @throws {SyntaxError} If `token` is empty, contains multiple tokens, or violates JSON syntax or grammar.
   * @throws {RangeError} If the maximum nesting depth is exceeded.
   * @throws {TypeError} If invalid UTF-8 is encountered.
   */
  writeToken( token: Uint8Array ): void {
    if ( this.#closed ) {
      throw new Error( "Cannot write to a closed writer" );
    }

    const start = JSONLexer.skipWhitespace( token, 0 );

    if ( start >= token.length ) {
      throw new SyntaxError( "Unexpected end of data" );
    }

    this.#grammar.assertNotDone();

    const byte = token[start];
    let end: number;

    switch ( byte ) {
      case 0x5B /* [ */:
      case 0x5D /* ] */:
      case 0x7B /* { */:
      case 0x7D /* } */:
      case 0x3A /* : */:
      case 0x2C /* , */: {
        end = start + 1;

        break;
      }
      case 0x22 /* " */: {
        if ( !this.#grammar.expectsName() ) {
          this.#grammar.assertCanBeginValue();
        }

        this.#lexer.reset();

        const consumed = this.#lexer.consumeString( token, start );

        if ( consumed === 0 ) {
          throw new SyntaxError( "Unterminated string literal" );
        }

        if ( consumed < 0 ) {
          throw new SyntaxError( "Bad character in string literal" );
        }

        end = start + consumed;

        break;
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

        const consumed = this.#lexer.consumeNumber( token, start );

        if ( consumed === 0 ) {
          throw new SyntaxError( "Unexpected end of data" );
        }

        if ( consumed < 0 ) {
          throw new SyntaxError( "Unexpected non-digit" );
        }

        end = start + consumed;

        break;
      }
      case 0x74 /* t */: {
        this.#grammar.assertCanBeginValue();

        const consumed = this.#lexer.consumeTrue( token, start );

        if ( consumed <= 0 ) {
          throw new SyntaxError( "Unexpected keyword" );
        }

        end = start + consumed;

        break;
      }
      case 0x66 /* f */: {
        this.#grammar.assertCanBeginValue();

        const consumed = this.#lexer.consumeFalse( token, start );

        if ( consumed <= 0 ) {
          throw new SyntaxError( "Unexpected keyword" );
        }

        end = start + consumed;

        break;
      }
      case 0x6E /* n */: {
        this.#grammar.assertCanBeginValue();

        const consumed = this.#lexer.consumeNull( token, start );

        if ( consumed <= 0 ) {
          throw new SyntaxError( "Unexpected keyword" );
        }

        end = start + consumed;

        break;
      }
      default: {
        throw new SyntaxError( "Unexpected character" );
      }
    }

    if ( JSONLexer.skipWhitespace( token, end ) < token.length ) {
      throw new SyntaxError( "Unexpected non-whitespace character after JSON data" );
    }

    switch ( byte ) {
      case 0x5B /* [ */: {
        const depth = this.#grammar.depth;

        this.#grammar.stepBeginArray();
        this.#buffer.append( this.#formatter.beforeBegin( depth ) );
        this.#buffer.append( STRUCTURAL_BEGIN_ARRAY_BYTES );

        return;
      }
      case 0x5D /* ] */: {
        this.#grammar.stepEndArray();
        this.#buffer.append( this.#formatter.beforeEnd( this.#grammar.depth ) );
        this.#buffer.append( STRUCTURAL_END_ARRAY_BYTES );

        return;
      }
      case 0x7B /* { */: {
        const depth = this.#grammar.depth;

        this.#grammar.stepBeginObject();
        this.#scope.push();
        this.#buffer.append( this.#formatter.beforeBegin( depth ) );
        this.#buffer.append( STRUCTURAL_BEGIN_OBJECT_BYTES );

        return;
      }
      case 0x7D /* } */: {
        this.#grammar.stepEndObject();
        this.#scope.pop();
        this.#buffer.append( this.#formatter.beforeEnd( this.#grammar.depth ) );
        this.#buffer.append( STRUCTURAL_END_OBJECT_BYTES );

        return;
      }
      case 0x3A /* : */: {
        this.#grammar.stepNameSeparator();
        this.#buffer.append( STRUCTURAL_NAME_SEPARATOR_BYTES );
        this.#buffer.append( this.#formatter.afterNameSeparator() );

        return;
      }
      case 0x2C /* , */: {
        this.#grammar.stepValueSeparator();
        this.#buffer.append( STRUCTURAL_VALUE_SEPARATOR_BYTES );
        this.#formatter.afterValueSeparator();

        return;
      }
      case 0x22 /* " */: {
        const bytes = token.subarray( start, end );

        if ( this.#grammar.expectsName() ) {
          const decoded = this.#decoder.decode( bytes );
          const name: string = decoded.includes( "\\" )
            ? JSON.parse( decoded )
            : decoded.slice( 1, -1 );

          this.#scope.add( name );
          this.#grammar.stepName();
        } else {
          if ( !this.#lexer.ascii ) {
            this.#decoder.decode( bytes );
          }

          this.#grammar.stepValue();
        }

        this.#buffer.append( this.#formatter.beforeValue( this.#grammar.depth ) );
        this.#buffer.append( bytes );

        return;
      }
      case 0x74 /* t */: {
        this.#grammar.stepValue();
        this.#buffer.append( this.#formatter.beforeValue( this.#grammar.depth ) );
        this.#buffer.append( LITERAL_TRUE_BYTES );

        return;
      }
      case 0x66 /* f */: {
        this.#grammar.stepValue();
        this.#buffer.append( this.#formatter.beforeValue( this.#grammar.depth ) );
        this.#buffer.append( LITERAL_FALSE_BYTES );

        return;
      }
      case 0x6E /* n */: {
        this.#grammar.stepValue();
        this.#buffer.append( this.#formatter.beforeValue( this.#grammar.depth ) );
        this.#buffer.append( LITERAL_NULL_BYTES );

        return;
      }
      default: {
        this.#grammar.stepValue();
        this.#buffer.append( this.#formatter.beforeValue( this.#grammar.depth ) );
        this.#buffer.append( token.subarray( start, end ) );

        return;
      }
    }
  }

  /**
   * Validate and write a complete JSON value (primitive, array, or object),
   * applying all configured validation and formatting rules atomically.
   *
   * @param value Raw UTF-8 bytes representing a single complete JSON value.
   * @throws {Error} If the writer has already been closed.
   * @throws {SyntaxError} If a value is not expected at the current grammar position or `value` is invalid.
   * @throws {RangeError} If the combined nesting depth exceeds `maxDepth`.
   * @throws {TypeError} If invalid UTF-8 is encountered.
   */
  writeValue( value: Uint8Array ): void {
    if ( this.#closed ) {
      throw new Error( "Cannot write to a closed writer" );
    }

    this.#grammar.assertCanBeginValue();

    const maxDepth = this.#grammar.maxDepth - this.#grammar.depth;
    const uniqueNames = this.#scope.uniqueNames;
    const reader = new JSONTextReader( { maxDepth, uniqueNames } );

    reader.push( value );
    reader.close();

    const tokens: Uint8Array[] = [];

    for ( const token of reader ) {
      tokens.push( token );
    }

    for ( let index = 0; index < tokens.length; index++ ) {
      this.writeToken( tokens[index] );
    }
  }
}

export default JSONTextWriter;
export type { JSONTextWriterOptions };
