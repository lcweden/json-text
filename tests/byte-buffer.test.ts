import ByteBuffer from "@src/modules/byte-buffer.ts";
import { expect } from "@std/expect";

Deno.test("[unit] byte-buffer", async ( test ) => {
  await test.step("[scenario] constructor and initial state", async ( test ) => {
    await test.step("[case] should initialize with given capacity and empty size", () => {
      const buffer = new ByteBuffer( 8 );

      expect( buffer.size ).toBe( 0 );
      expect( buffer.bytes ).toEqual( new Uint8Array( 0 ) );
    });

    await test.step("[case] should throw TypeError when capacity is not a number", () => {
      expect( () => new ByteBuffer( "8" as unknown as number ) ).toThrow( TypeError );
    });

    await test.step("[case] should throw RangeError when capacity is negative, fractional, or NaN", () => {
      expect( () => new ByteBuffer( -1 ) ).toThrow( RangeError );
      expect( () => new ByteBuffer( 1.5 ) ).toThrow( RangeError );
      expect( () => new ByteBuffer( NaN ) ).toThrow( RangeError );
    });
  });

  await test.step("[scenario] append and capacity growth", async ( test ) => {
    const encoder = new TextEncoder();

    await test.step("[case] should ignore empty byte arrays without reallocating", () => {
      const buffer = new ByteBuffer( 0 );
      const underlying = buffer.bytes.buffer;

      buffer.append( new Uint8Array( 0 ) );

      expect( buffer.size ).toBe( 0 );
      expect( buffer.bytes.buffer ).toBe( underlying );
    });

    await test.step("[case] should append bytes within initial capacity without reallocating", () => {
      const buffer = new ByteBuffer( 8 );

      buffer.append( encoder.encode( "abc" ) );

      const underlying = buffer.bytes.buffer;

      buffer.append( encoder.encode( "def" ) );

      expect( buffer.size ).toBe( 6 );
      expect( buffer.bytes ).toEqual( encoder.encode( "abcdef" ) );
      expect( buffer.bytes.buffer ).toBe( underlying );
    });

    await test.step("[case] should double capacity when required size exceeds current capacity", () => {
      const buffer = new ByteBuffer( 4 );

      buffer.append( encoder.encode( "abc" ) );

      const initialBuffer = buffer.bytes.buffer;

      buffer.append( encoder.encode( "def" ) );

      expect( buffer.size ).toBe( 6 );
      expect( buffer.bytes ).toEqual( encoder.encode( "abcdef" ) );
      expect( buffer.bytes.buffer ).not.toBe( initialBuffer );
      expect( buffer.bytes.buffer.byteLength ).toBe( 8 );
    });

    await test.step("[case] should grow directly to required size from zero capacity", () => {
      const buffer = new ByteBuffer( 0 );

      buffer.append( encoder.encode( "hello" ) );

      expect( buffer.size ).toBe( 5 );
      expect( buffer.bytes ).toEqual( encoder.encode( "hello" ) );
      expect( buffer.bytes.buffer.byteLength ).toBe( 5 );
    });
  });

  await test.step("[scenario] pull and reset", async ( test ) => {
    const encoder = new TextEncoder();

    await test.step("[case] should return empty bytes when pulling from an empty buffer", () => {
      const buffer = new ByteBuffer( 8 );

      expect( buffer.pull() ).toEqual( new Uint8Array( 0 ) );
      expect( buffer.size ).toBe( 0 );
    });

    await test.step("[case] should pull standalone copy and reset size while retaining capacity", () => {
      const buffer = new ByteBuffer( 8 );

      buffer.append( encoder.encode( "hello" ) );

      const underlying = buffer.bytes.buffer;
      const pulled = buffer.pull();

      expect( pulled ).toEqual( encoder.encode( "hello" ) );
      expect( pulled.buffer ).not.toBe( underlying );
      expect( buffer.size ).toBe( 0 );

      buffer.append( encoder.encode( "world" ) );

      expect( buffer.bytes.buffer ).toBe( underlying );
    });

    await test.step("[case] should reset size to zero", () => {
      const buffer = new ByteBuffer( 8 );

      buffer.append( encoder.encode( "abc" ) );
      buffer.reset();

      expect( buffer.size ).toBe( 0 );
      expect( buffer.bytes ).toEqual( new Uint8Array( 0 ) );
    });
  });
});
