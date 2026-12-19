import { EMPTY_BYTES } from "#src/common/constants.ts";

/**
 * Growable byte buffer for sequential output accumulation and chunk extraction.
 */
class ByteBuffer {
  /**
   * The underlying pre-allocated byte array.
   */
  #bytes: Uint8Array;

  /**
   * The number of valid bytes currently written.
   */
  #size: number;

  /**
   * Initialize a new instance of the ByteBuffer class.
   *
   * @param capacity Initial byte capacity.
   * @throws {TypeError} If `capacity` is not a number.
   * @throws {RangeError} If `capacity` is not a non-negative integer.
   */
  constructor( capacity: number ) {
    if ( typeof capacity !== "number" ) {
      throw new TypeError( "capacity must be a number" );
    }

    if ( !Number.isInteger( capacity ) || capacity < 0 ) {
      throw new RangeError( "Invalid capacity: must be a non-negative integer" );
    }

    this.#bytes = new Uint8Array( capacity );
    this.#size = 0;
  }

  /**
   * Get a zero-copy view of the currently written bytes.
   */
  get bytes(): Uint8Array {
    return this.#bytes.subarray( 0, this.#size );
  }

  /**
   * Get the number of bytes currently written in the buffer.
   */
  get size(): number {
    return this.#size;
  }

  /**
   * Append a byte array to the buffer, growing capacity exponentially if needed.
   *
   * @param bytes The byte array to append.
   */
  append( bytes: Uint8Array ): void {
    if ( bytes.length === 0 ) {
      return;
    }

    const required = this.#size + bytes.length;

    if ( required > this.#bytes.length ) {
      const capacity = Math.max( required, this.#bytes.length * 2 );
      const next = new Uint8Array( capacity );

      if ( this.#size > 0 ) {
        next.set( this.#bytes.subarray( 0, this.#size ), 0 );
      }

      this.#bytes = next;
    }

    this.#bytes.set( bytes, this.#size );
    this.#size = required;
  }

  /**
   * Copy and return all written bytes, resetting the write cursor to `0`
   * while retaining the allocated underlying capacity.
   *
   * @returns A standalone `Uint8Array` containing the extracted bytes.
   */
  pull(): Uint8Array {
    if ( this.#size === 0 ) {
      return EMPTY_BYTES;
    }

    const output = this.#bytes.slice( 0, this.#size );

    this.#size = 0;

    return output;
  }

  /**
   * Reset the write cursor to `0`, discarding any buffered bytes.
   */
  reset(): void {
    this.#size = 0;
  }
}

export default ByteBuffer;
