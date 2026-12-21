import type { JSONStructuredValue } from "#src/common/types.ts";

/**
 * Configuration options for {@link JSONGrammar}.
 */
type JSONGrammarOptions = {
  /**
   * The maximum allowed nesting depth of JSON arrays and objects.
   *
   * @default 10000
   */
  maxDepth?: number;
};

/**
 * JSON grammar pushdown automaton.
 *
 * @see {@link https://www.rfc-editor.org/info/rfc8259 | RFC 8259}
 */
class JSONGrammar {
  /**
   * Whether the top-level JSON value is complete.
   */
  #done: boolean;

  /**
   * The maximum allowed container nesting depth.
   */
  #maxDepth: number;

  /**
   * The stack of previous state counters.
   */
  #stack: number[];

  /**
   * The current state counter, 0: top-level, positive: array, negative: object.
   */
  #state: number;

  /**
   * Initialize a new instance of the JSONGrammar class.
   *
   * @param options Optional grammar configuration options.
   * @throws {TypeError} If `options` is not an object or `maxDepth` is not a number.
   * @throws {RangeError} If `maxDepth` is not a non-negative integer.
   */
  constructor( options?: JSONGrammarOptions ) {
    let maxDepth = 10000;

    if ( options !== undefined ) {
      if ( typeof options !== "object" || options === null ) {
        throw new TypeError( "options must be an object" );
      }

      if ( options.maxDepth !== undefined ) {
        if ( typeof options.maxDepth !== "number" ) {
          throw new TypeError( "maxDepth must be a number" );
        }

        if ( !Number.isInteger( options.maxDepth ) || options.maxDepth < 0 ) {
          throw new RangeError( "Invalid maxDepth: must be a non-negative integer" );
        }

        maxDepth = options.maxDepth;
      }
    }

    this.#done = false;
    this.#maxDepth = maxDepth;
    this.#stack = [];
    this.#state = 0;
  }

  /**
   * Get the current container context (`"array"` or `"object"`), or `undefined` at top-level.
   */
  get context(): JSONStructuredValue | undefined {
    if ( this.#state > 0 ) {
      return "array";
    }

    if ( this.#state < 0 ) {
      return "object";
    }

    return undefined;
  }

  /**
   * Get the current nesting depth of arrays and objects.
   */
  get depth(): number {
    return this.#stack.length;
  }

  /**
   * Get whether the top-level JSON value is complete.
   */
  get done(): boolean {
    return this.#done;
  }

  /**
   * Get the maximum allowed container nesting depth.
   */
  get maxDepth(): number {
    return this.#maxDepth;
  }

  /**
   * Assert that a JSON value can begin in the current grammar state without mutating state.
   *
   * @throws {SyntaxError} If a value is not expected in the current grammar state.
   */
  assertCanBeginValue(): void {
    this.assertNotDone();

    if ( this.#state > 0 ) {
      if ( ( this.#state - 1 & 1 ) !== 0 ) {
        throw new SyntaxError( "Expected ',' or ']' after array element" );
      }
    } else if ( this.#state < 0 ) {
      if ( this.#state === -1 ) {
        throw new SyntaxError( "Expected property name or '}'" );
      }

      if ( ( ~this.#state & 3 ) === 0 ) {
        throw new SyntaxError( "Expected double-quoted property name" );
      }

      if ( ( ~this.#state & 3 ) === 1 ) {
        throw new SyntaxError( "Expected ':' after property name in object" );
      }

      if ( ( ~this.#state & 3 ) === 3 ) {
        throw new SyntaxError( "Expected ',' or '}' after property value in object" );
      }
    }
  }

  /**
   * Assert that the top-level JSON value is complete.
   *
   * @throws {SyntaxError} If the JSON text is incomplete.
   */
  assertDone(): void {
    if ( !this.#done ) {
      throw new SyntaxError( "Unexpected end of data" );
    }
  }

  /**
   * Assert that the top-level JSON value has not yet completed.
   *
   * @throws {SyntaxError} If the top-level JSON value is already complete.
   */
  assertNotDone(): void {
    if ( this.#done ) {
      throw new SyntaxError( "Unexpected non-whitespace character after JSON data" );
    }
  }

  /**
   * Get the container context and active zero-based element or member index at the given nesting depth.
   *
   * An index of `-1` indicates that the container was opened but no element or property name has been read yet.
   *
   * @param level The zero-based nesting level (`0 <= level < depth`).
   * @returns The container context and index at `level`, or `undefined` if out of range.
   */
  at( level: number ): { context: JSONStructuredValue; index: number } | undefined {
    const depth = this.#stack.length;

    if ( !Number.isInteger( level ) || level < 0 || level >= depth ) {
      return undefined;
    }

    if ( level < depth - 1 ) {
      const state = this.#stack[level + 1];

      if ( state > 0 ) {
        return { context: "array", index: Math.floor( ( state - 1 ) / 2 ) };
      }

      return { context: "object", index: Math.floor( ( -state - 3 ) / 4 ) };
    }

    if ( this.#state > 0 ) {
      return {
        context: "array",
        index: this.#state === 1 ? -1 : Math.floor( ( this.#state - 2 ) / 2 ),
      };
    }

    return {
      context: "object",
      index: this.#state === -1 ? -1 : Math.floor( ( -this.#state - 2 ) / 4 ),
    };
  }

  /**
   * Return whether the grammar is currently expecting an object property name.
   *
   * @returns `true` if an object property name is expected next, or `false` otherwise.
   */
  expectsName(): boolean {
    return this.#state < 0 && ( ~this.#state & 3 ) === 0;
  }

  /**
   * Reset the grammar state to its initial top-level configuration.
   */
  reset(): void {
    this.#state = 0;
    this.#stack.length = 0;
    this.#done = false;
  }

  /**
   * Advance the grammar state for an opening array bracket (`[`).
   *
   * @throws {SyntaxError} If an array cannot begin in the current grammar state.
   * @throws {RangeError} If the maximum nesting depth is exceeded.
   */
  stepBeginArray(): void {
    this.assertCanBeginValue();

    if ( this.#stack.length >= this.#maxDepth ) {
      throw new RangeError( "Maximum nesting depth exceeded" );
    }

    this.#stack.push( this.#state );
    this.#state = 1;
  }

  /**
   * Advance the grammar state for an opening object brace (`{`).
   *
   * @throws {SyntaxError} If an object cannot begin in the current grammar state.
   * @throws {RangeError} If the maximum nesting depth is exceeded.
   */
  stepBeginObject(): void {
    this.assertCanBeginValue();

    if ( this.#stack.length >= this.#maxDepth ) {
      throw new RangeError( "Maximum nesting depth exceeded" );
    }

    this.#stack.push( this.#state );
    this.#state = -1;
  }

  /**
   * Advance the grammar state for a closing array bracket (`]`).
   *
   * @throws {SyntaxError} If the current container is not an array or a value is expected after a comma.
   */
  stepEndArray(): void {
    this.assertNotDone();

    if ( !( this.#state > 0 ) ) {
      throw new SyntaxError( "Unexpected character" );
    }

    if ( this.#state - 1 > 0 && ( this.#state - 1 & 1 ) === 0 ) {
      throw new SyntaxError( "Unexpected character" );
    }

    this.#state = this.#stack.pop()!;

    if ( this.#state === 0 ) {
      this.#done = true;
    } else if ( this.#state > 0 ) {
      this.#state++;
    } else if ( this.#state < 0 ) {
      this.#state--;
    }
  }

  /**
   * Advance the grammar state for a closing object brace (`}`).
   *
   * @throws {SyntaxError} If the current container is not an object or an object member is incomplete.
   */
  stepEndObject(): void {
    this.assertNotDone();

    if ( !( this.#state < 0 ) ) {
      throw new SyntaxError( "Unexpected character" );
    }

    if ( this.#state === -1 || ( ~this.#state & 3 ) === 3 ) {
      this.#state = this.#stack.pop()!;

      if ( this.#state === 0 ) {
        this.#done = true;
      } else if ( this.#state > 0 ) {
        this.#state++;
      } else if ( this.#state < 0 ) {
        this.#state--;
      }

      return;
    }

    if ( ( ~this.#state & 3 ) === 0 ) {
      throw new SyntaxError( "Expected double-quoted property name" );
    }

    if ( ( ~this.#state & 3 ) === 1 ) {
      throw new SyntaxError( "Expected ':' after property name in object" );
    }

    throw new SyntaxError( "Unexpected character" );
  }

  /**
   * Advance the grammar state for an object property name.
   *
   * @throws {SyntaxError} If a property name is not expected in the current grammar state.
   */
  stepName(): void {
    this.assertNotDone();

    if ( !( this.#state < 0 ) ) {
      throw new SyntaxError( "Unexpected character" );
    }

    if ( ( ~this.#state & 3 ) === 1 ) {
      throw new SyntaxError( "Expected ':' after property name in object" );
    }

    if ( ( ~this.#state & 3 ) === 3 ) {
      throw new SyntaxError( "Expected ',' or '}' after property value in object" );
    }

    if ( ( ~this.#state & 3 ) !== 0 ) {
      throw new SyntaxError( "Unexpected character" );
    }

    this.#state--;
  }

  /**
   * Advance the grammar state for a name separator (`:`).
   *
   * @throws {SyntaxError} If a name separator is not expected in the current grammar state.
   */
  stepNameSeparator(): void {
    this.assertNotDone();

    if ( this.#state > 0 ) {
      if ( ( this.#state - 1 & 1 ) !== 0 ) {
        throw new SyntaxError( "Expected ',' or ']' after array element" );
      }

      throw new SyntaxError( "Unexpected character" );
    }

    if ( !( this.#state < 0 ) ) {
      throw new SyntaxError( "Unexpected character" );
    }

    if ( this.#state === -1 ) {
      throw new SyntaxError( "Expected property name or '}'" );
    }

    if ( ( ~this.#state & 3 ) === 0 ) {
      throw new SyntaxError( "Expected double-quoted property name" );
    }

    if ( ( ~this.#state & 3 ) === 3 ) {
      throw new SyntaxError( "Expected ',' or '}' after property value in object" );
    }

    if ( ( ~this.#state & 3 ) !== 1 ) {
      throw new SyntaxError( "Unexpected character" );
    }

    this.#state--;
  }

  /**
   * Advance the grammar state for a primitive value (`string`, `number`, `true`, `false`, or `null`).
   *
   * @throws {SyntaxError} If a value is not expected in the current grammar state.
   */
  stepValue(): void {
    this.assertCanBeginValue();

    if ( this.#state === 0 ) {
      this.#done = true;

      return;
    }

    if ( this.#state > 0 ) {
      this.#state++;
    } else if ( this.#state < 0 ) {
      this.#state--;
    }
  }

  /**
   * Advance the grammar state for a value separator (`,`).
   *
   * @throws {SyntaxError} If a value separator is not expected in the current grammar state.
   */
  stepValueSeparator(): void {
    this.assertNotDone();

    if ( this.#state === 0 ) {
      throw new SyntaxError( "Unexpected character" );
    }

    if ( this.#state > 0 ) {
      if ( this.#state - 1 === 0 || ( this.#state - 1 & 1 ) === 0 ) {
        throw new SyntaxError( "Unexpected character" );
      }

      this.#state++;
    } else if ( this.#state < 0 ) {
      if ( this.#state === -1 ) {
        throw new SyntaxError( "Expected property name or '}'" );
      }

      if ( ( ~this.#state & 3 ) === 0 ) {
        throw new SyntaxError( "Expected double-quoted property name" );
      }

      if ( ( ~this.#state & 3 ) === 1 ) {
        throw new SyntaxError( "Expected ':' after property name in object" );
      }

      if ( ( ~this.#state & 3 ) !== 3 ) {
        throw new SyntaxError( "Unexpected character" );
      }

      this.#state--;
    }
  }
}

export default JSONGrammar;
export type { JSONGrammarOptions };
