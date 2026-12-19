import JSONFormatter from "@src/modules/json-formatter.ts";
import { expect } from "@std/expect";

Deno.test("[unit] json-formatter", async ( test ) => {
  const decoder = new TextDecoder();

  await test.step("[scenario] constructor and options validation", async ( test ) => {
    await test.step("[case] should throw TypeError when options or fields have invalid types", () => {
      expect( () => new JSONFormatter( null as unknown as Record<string, never> ) )
        .toThrow( TypeError );

      expect( () => new JSONFormatter( 1 as unknown as Record<string, never> ) )
        .toThrow( TypeError );

      expect( () => new JSONFormatter( { newline: 1 as unknown as "\n" } ) )
        .toThrow( TypeError );

      expect( () => new JSONFormatter( { space: true as unknown as number } ) )
        .toThrow( TypeError );

      expect( () => new JSONFormatter( { spaceAfterNameSeparator: 1 as unknown as boolean } ) )
        .toThrow( TypeError );

      expect( () => new JSONFormatter( { spaceAfterValueSeparator: 1 as unknown as boolean } ) )
        .toThrow( TypeError );
    });

    await test.step("[case] should throw RangeError or SyntaxError on invalid option values", () => {
      expect( () => new JSONFormatter( { newline: "\r" as unknown as "\n" } ) )
        .toThrow( RangeError );

      expect( () => new JSONFormatter( { space: -1 } ) ).toThrow( RangeError );
      expect( () => new JSONFormatter( { space: 1.5 } ) ).toThrow( RangeError );
      expect( () => new JSONFormatter( { space: NaN } ) ).toThrow( RangeError );
      expect( () => new JSONFormatter( { space: Infinity } ) ).toThrow( RangeError );
      expect( () => new JSONFormatter( { space: 11 } ) )
        .toThrow( "Invalid space: must be an integer between 0 and 10" );

      expect( () => new JSONFormatter( { space: " ".repeat( 11 ) } ) )
        .toThrow( "Invalid space: length must not exceed 10" );
      expect( () => new JSONFormatter( { space: "\t".repeat( 11 ) } ) )
        .toThrow( "Invalid space: length must not exceed 10" );

      expect( () => new JSONFormatter( { space: "  x" } ) ).toThrow( SyntaxError );
      expect( () => new JSONFormatter( { space: "\n" } ) ).toThrow( SyntaxError );
    });

    await test.step("[case] should accept boundary space values of 10 and 10-character strings", () => {
      const numeric = new JSONFormatter( { space: 10 } );
      const textual = new JSONFormatter( { space: " \t".repeat( 5 ) } );

      numeric.beforeBegin( 0 );
      textual.beforeBegin( 0 );

      expect( decoder.decode( numeric.beforeValue( 1 ) ) ).toBe( "\n" + " ".repeat( 10 ) );
      expect( decoder.decode( textual.beforeValue( 1 ) ) ).toBe( "\n" + " \t".repeat( 5 ) );
    });
  });

  await test.step("[scenario] single-line mode", async ( test ) => {
    await test.step("[case] should return empty bytes by default and when space is 0 or empty string", () => {
      const formatters = [
        new JSONFormatter(),
        new JSONFormatter( { space: 0 } ),
        new JSONFormatter( { space: "" } ),
      ];

      for ( const formatter of formatters ) {
        expect( formatter.beforeBegin( 0 ) ).toEqual( new Uint8Array( 0 ) );
        expect( formatter.beforeValue( 1 ) ).toEqual( new Uint8Array( 0 ) );
        expect( formatter.afterNameSeparator() ).toEqual( new Uint8Array( 0 ) );
        expect( formatter.beforeValue( 1 ) ).toEqual( new Uint8Array( 0 ) );

        formatter.afterValueSeparator();

        expect( formatter.beforeValue( 1 ) ).toEqual( new Uint8Array( 0 ) );
        expect( formatter.beforeEnd( 0 ) ).toEqual( new Uint8Array( 0 ) );
      }
    });

    await test.step("[case] should emit space after name and value separators independently", () => {
      const formatter = new JSONFormatter( {
        spaceAfterNameSeparator: true,
        spaceAfterValueSeparator: true,
      } );

      expect( decoder.decode( formatter.afterNameSeparator() ) ).toBe( " " );

      formatter.afterValueSeparator();

      expect( decoder.decode( formatter.beforeValue( 1 ) ) ).toBe( " " );

      formatter.afterValueSeparator();

      expect( decoder.decode( formatter.beforeBegin( 1 ) ) ).toBe( " " );
      expect( formatter.beforeEnd( 1 ) ).toEqual( new Uint8Array( 0 ) );
    });
  });

  await test.step("[scenario] multiline mode", async ( test ) => {
    await test.step("[case] should indent nested items, default spaceAfterNameSeparator to true, and keep empty containers compact", () => {
      const formatter = new JSONFormatter( { space: 2 } );

      expect( decoder.decode( formatter.afterNameSeparator() ) ).toBe( " " );
      expect( formatter.beforeBegin( 0 ) ).toEqual( new Uint8Array( 0 ) );

      // Empty inner container at depth 1
      expect( decoder.decode( formatter.beforeBegin( 1 ) ) ).toBe( "\n  " );
      expect( formatter.beforeEnd( 1 ) ).toEqual( new Uint8Array( 0 ) );

      formatter.afterValueSeparator();

      expect( decoder.decode( formatter.beforeValue( 1 ) ) ).toBe( "\n  " );

      // Grow cache for deeper level (depth 3) via beforeEnd
      expect( decoder.decode( formatter.beforeEnd( 3 ) ) ).toBe( "\n      " );
      expect( decoder.decode( formatter.beforeEnd( 0 ) ) ).toBe( "\n" );
    });

    await test.step("[case] should support tab space, CRLF newline, and explicit spaceAfterNameSeparator: false", () => {
      const formatter = new JSONFormatter( {
        newline: "\r\n",
        space: "\t",
        spaceAfterNameSeparator: false,
      } );

      expect( formatter.afterNameSeparator() ).toEqual( new Uint8Array( 0 ) );
      expect( formatter.beforeBegin( 0 ) ).toEqual( new Uint8Array( 0 ) );
      expect( decoder.decode( formatter.beforeValue( 1 ) ) ).toBe( "\r\n\t" );
      expect( decoder.decode( formatter.beforeEnd( 0 ) ) ).toBe( "\r\n" );
    });

    await test.step("[case] should grow cache exponentially and remain aligned across deep nesting", () => {
      const formatter = new JSONFormatter( { space: 2 } );

      formatter.beforeBegin( 0 );
      expect( decoder.decode( formatter.beforeValue( 1 ) ) ).toBe( "\n  " );

      formatter.afterValueSeparator();
      const depth2 = formatter.beforeValue( 2 );

      formatter.afterValueSeparator();
      const depth3 = formatter.beforeValue( 3 );

      expect( decoder.decode( depth2 ) ).toBe( "\n    " );
      expect( decoder.decode( depth3 ) ).toBe( "\n      " );
      expect( depth3.buffer ).toBe( depth2.buffer );

      const crlf = new JSONFormatter( { newline: "\r\n", space: " \t " } );

      for ( let depth = 1; depth <= 32; depth++ ) {
        crlf.afterValueSeparator();

        expect( decoder.decode( crlf.beforeValue( depth ) ) )
          .toBe( "\r\n" + " \t ".repeat( depth ) );
      }

      expect( decoder.decode( crlf.beforeEnd( 40 ) ) )
        .toBe( "\r\n" + " \t ".repeat( 40 ) );
      expect( decoder.decode( crlf.beforeEnd( 0 ) ) ).toBe( "\r\n" );
    });

    await test.step("[case] should reset pending state", () => {
      const formatter = new JSONFormatter( {
        space: 2,
        spaceAfterValueSeparator: true,
      } );

      formatter.afterValueSeparator();
      formatter.reset();

      expect( formatter.beforeValue( 1 ) ).toEqual( new Uint8Array( 0 ) );
    });
  });
});
