import JSONTextWriter from "@src/core/json-text-writer.ts";
import JSONPointer from "@src/extensions/json-pointer.ts";
import { expect } from "@std/expect";

Deno.test("[unit] json-text-writer", async ( test ) => {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  await test.step("[scenario] constructor and options", async ( test ) => {
    await test.step("[case] should initialize with default state", () => {
      const writer = new JSONTextWriter();

      expect( writer.depth ).toBe( 0 );
      expect( writer.done ).toBe( false );
      expect( writer.offset ).toBe( 0 );
      expect( writer.pull() ).toEqual( new Uint8Array( 0 ) );
    });

    await test.step("[case] should throw TypeError when options receive invalid types", () => {
      expect( () => new JSONTextWriter( null as unknown as Record<string, never> ) )
        .toThrow( TypeError );

      expect( () => new JSONTextWriter( 1 as unknown as Record<string, never> ) )
        .toThrow( TypeError );

      expect( () => new JSONTextWriter( { maxDepth: "10" as unknown as number } ) )
        .toThrow( TypeError );

      expect( () => new JSONTextWriter( { newline: 1 as unknown as "\n" } ) )
        .toThrow( TypeError );

      expect( () => new JSONTextWriter( { space: true as unknown as number } ) )
        .toThrow( TypeError );

      expect( () => new JSONTextWriter( { spaceAfterNameSeparator: 1 as unknown as boolean } ) )
        .toThrow( TypeError );

      expect( () => new JSONTextWriter( { spaceAfterValueSeparator: 1 as unknown as boolean } ) )
        .toThrow( TypeError );

      expect( () => new JSONTextWriter( { uniqueNames: 1 as unknown as boolean } ) )
        .toThrow( TypeError );
    });

    await test.step("[case] should throw RangeError or SyntaxError on invalid option values", () => {
      expect( () => new JSONTextWriter( { maxDepth: -1 } ) ).toThrow( RangeError );
      expect( () => new JSONTextWriter( { maxDepth: 1.5 } ) ).toThrow( RangeError );
      expect( () => new JSONTextWriter( { maxDepth: NaN } ) ).toThrow( RangeError );
      expect( () => new JSONTextWriter( { newline: "\r" as unknown as "\n" } ) )
        .toThrow( RangeError );
      expect( () => new JSONTextWriter( { space: -1 } ) ).toThrow( RangeError );
      expect( () => new JSONTextWriter( { space: 1.5 } ) ).toThrow( RangeError );
      expect( () => new JSONTextWriter( { space: 11 } ) ).toThrow( RangeError );
      expect( () => new JSONTextWriter( { space: " ".repeat( 11 ) } ) ).toThrow( RangeError );
      expect( () => new JSONTextWriter( { space: "  x" } ) ).toThrow( SyntaxError );
      expect( () => new JSONTextWriter( { space: "\n" } ) ).toThrow( SyntaxError );
    });

    await test.step("[case] should enforce uniqueNames option", () => {
      const strict = new JSONTextWriter();

      strict.writeToken( encoder.encode( "{" ) );
      strict.writeToken( encoder.encode( '"a"' ) );
      strict.writeToken( encoder.encode( ":" ) );
      strict.writeToken( encoder.encode( "1" ) );
      strict.writeToken( encoder.encode( "," ) );

      expect( () => strict.writeToken( encoder.encode( '"a"' ) ) )
        .toThrow( "Duplicate object name a" );

      const lax = new JSONTextWriter( { uniqueNames: false } );

      lax.writeValue( encoder.encode( '{"a":1,"a":2}' ) );

      expect( decoder.decode( lax.pull() ) ).toBe( '{"a":1,"a":2}' );
    });

    await test.step("[case] should strictly reject invalid UTF-8 in values and property names", () => {
      const invalidUTF8 = new Uint8Array( [ 0x22, 0xFF, 0x22 ] );
      const writer = new JSONTextWriter();

      expect( () => writer.writeToken( invalidUTF8 ) ).toThrow( TypeError );

      const laxNames = new JSONTextWriter( { uniqueNames: false } );

      laxNames.writeToken( encoder.encode( "{" ) );

      expect( () => laxNames.writeToken( invalidUTF8 ) ).toThrow( TypeError );
    });

    await test.step("[case] should enforce maxDepth atomically and prioritize syntax errors", () => {
      const syntaxFirst = new JSONTextWriter( { maxDepth: 1 } );

      syntaxFirst.writeToken( encoder.encode( "[" ) );
      syntaxFirst.writeToken( encoder.encode( "1" ) );

      expect( () => syntaxFirst.writeToken( encoder.encode( "[" ) ) )
        .toThrow( "Expected ',' or ']' after array element" );

      const arrayDepth = new JSONTextWriter( { maxDepth: 1 } );

      arrayDepth.writeToken( encoder.encode( "[" ) );

      expect( () => arrayDepth.writeToken( encoder.encode( "[" ) ) ).toThrow( RangeError );
      expect( arrayDepth.depth ).toBe( 1 );

      const objectDepth = new JSONTextWriter( { maxDepth: 1 } );

      objectDepth.writeToken( encoder.encode( "{" ) );
      objectDepth.writeToken( encoder.encode( '"a"' ) );
      objectDepth.writeToken( encoder.encode( ":" ) );

      expect( () => objectDepth.writeToken( encoder.encode( "{" ) ) ).toThrow( RangeError );
      expect( objectDepth.depth ).toBe( 1 );
    });
  });

  await test.step("[scenario] writeToken", async ( test ) => {
    await test.step("[case] should write primitive tokens and strip surrounding whitespace", () => {
      const wNull = new JSONTextWriter();

      wNull.writeToken( encoder.encode( "  null  " ) );
      expect( decoder.decode( wNull.pull() ) ).toBe( "null" );

      const wTrue = new JSONTextWriter();

      wTrue.writeToken( encoder.encode( "true" ) );
      expect( decoder.decode( wTrue.pull() ) ).toBe( "true" );

      const wFalse = new JSONTextWriter();

      wFalse.writeToken( encoder.encode( "false" ) );
      expect( decoder.decode( wFalse.pull() ) ).toBe( "false" );

      const wNum = new JSONTextWriter();

      wNum.writeToken( encoder.encode( " -42.5e2 " ) );
      expect( decoder.decode( wNum.pull() ) ).toBe( "-42.5e2" );

      const wStr = new JSONTextWriter();

      wStr.writeToken( encoder.encode( ' "hello" ' ) );
      expect( decoder.decode( wStr.pull() ) ).toBe( '"hello"' );
    });

    await test.step("[case] should write compact nested structures by default", () => {
      const writer = new JSONTextWriter();

      for ( const token of [ "{", '"a"', ":", "[", "1", ",", "true", "]", "}" ] ) {
        writer.writeToken( encoder.encode( token ) );
      }

      expect( writer.done ).toBe( true );
      expect( writer.depth ).toBe( 0 );
      expect( writer.offset ).toBe( 14 );
      expect( decoder.decode( writer.pull() ) ).toBe( '{"a":[1,true]}' );
      expect( writer.offset ).toBe( 14 );
    });

    await test.step("[case] should throw SyntaxError on empty, multi-token, trailing, or malformed inputs", () => {
      const writer = new JSONTextWriter();

      expect( () => writer.writeToken( encoder.encode( "   " ) ) )
        .toThrow( "Unexpected end of data" );

      expect( () => writer.writeToken( encoder.encode( "1 2" ) ) )
        .toThrow( "Unexpected non-whitespace character after JSON data" );

      expect( () => writer.writeToken( encoder.encode( '"unterminated' ) ) )
        .toThrow( "Unterminated string literal" );

      expect( () => writer.writeToken( encoder.encode( '"\n"' ) ) )
        .toThrow( "Bad character in string literal" );

      expect( () => writer.writeToken( encoder.encode( "1." ) ) )
        .toThrow( "Unexpected end of data" );

      expect( () => writer.writeToken( encoder.encode( "01" ) ) )
        .toThrow( "Unexpected non-digit" );

      expect( () => writer.writeToken( encoder.encode( "trux" ) ) )
        .toThrow( "Unexpected keyword" );

      expect( () => writer.writeToken( encoder.encode( "falx" ) ) )
        .toThrow( "Unexpected keyword" );

      expect( () => writer.writeToken( encoder.encode( "nulx" ) ) )
        .toThrow( "Unexpected keyword" );

      expect( () => writer.writeToken( encoder.encode( "@" ) ) )
        .toThrow( "Unexpected character" );

      writer.writeToken( encoder.encode( "true" ) );

      expect( () => writer.writeToken( encoder.encode( "false" ) ) )
        .toThrow( "Unexpected non-whitespace character after JSON data" );
    });

    await test.step("[case] should prioritize grammar errors over lexer and UTF-8 errors on primitives", () => {
      const invalidUTF8 = new Uint8Array( [ 0x22, 0xFF, 0x22 ] );
      const writer = new JSONTextWriter();

      writer.writeToken( encoder.encode( "[" ) );
      writer.writeToken( encoder.encode( "1" ) );

      expect( () => writer.writeToken( invalidUTF8 ) )
        .toThrow( "Expected ',' or ']' after array element" );

      expect( () => writer.writeToken( encoder.encode( '"\n"' ) ) )
        .toThrow( "Expected ',' or ']' after array element" );

      writer.reset();
      writer.writeToken( encoder.encode( "{" ) );

      expect( () => writer.writeToken( encoder.encode( "01" ) ) )
        .toThrow( "Expected property name or '}'" );

      expect( () => writer.writeToken( encoder.encode( "tru" ) ) )
        .toThrow( "Expected property name or '}'" );

      expect( () => writer.writeToken( encoder.encode( "fal" ) ) )
        .toThrow( "Expected property name or '}'" );

      expect( () => writer.writeToken( encoder.encode( "nul" ) ) )
        .toThrow( "Expected property name or '}'" );
    });
  });

  await test.step("[scenario] writeValue", async ( test ) => {
    await test.step("[case] should write and reformat complete scalar and composite values", () => {
      const writer = new JSONTextWriter( { space: 2 } );

      writer.writeToken( encoder.encode( "{" ) );
      writer.writeToken( encoder.encode( '"data"' ) );
      writer.writeToken( encoder.encode( ":" ) );
      writer.writeValue( encoder.encode( "[ 1 , 2 ]" ) );
      writer.writeToken( encoder.encode( "}" ) );

      expect( decoder.decode( writer.pull() ) ).toBe( '{\n  "data": [\n    1,\n    2\n  ]\n}' );
      expect( writer.done ).toBe( true );
    });

    await test.step("[case] should preserve writer state atomically when writeValue fails", () => {
      const writer = new JSONTextWriter( { maxDepth: 2 } );

      writer.writeToken( encoder.encode( "[" ) );
      writer.writeToken( encoder.encode( "1" ) );

      expect( () => writer.writeValue( encoder.encode( "2" ) ) )
        .toThrow( "Expected ',' or ']' after array element" );

      writer.writeToken( encoder.encode( "," ) );

      expect( () => writer.writeValue( encoder.encode( "[1, ]" ) ) )
        .toThrow( SyntaxError );

      expect( () => writer.writeValue( encoder.encode( "[[3]]" ) ) )
        .toThrow( RangeError );

      expect( () => writer.writeValue( encoder.encode( "1 2" ) ) )
        .toThrow( "Unexpected non-whitespace character after JSON data" );

      expect( () => writer.writeValue( encoder.encode( "   " ) ) )
        .toThrow( "Unexpected end of data" );

      writer.writeValue( encoder.encode( "[2]" ) );
      writer.writeToken( encoder.encode( "]" ) );

      expect( decoder.decode( writer.pull() ) ).toBe( "[1,[2]]" );
    });
  });

  await test.step("[scenario] formatting", async ( test ) => {
    await test.step("[case] should match JSON.stringify indentation and keep empty containers compact", () => {
      const sample = { a: [], b: {}, c: [ 1, { d: true } ] };
      const writer = new JSONTextWriter( { space: 2 } );

      writer.writeValue( encoder.encode( JSON.stringify( sample ) ) );

      expect( decoder.decode( writer.pull() ) ).toBe( JSON.stringify( sample, null, 2 ) );
    });

    await test.step("[case] should support tab space, CRLF newline, and separator spacing options", () => {
      const tabWriter = new JSONTextWriter( {
        newline: "\r\n",
        space: "\t",
        spaceAfterNameSeparator: false,
      } );

      tabWriter.writeValue( encoder.encode( '{"a":1}' ) );

      expect( decoder.decode( tabWriter.pull() ) ).toBe( '{\r\n\t"a":1\r\n}' );

      const singleLineSpaced = new JSONTextWriter( {
        spaceAfterNameSeparator: true,
        spaceAfterValueSeparator: true,
      } );

      singleLineSpaced.writeValue( encoder.encode( '{"a":[1,2],"b":3}' ) );

      expect( decoder.decode( singleLineSpaced.pull() ) ).toBe( '{"a": [1, 2], "b": 3}' );
    });
  });

  await test.step("[scenario] lifecycle (pull, close, reset)", async ( test ) => {
    await test.step("[case] should throw SyntaxError when closing an incomplete document", () => {
      const writer = new JSONTextWriter();

      writer.writeToken( encoder.encode( "[" ) );

      expect( () => writer.close() ).toThrow( "Unexpected end of data" );
    });

    await test.step("[case] should throw Error when writing after close", () => {
      const writer = new JSONTextWriter();

      writer.writeToken( encoder.encode( "true" ) );
      writer.close();

      expect( () => writer.writeToken( encoder.encode( "1" ) ) )
        .toThrow( "Cannot write to a closed writer" );

      expect( () => writer.writeValue( encoder.encode( "1" ) ) )
        .toThrow( "Cannot write to a closed writer" );
    });

    await test.step("[case] should reset writer state and buffered output for reuse", () => {
      const writer = new JSONTextWriter();

      writer.writeToken( encoder.encode( "[" ) );
      writer.writeToken( encoder.encode( "1" ) );

      writer.reset();

      expect( writer.depth ).toBe( 0 );
      expect( writer.done ).toBe( false );
      expect( writer.offset ).toBe( 0 );

      writer.writeToken( encoder.encode( "false" ) );
      writer.close();

      expect( decoder.decode( writer.pull() ) ).toBe( "false" );
      expect( writer.done ).toBe( true );
    });
  });

  await test.step("[scenario] path tracking", async ( test ) => {
    await test.step("[case] should track structural path symmetrically across writeToken, writeValue, and reset", () => {
      const writer = new JSONTextWriter( { uniqueNames: false } );

      expect( writer.path ).toEqual( [] );

      writer.writeToken( encoder.encode( "{" ) );
      expect( writer.path ).toEqual( [] );

      writer.writeToken( encoder.encode( '"a/b"' ) );
      expect( writer.path ).toEqual( [ "a/b" ] );

      writer.writeToken( encoder.encode( ":" ) );
      expect( writer.path ).toEqual( [ "a/b" ] );

      writer.writeToken( encoder.encode( "[" ) );
      expect( writer.path ).toEqual( [ "a/b" ] );

      writer.writeValue( encoder.encode( '{"~c":1}' ) );
      expect( writer.path ).toEqual( [ "a/b", 0 ] );

      writer.writeToken( encoder.encode( "," ) );
      writer.writeToken( encoder.encode( "true" ) );
      expect( writer.path ).toEqual( [ "a/b", 1 ] );
      expect( JSONPointer.from( writer.path ).toString() ).toBe( "/a~1b/1" );

      writer.writeToken( encoder.encode( "]" ) );
      expect( writer.path ).toEqual( [ "a/b" ] );

      writer.writeToken( encoder.encode( "}" ) );
      expect( writer.path ).toEqual( [] );

      writer.reset();
      expect( writer.path ).toEqual( [] );
    });
  });
});
