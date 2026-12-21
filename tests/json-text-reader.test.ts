import JSONTextReader from "@src/core/json-text-reader.ts";
import JSONPointer from "@src/extensions/json-pointer.ts";
import { expect } from "@std/expect";

Deno.test("[unit] json-text-reader", async ( test ) => {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  await test.step("[scenario] constructor and options", async ( test ) => {
    await test.step("[case] should initialize with default state", () => {
      const reader = new JSONTextReader();

      expect( reader.depth ).toBe( 0 );
      expect( reader.done ).toBe( false );
      expect( reader.offset ).toBe( 0 );
      expect( reader.peekKind() ).toBeUndefined();
      expect( reader.readToken() ).toBeUndefined();
    });

    await test.step("[case] should throw TypeError when options receive invalid types", () => {
      expect( () => new JSONTextReader( null as unknown as Record<string, never> ) )
        .toThrow( TypeError );

      expect( () => new JSONTextReader( 1 as unknown as Record<string, never> ) )
        .toThrow( TypeError );

      expect( () => new JSONTextReader( { uniqueNames: 1 as unknown as boolean } ) )
        .toThrow( TypeError );

      expect( () => new JSONTextReader( { maxDepth: "10" as unknown as number } ) )
        .toThrow( TypeError );
    });

    await test.step("[case] should throw RangeError when maxDepth is negative, fractional, or NaN", () => {
      expect( () => new JSONTextReader( { maxDepth: -1 } ) ).toThrow( RangeError );
      expect( () => new JSONTextReader( { maxDepth: 1.5 } ) ).toThrow( RangeError );
      expect( () => new JSONTextReader( { maxDepth: NaN } ) ).toThrow( RangeError );
    });

    await test.step("[case] should enforce uniqueNames option", () => {
      const chunk = encoder.encode( '{"a":1,"a":2}' );
      let reader = new JSONTextReader();

      reader.push( chunk );
      reader.close();

      expect( () => Array.from( reader ) ).toThrow( "Duplicate object name a" );

      reader = new JSONTextReader( { uniqueNames: false } );
      reader.push( chunk );
      reader.close();

      expect( Array.from( reader ).length ).toBe( 9 );
    });

    await test.step("[case] should strictly reject invalid UTF-8 in values and property names", () => {
      const invalidValue = new Uint8Array( [ 0x22, 0xFF, 0x22 ] );
      const reader = new JSONTextReader();

      reader.push( invalidValue );
      reader.close();

      expect( () => reader.readToken() ).toThrow( TypeError );

      const invalidName = new Uint8Array( [ 0x7B, 0x22, 0xFF, 0x22, 0x3A, 0x31, 0x7D ] );
      const laxNames = new JSONTextReader( { uniqueNames: false } );

      laxNames.push( invalidName );
      laxNames.close();
      laxNames.readToken();

      expect( () => laxNames.readToken() ).toThrow( TypeError );
    });

    await test.step("[case] should enforce maxDepth option on arrays", () => {
      const reader = new JSONTextReader( { maxDepth: 1 } );

      reader.push( encoder.encode( "[[1]]" ) );
      reader.close();
      reader.readToken();

      expect( () => reader.readToken() ).toThrow( RangeError );
      expect( reader.depth ).toBe( 1 );
    });

    await test.step("[case] should enforce maxDepth option on objects", () => {
      const reader = new JSONTextReader( { maxDepth: 1 } );

      reader.push( encoder.encode( '{"a":{}}' ) );
      reader.close();
      reader.readToken();
      reader.readToken();
      reader.readToken();

      expect( () => reader.readToken() ).toThrow( RangeError );
      expect( reader.depth ).toBe( 1 );
    });

    await test.step("[case] should enforce maxDepth 0 (scalars only)", () => {
      const reader = new JSONTextReader( { maxDepth: 0 } );

      reader.push( encoder.encode( "[]" ) );
      reader.close();

      expect( () => reader.readToken() ).toThrow( RangeError );
      expect( reader.depth ).toBe( 0 );

      reader.reset();
      reader.push( encoder.encode( "42" ) );
      reader.close();

      expect( decoder.decode( reader.readToken()! ) ).toBe( "42" );
      expect( reader.done ).toBe( true );
    });

    await test.step("[case] should reject UTF-8 BOM and overlong UTF-8 while allowing escaped lone surrogates", () => {
      const bom = new Uint8Array( [ 0xEF, 0xBB, 0xBF, 0x31 ] );
      const reader = new JSONTextReader();

      reader.push( bom );
      reader.close();

      expect( () => reader.readToken() ).toThrow( "Unexpected character" );

      reader.reset();
      reader.push( new Uint8Array( [ 0x22, 0xC0, 0xAF, 0x22 ] ) );
      reader.close();

      expect( () => reader.readToken() ).toThrow( TypeError );

      reader.reset();
      reader.push( encoder.encode( '"\\uD800"' ) );
      reader.close();

      expect( decoder.decode( reader.readToken()! ) ).toBe( '"\\uD800"' );
    });
  });

  await test.step("[scenario] peekKind", async ( test ) => {
    await test.step("[case] should return token kind and advance offset past leading whitespace", () => {
      const reader = new JSONTextReader();

      reader.push( encoder.encode( "   true" ) );
      reader.close();

      expect( reader.peekKind() ).toBe( "true" );
      expect( reader.offset ).toBe( 3 );
    });

    await test.step("[case] should throw SyntaxError on unexpected EOF", () => {
      const reader = new JSONTextReader();

      reader.close();

      expect( () => reader.peekKind() ).toThrow( "Unexpected end of data" );
    });

    await test.step("[case] should throw SyntaxError on trailing data", () => {
      const reader = new JSONTextReader();

      reader.push( encoder.encode( "1 2" ) );
      reader.close();
      reader.readToken();

      expect( () => reader.peekKind() )
        .toThrow( "Unexpected non-whitespace character after JSON data" );
    });

    await test.step("[case] should throw SyntaxError on invalid byte", () => {
      const reader = new JSONTextReader();

      reader.push( encoder.encode( "#" ) );
      reader.close();

      expect( () => reader.peekKind() ).toThrow( "Unexpected character" );
    });
  });

  await test.step("[scenario] readToken and iterator", async ( test ) => {
    await test.step("[case] should read primitive tokens (null, true, false, number, string)", () => {
      const reader = new JSONTextReader();

      reader.push( encoder.encode( "null" ) );
      reader.close();

      expect( decoder.decode( reader.readToken()! ) ).toBe( "null" );

      reader.reset();
      reader.push( encoder.encode( "true" ) );
      reader.close();

      expect( decoder.decode( reader.readToken()! ) ).toBe( "true" );

      reader.reset();
      reader.push( encoder.encode( "false" ) );
      reader.close();

      expect( decoder.decode( reader.readToken()! ) ).toBe( "false" );

      reader.reset();
      reader.push( encoder.encode( "-12.5" ) );
      reader.close();

      expect( decoder.decode( reader.readToken()! ) ).toBe( "-12.5" );

      reader.reset();
      reader.push( encoder.encode( '"str"' ) );
      reader.close();

      expect( decoder.decode( reader.readToken()! ) ).toBe( '"str"' );
    });

    await test.step("[case] should iterate over structural and primitive tokens", () => {
      const reader = new JSONTextReader();

      reader.push( encoder.encode( '{"a":[1]}' ) );
      reader.close();

      const tokens = Array.from( reader, ( bytes ) => decoder.decode( bytes ) );

      expect( tokens ).toEqual( [ "{", '"a"', ":", "[", "1", "]", "}" ] );
      expect( reader.done ).toBe( true );
      expect( reader.depth ).toBe( 0 );
    });

    await test.step("[case] should return an IterableIterator from Symbol.iterator", () => {
      const reader = new JSONTextReader();

      reader.push( encoder.encode( "[1,2]" ) );
      reader.close();

      const iterator = reader[Symbol.iterator]();
      const tokens: string[] = [];

      for ( const token of iterator ) {
        tokens.push( decoder.decode( token ) );
      }

      expect( tokens ).toEqual( [ "[", "1", ",", "2", "]" ] );
    });

    await test.step("[case] should return undefined when token is incomplete and not closed", () => {
      for ( const sample of [ '"a', "1.", "12", "tru", "fal", "nul" ] ) {
        const reader = new JSONTextReader();

        reader.push( encoder.encode( sample ) );

        expect( reader.readToken() ).toBeUndefined();
      }
    });

    await test.step("[case] should throw SyntaxError on truncated tokens when closed", () => {
      const reader = new JSONTextReader();

      reader.close();

      expect( () => reader.readToken() ).toThrow( "Unexpected end of data" );

      reader.reset();
      reader.push( encoder.encode( '"unterminated' ) );
      reader.close();

      expect( () => reader.readToken() ).toThrow( "Unterminated string literal" );

      reader.reset();
      reader.push( encoder.encode( "1." ) );
      reader.close();

      expect( () => reader.readToken() ).toThrow( "Unexpected end of data" );

      reader.reset();
      reader.push( encoder.encode( "tru" ) );
      reader.close();

      expect( () => reader.readToken() ).toThrow( "Unexpected keyword" );

      reader.reset();
      reader.push( encoder.encode( "fals" ) );
      reader.close();

      expect( () => reader.readToken() ).toThrow( "Unexpected keyword" );

      reader.reset();
      reader.push( encoder.encode( "nul" ) );
      reader.close();

      expect( () => reader.readToken() ).toThrow( "Unexpected keyword" );
    });

    await test.step("[case] should throw SyntaxError on malformed tokens", () => {
      const reader = new JSONTextReader();

      reader.push( encoder.encode( '"\n"' ) );

      expect( () => reader.readToken() ).toThrow( "Bad character in string literal" );

      reader.reset();
      reader.push( encoder.encode( "01" ) );

      expect( () => reader.readToken() ).toThrow( "Unexpected non-digit" );

      reader.reset();
      reader.push( encoder.encode( "trux" ) );

      expect( () => reader.readToken() ).toThrow( "Unexpected keyword" );

      reader.reset();
      reader.push( encoder.encode( "falx" ) );

      expect( () => reader.readToken() ).toThrow( "Unexpected keyword" );

      reader.reset();
      reader.push( encoder.encode( "nulx" ) );

      expect( () => reader.readToken() ).toThrow( "Unexpected keyword" );

      reader.reset();
      reader.push( encoder.encode( "@" ) );

      expect( () => reader.readToken() ).toThrow( "Unexpected character" );
    });

    await test.step("[case] should reject trailing data immediately in readToken even before close", () => {
      for ( const sample of [ '123 "abc', "123 456", "123 tru", "123 }" ] ) {
        const reader = new JSONTextReader();

        reader.push( encoder.encode( sample ) );

        expect( decoder.decode( reader.readToken()! ) ).toBe( "123" );
        expect( reader.done ).toBe( true );
        expect( () => reader.readToken() )
          .toThrow( "Unexpected non-whitespace character after JSON data" );
      }
    });

    await test.step("[case] should prioritize grammar errors over lexer and UTF-8 errors on primitives", () => {
      const invalidStringInArray = new Uint8Array( [ 0x5B, 0x31, 0x20, 0x22, 0xFF, 0x22, 0x5D ] );
      const reader = new JSONTextReader();

      reader.push( invalidStringInArray );
      reader.close();
      reader.readToken();
      reader.readToken();

      expect( () => reader.readToken() )
        .toThrow( "Expected ',' or ']' after array element" );

      reader.reset();
      reader.push( encoder.encode( "{123" ) );
      reader.readToken();

      expect( () => reader.readToken() ).toThrow( "Expected property name or '}'" );

      reader.reset();
      reader.push( encoder.encode( "{01}" ) );
      reader.close();
      reader.readToken();

      expect( () => reader.readToken() ).toThrow( "Expected property name or '}'" );

      reader.reset();
      reader.push( encoder.encode( '[1 "unterminated' ) );
      reader.readToken();
      reader.readToken();

      expect( () => reader.readToken() )
        .toThrow( "Expected ',' or ']' after array element" );

      reader.reset();
      reader.push( encoder.encode( "{tru" ) );
      reader.readToken();

      expect( () => reader.readToken() ).toThrow( "Expected property name or '}'" );

      reader.reset();
      reader.push( encoder.encode( "{fal" ) );
      reader.readToken();

      expect( () => reader.readToken() ).toThrow( "Expected property name or '}'" );

      reader.reset();
      reader.push( encoder.encode( "{nul" ) );
      reader.readToken();

      expect( () => reader.readToken() ).toThrow( "Expected property name or '}'" );
    });
  });

  await test.step("[scenario] readValue and skipValue", async ( test ) => {
    await test.step("[case] should read scalar and composite values", () => {
      const reader = new JSONTextReader();

      reader.push( encoder.encode( '[42,{"a":[1,2]}]' ) );
      reader.close();

      expect( decoder.decode( reader.readToken()! ) ).toBe( "[" );
      expect( decoder.decode( reader.readValue()! ) ).toBe( "42" );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "," );
      expect( decoder.decode( reader.readValue()! ) ).toBe( '{"a":[1,2]}' );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "]" );
      expect( reader.done ).toBe( true );
      expect( reader.readValue() ).toBeUndefined();
    });

    await test.step("[case] should skip scalar and composite values", () => {
      const reader = new JSONTextReader();

      reader.push( encoder.encode( '[1,{"a":[2,3]},4]' ) );
      reader.close();

      expect( decoder.decode( reader.readToken()! ) ).toBe( "[" );
      expect( reader.skipValue() ).toBe( true );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "," );
      expect( reader.skipValue() ).toBe( true );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "," );
      expect( decoder.decode( reader.readValue()! ) ).toBe( "4" );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "]" );
      expect( reader.done ).toBe( true );
      expect( reader.skipValue() ).toBe( false );
    });

    await test.step("[case] should resume readValue across chunks", () => {
      const reader = new JSONTextReader();

      reader.push( encoder.encode( '"a' ) );

      expect( reader.readValue() ).toBeUndefined();

      reader.reset();
      reader.push( encoder.encode( " [1," ) );

      expect( reader.readValue() ).toBeUndefined();

      reader.push( encoder.encode( "2]" ) );
      reader.close();

      expect( decoder.decode( reader.readValue()! ) ).toBe( "[1,2]" );
    });

    await test.step("[case] should resume skipValue across chunks", () => {
      const reader = new JSONTextReader();

      reader.push( encoder.encode( '[{"a":[1,' ) );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "[" );
      expect( reader.skipValue() ).toBe( false );

      reader.push( encoder.encode( "2]},3]" ) );
      reader.close();

      expect( reader.skipValue() ).toBe( true );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "," );
      expect( decoder.decode( reader.readValue()! ) ).toBe( "3" );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "]" );
      expect( reader.done ).toBe( true );
    });

    await test.step("[case] should not leak anchor or target when interleaving readValue, skipValue, and readToken", () => {
      const reader = new JSONTextReader();

      // Interleave: readValue() suspended -> skipValue() finishes -> next readValue()
      reader.push( encoder.encode( "[[1," ) );
      reader.readToken();
      expect( reader.readValue() ).toBeUndefined();

      reader.push( encoder.encode( "2],[3]]" ) );
      reader.close();
      expect( reader.skipValue() ).toBe( true );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "," );
      expect( decoder.decode( reader.readValue()! ) ).toBe( "[3]" );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "]" );
      expect( reader.done ).toBe( true );

      // Interleave: skipValue() suspended -> readToken() finishes -> next readValue()
      reader.reset();
      reader.push( encoder.encode( "[[1," ) );
      reader.readToken();
      expect( reader.skipValue() ).toBe( false );

      reader.push( encoder.encode( "2],[3]]" ) );
      reader.close();
      expect( decoder.decode( reader.readToken()! ) ).toBe( "2" );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "]" );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "," );
      expect( decoder.decode( reader.readValue()! ) ).toBe( "[3]" );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "]" );
      expect( reader.done ).toBe( true );

      // Interleave: skipValue() suspended -> readValue() starts fresh on next value
      reader.reset();
      reader.push( encoder.encode( "[[1," ) );
      reader.readToken();
      expect( reader.skipValue() ).toBe( false );

      reader.push( encoder.encode( "2]]" ) );
      reader.close();
      expect( decoder.decode( reader.readValue()! ) ).toBe( "2" );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "]" );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "]" );
      expect( reader.done ).toBe( true );
    });

    await test.step("[case] should throw SyntaxError when called in non-value grammar positions", () => {
      const reader = new JSONTextReader();

      reader.push( encoder.encode( '{"a":1}' ) );
      reader.close();
      reader.readToken();

      expect( () => reader.readValue() ).toThrow( "Expected property name or '}'" );

      reader.reset();
      reader.push( encoder.encode( '{"a":1}' ) );
      reader.close();
      reader.readToken();
      reader.readToken();

      expect( () => reader.skipValue() ).toThrow( "Expected ':' after property name in object" );

      reader.reset();
      reader.push( encoder.encode( "[]" ) );
      reader.close();
      reader.readToken();

      expect( () => reader.readValue() ).toThrow( "Unexpected character" );
      expect( reader.done ).toBe( false );
      expect( reader.depth ).toBe( 1 );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "]" );
      expect( reader.done ).toBe( true );

      reader.reset();
      reader.push( encoder.encode( "}" ) );
      reader.close();

      expect( () => reader.skipValue() ).toThrow( "Unexpected character" );
      expect( reader.done ).toBe( false );
      expect( reader.depth ).toBe( 0 );
    });
  });

  await test.step("[scenario] stream lifecycle (push, close, reset)", async ( test ) => {
    await test.step("[case] should complete pending number after push and close", () => {
      const reader = new JSONTextReader();

      reader.push( encoder.encode( "12" ) );

      expect( reader.readToken() ).toBeUndefined();

      reader.push( encoder.encode( "3" ) );
      reader.close();

      expect( decoder.decode( reader.readToken()! ) ).toBe( "123" );
      expect( reader.done ).toBe( true );
    });

    await test.step("[case] should handle numbers split across chunks and terminated by delimiters", () => {
      const reader = new JSONTextReader();

      reader.push( encoder.encode( "0" ) );
      expect( reader.readToken() ).toBeUndefined();

      reader.push( encoder.encode( "1" ) );
      expect( () => reader.readToken() ).toThrow( "Unexpected non-digit" );

      reader.reset();
      reader.push( encoder.encode( "[1." ) );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "[" );
      expect( reader.readToken() ).toBeUndefined();

      reader.push( encoder.encode( "5e+" ) );
      expect( reader.readToken() ).toBeUndefined();

      reader.push( encoder.encode( "2," ) );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "1.5e+2" );
      expect( decoder.decode( reader.readToken()! ) ).toBe( "," );
    });

    await test.step("[case] should throw Error when pushing to a closed reader", () => {
      const reader = new JSONTextReader();

      reader.close();

      expect( () => reader.push( encoder.encode( "123" ) ) )
        .toThrow( "Cannot push to a closed reader" );
    });

    await test.step("[case] should reset reader state for reuse", () => {
      const reader = new JSONTextReader();

      reader.push( encoder.encode( "[1" ) );

      expect( decoder.decode( reader.readToken()! ) ).toBe( "[" );
      expect( reader.depth ).toBe( 1 );

      reader.reset();

      expect( reader.depth ).toBe( 0 );
      expect( reader.done ).toBe( false );
      expect( reader.offset ).toBe( 0 );

      reader.push( encoder.encode( "true" ) );
      reader.close();

      expect( decoder.decode( reader.readToken()! ) ).toBe( "true" );
      expect( reader.done ).toBe( true );
    });
  });

  await test.step("[scenario] path tracking", async ( test ) => {
    await test.step("[case] should track structural path across nested objects and arrays", () => {
      const reader = new JSONTextReader();
      const input = '{"a/b":[10,{"~c":true}],"d":[]}';

      reader.push( encoder.encode( input ) );
      reader.close();

      expect( reader.path ).toEqual( [] );

      const trace: [ string, readonly (string | number)[] ][] = [];

      for ( const token of reader ) {
        trace.push( [ decoder.decode( token ), reader.path ] );
      }

      expect( trace ).toEqual( [
        [ "{", [] ],
        [ '"a/b"', [ "a/b" ] ],
        [ ":", [ "a/b" ] ],
        [ "[", [ "a/b" ] ],
        [ "10", [ "a/b", 0 ] ],
        [ ",", [ "a/b", 0 ] ],
        [ "{", [ "a/b", 1 ] ],
        [ '"~c"', [ "a/b", 1, "~c" ] ],
        [ ":", [ "a/b", 1, "~c" ] ],
        [ "true", [ "a/b", 1, "~c" ] ],
        [ "}", [ "a/b", 1 ] ],
        [ "]", [ "a/b" ] ],
        [ ",", [ "a/b" ] ],
        [ '"d"', [ "d" ] ],
        [ ":", [ "d" ] ],
        [ "[", [ "d" ] ],
        [ "]", [ "d" ] ],
        [ "}", [] ],
      ] );
    });

    await test.step("[case] should track path accurately with readValue, skipValue, uniqueNames false, JSONPointer.from, and reset", () => {
      const reader = new JSONTextReader( { uniqueNames: false } );
      const input = '{"x":[{"k\\u002F1":1},{"k":2}],"y":3}';

      reader.push( encoder.encode( input ) );
      reader.close();

      expect( decoder.decode( reader.readToken()! ) ).toBe( "{" );
      expect( reader.path ).toEqual( [] );

      expect( decoder.decode( reader.readToken()! ) ).toBe( '"x"' );
      expect( decoder.decode( reader.readToken()! ) ).toBe( ":" );
      expect( reader.path ).toEqual( [ "x" ] );

      expect( decoder.decode( reader.readToken()! ) ).toBe( "[" );
      expect( reader.path ).toEqual( [ "x" ] );

      expect( reader.skipValue() ).toBe( true );
      expect( reader.path ).toEqual( [ "x", 0 ] );

      expect( decoder.decode( reader.readToken()! ) ).toBe( "," );
      expect( decoder.decode( reader.readValue()! ) ).toBe( '{"k":2}' );
      expect( reader.path ).toEqual( [ "x", 1 ] );
      expect( JSONPointer.from( reader.path ).toString() ).toBe( "/x/1" );

      reader.reset();
      expect( reader.path ).toEqual( [] );
    });
  });
});
