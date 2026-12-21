import JSONPointer from "@src/extensions/json-pointer.ts";
import { expect } from "@std/expect";

Deno.test("[unit] json-pointer", async ( test ) => {
  await test.step("[scenario] constructor", async ( test ) => {
    await test.step("[case] should parse root pointer and empty reference tokens", () => {
      expect( new JSONPointer( "" ).tokens ).toEqual( [] );
      expect( new JSONPointer( "/" ).tokens ).toEqual( [ "" ] );
      expect( new JSONPointer( "//" ).tokens ).toEqual( [ "", "" ] );
      expect( new JSONPointer( "/a/" ).tokens ).toEqual( [ "a", "" ] );
    });

    await test.step("[case] should parse all RFC 6901 Section 5 example pointers", () => {
      expect( new JSONPointer( "" ).tokens ).toEqual( [] );
      expect( new JSONPointer( "/foo" ).tokens ).toEqual( [ "foo" ] );
      expect( new JSONPointer( "/foo/0" ).tokens ).toEqual( [ "foo", "0" ] );
      expect( new JSONPointer( "/" ).tokens ).toEqual( [ "" ] );
      expect( new JSONPointer( "/a~1b" ).tokens ).toEqual( [ "a/b" ] );
      expect( new JSONPointer( "/c%d" ).tokens ).toEqual( [ "c%d" ] );
      expect( new JSONPointer( "/e^f" ).tokens ).toEqual( [ "e^f" ] );
      expect( new JSONPointer( "/g|h" ).tokens ).toEqual( [ "g|h" ] );
      expect( new JSONPointer( "/i\\j" ).tokens ).toEqual( [ "i\\j" ] );
      expect( new JSONPointer( '/k"l' ).tokens ).toEqual( [ 'k"l' ] );
      expect( new JSONPointer( "/ " ).tokens ).toEqual( [ " " ] );
      expect( new JSONPointer( "/m~0n" ).tokens ).toEqual( [ "m~n" ] );
    });

    await test.step("[case] should decode ~0 and ~1 in a single pass without double-unescaping", () => {
      expect( new JSONPointer( "/~01" ).tokens ).toEqual( [ "~1" ] );
      expect( new JSONPointer( "/~10" ).tokens ).toEqual( [ "/0" ] );
      expect( new JSONPointer( "/~0~1" ).tokens ).toEqual( [ "~/" ] );
      expect( new JSONPointer( "/~1~0" ).tokens ).toEqual( [ "/~" ] );
      expect( new JSONPointer( "/a~0b~1c/d~1e~0f" ).tokens ).toEqual( [ "a~b/c", "d/e~f" ] );
    });

    await test.step("[case] should return a frozen immutable tokens array", () => {
      const pointer = new JSONPointer( "/foo/bar" );

      expect( Object.isFrozen( pointer.tokens ) ).toBe( true );
      expect( pointer.tokens ).toBe( pointer.tokens );
    });

    await test.step("[case] should throw TypeError when pointer is not a string", () => {
      expect( () => new JSONPointer( undefined as unknown as string ) ).toThrow( TypeError );
      expect( () => new JSONPointer( null as unknown as string ) ).toThrow( TypeError );
      expect( () => new JSONPointer( 123 as unknown as string ) ).toThrow( TypeError );
      expect( () => new JSONPointer( [] as unknown as string ) ).toThrow( TypeError );
    });

    await test.step("[case] should throw SyntaxError when non-empty pointer does not start with '/'", () => {
      expect( () => new JSONPointer( "foo" ) ).toThrow( SyntaxError );
      expect( () => new JSONPointer( "foo/bar" ) ).toThrow( SyntaxError );
      expect( () => new JSONPointer( "#/foo" ) ).toThrow( SyntaxError );
      expect( () => new JSONPointer( " /foo" ) ).toThrow( SyntaxError );
    });

    await test.step("[case] should throw SyntaxError on invalid '~' escape sequences", () => {
      expect( () => new JSONPointer( "/~" ) ).toThrow( SyntaxError );
      expect( () => new JSONPointer( "/a~" ) ).toThrow( SyntaxError );
      expect( () => new JSONPointer( "/~2" ) ).toThrow( SyntaxError );
      expect( () => new JSONPointer( "/~a" ) ).toThrow( SyntaxError );
      expect( () => new JSONPointer( "/~~0" ) ).toThrow( SyntaxError );
      expect( () => new JSONPointer( "/~/" ) ).toThrow( SyntaxError );
    });
  });

  await test.step("[scenario] serialization", async ( test ) => {
    await test.step("[case] should return canonical string from toString and toJSON", () => {
      const root = new JSONPointer( "" );
      const pointer = new JSONPointer( '/a~1b/k"l/m~0n' );

      expect( root.toString() ).toBe( "" );
      expect( root.toJSON() ).toBe( "" );
      expect( pointer.toString() ).toBe( '/a~1b/k"l/m~0n' );
      expect( pointer.toJSON() ).toBe( '/a~1b/k"l/m~0n' );
      expect( JSON.stringify( { op: "replace", path: pointer } ) ).toBe(
        '{"op":"replace","path":"/a~1b/k\\"l/m~0n"}',
      );
    });
  });

  await test.step("[scenario] URI fragment representation", async ( test ) => {
    await test.step("[case] should roundtrip all RFC 6901 Section 6 examples", () => {
      const cases: readonly [ string, string, readonly string[] ][] = [
        [ "", "#", [] ],
        [ "/foo", "#/foo", [ "foo" ] ],
        [ "/foo/0", "#/foo/0", [ "foo", "0" ] ],
        [ "/", "#/", [ "" ] ],
        [ "/a~1b", "#/a~1b", [ "a/b" ] ],
        [ "/c%d", "#/c%25d", [ "c%d" ] ],
        [ "/e^f", "#/e%5Ef", [ "e^f" ] ],
        [ "/g|h", "#/g%7Ch", [ "g|h" ] ],
        [ "/i\\j", "#/i%5Cj", [ "i\\j" ] ],
        [ '/k"l', "#/k%22l", [ 'k"l' ] ],
        [ "/ ", "#/%20", [ " " ] ],
        [ "/m~0n", "#/m~0n", [ "m~n" ] ],
        [ "/a#b", "#/a%23b", [ "a#b" ] ],
      ];

      for ( const [ pointer, fragment, tokens ] of cases ) {
        const fromPointer = new JSONPointer( pointer );
        const fromFragment = JSONPointer.fromURIFragment( fragment );

        expect( fromPointer.toURIFragment() ).toBe( fragment );
        expect( fromFragment.toString() ).toBe( pointer );
        expect( fromFragment.tokens ).toEqual( tokens );
      }
    });

    await test.step("[case] should throw TypeError when fragment is not a string", () => {
      expect( () => JSONPointer.fromURIFragment( undefined as unknown as string ) )
        .toThrow( TypeError );
      expect( () => JSONPointer.fromURIFragment( null as unknown as string ) )
        .toThrow( TypeError );
      expect( () => JSONPointer.fromURIFragment( 123 as unknown as string ) )
        .toThrow( TypeError );
    });

    await test.step("[case] should throw SyntaxError when fragment does not start with '#' or decodes to invalid pointer", () => {
      expect( () => JSONPointer.fromURIFragment( "" ) ).toThrow( SyntaxError );
      expect( () => JSONPointer.fromURIFragment( "/foo" ) ).toThrow( SyntaxError );
      expect( () => JSONPointer.fromURIFragment( "#foo" ) ).toThrow( SyntaxError );
      expect( () => JSONPointer.fromURIFragment( "#/~2" ) ).toThrow( SyntaxError );
    });

    await test.step("[case] should throw URIError on malformed percent-encoding", () => {
      expect( () => JSONPointer.fromURIFragment( "#/%ZZ" ) ).toThrow( URIError );
      expect( () => JSONPointer.fromURIFragment( "#/%E0%A4%A" ) ).toThrow( URIError );
    });
  });

  await test.step("[scenario] static from()", async ( test ) => {
    await test.step("[case] should build pointers from string and non-negative integer iterables", () => {
      expect( JSONPointer.from( [] ).toString() ).toBe( "" );
      expect( JSONPointer.from( [ "" ] ).toString() ).toBe( "/" );
      expect( JSONPointer.from( [ "a/b", 0, "~c", "~1" ] ).toString() ).toBe( "/a~1b/0/~0c/~01" );
      expect( JSONPointer.from( [ "a/b", 0, "~c", "~1" ] ).tokens ).toEqual( [
        "a/b",
        "0",
        "~c",
        "~1",
      ] );

      function* gen(): IterableIterator<string | number> {
        yield "entries";
        yield 42;
      }

      expect( JSONPointer.from( gen() ).toString() ).toBe( "/entries/42" );
    });

    await test.step("[case] should throw TypeError when tokens is not iterable or contains invalid token types", () => {
      expect( () => JSONPointer.from( null as unknown as string[] ) ).toThrow( TypeError );
      expect( () => JSONPointer.from( undefined as unknown as string[] ) ).toThrow( TypeError );
      expect( () => JSONPointer.from( 123 as unknown as string[] ) ).toThrow( TypeError );
      expect( () => JSONPointer.from( [ true as unknown as string ] ) ).toThrow( TypeError );
    });

    await test.step("[case] should throw RangeError when numeric token is not a non-negative safe integer", () => {
      expect( () => JSONPointer.from( [ -1 ] ) ).toThrow( RangeError );
      expect( () => JSONPointer.from( [ 1.5 ] ) ).toThrow( RangeError );
      expect( () => JSONPointer.from( [ Number.NaN ] ) ).toThrow( RangeError );
      expect( () => JSONPointer.from( [ Number.POSITIVE_INFINITY ] ) ).toThrow( RangeError );
    });
  });
});
