/**
 * Configuration options for {@link JSONNameScope}.
 */
type JSONNameScopeOptions = {
  /**
   * Whether to require unique property names within the same JSON object.
   *
   * @default true
   */
  uniqueNames?: boolean;
};

/**
 * Scoped uniqueness guard for object property names across nesting levels.
 *
 * @see {@link https://www.rfc-editor.org/info/rfc8259 | RFC 8259}
 */
class JSONNameScope {
  /**
   * The current object nesting depth.
   */
  #depth: number;

  /**
   * The most recently added property name at each object nesting depth.
   */
  #names: ( string | undefined )[];

  /**
   * The set of seen property names at each object nesting depth.
   */
  #scopes: Set<string>[];

  /**
   * Whether property names must be unique within the same object scope.
   */
  #uniqueNames: boolean;

  /**
   * Initialize a new instance of the JSONNameScope class.
   *
   * @param options Optional name scope configuration options.
   * @throws {TypeError} If `options` is not an object or `uniqueNames` is not a boolean.
   */
  constructor( options?: JSONNameScopeOptions ) {
    let uniqueNames = true;

    if ( options !== undefined ) {
      if ( typeof options !== "object" || options === null ) {
        throw new TypeError( "options must be an object" );
      }

      if ( options.uniqueNames !== undefined ) {
        if ( typeof options.uniqueNames !== "boolean" ) {
          throw new TypeError( "uniqueNames must be a boolean" );
        }

        uniqueNames = options.uniqueNames;
      }
    }

    this.#depth = 0;
    this.#names = [];
    this.#scopes = [];
    this.#uniqueNames = uniqueNames;
  }

  /**
   * Get the current object nesting depth.
   */
  get depth(): number {
    return this.#depth;
  }

  /**
   * Get whether property names must be unique within the same object scope.
   */
  get uniqueNames(): boolean {
    return this.#uniqueNames;
  }

  /**
   * Record a property name in the current object scope and reject duplicates when `uniqueNames` is enabled.
   *
   * @param name The decoded object property name.
   * @throws {Error} If called outside an active object scope (`depth === 0`).
   * @throws {SyntaxError} If `uniqueNames` is `true` and `name` already exists in the current scope.
   */
  add( name: string ): void {
    if ( this.#depth === 0 ) {
      throw new Error( "Cannot add property name outside an object scope" );
    }

    if ( this.#uniqueNames ) {
      const scope = this.#scopes[this.#depth - 1];

      if ( scope.has( name ) ) {
        throw new SyntaxError( `Duplicate object name ${name}` );
      }

      scope.add( name );
    }

    this.#names[this.#depth - 1] = name;
  }

  /**
   * Get the most recently recorded property name at the given zero-based object nesting level.
   *
   * @param level The zero-based object nesting level (`0 <= level < depth`).
   * @returns The decoded property name at `level`, or `undefined` if out of range or no name has been added yet.
   */
  at( level: number ): string | undefined {
    if ( !Number.isInteger( level ) || level < 0 || level >= this.#depth ) {
      return undefined;
    }

    return this.#names[level];
  }

  /**
   * Exit the current object scope and clear its recorded property names.
   */
  pop(): void {
    if ( this.#depth === 0 ) {
      return;
    }

    this.#depth--;
    this.#names[this.#depth] = undefined;

    if ( this.#uniqueNames ) {
      this.#scopes[this.#depth].clear();
    }
  }

  /**
   * Enter a new object scope, allocating or reusing a property name set when `uniqueNames` is enabled.
   */
  push(): void {
    if ( this.#uniqueNames && this.#depth >= this.#scopes.length ) {
      this.#scopes.push( new Set() );
    }

    this.#names[this.#depth] = undefined;
    this.#depth++;
  }

  /**
   * Reset the name scope state, clearing all active object scopes.
   */
  reset(): void {
    for ( let index = 0; index < this.#depth; index++ ) {
      this.#names[index] = undefined;

      if ( this.#uniqueNames ) {
        this.#scopes[index].clear();
      }
    }

    this.#depth = 0;
  }
}

export default JSONNameScope;
export type { JSONNameScopeOptions };
