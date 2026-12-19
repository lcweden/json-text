import { JSONTextReader, JSONTextWriter } from "@src/index.ts";
import { expect } from "@std/expect";

Deno.test("[integration] json-text", async ( test ) => {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  await test.step("[scenario] streaming round-trip", async ( test ) => {
    await test.step("[case] should round-trip complex JSON fed 1 byte at a time across UTF-8, escapes, and numbers", () => {
      const sample = {
        emptyArray: [],
        emptyObject: {},
        escapes: 'quote " slash \\ newline \n tab \t unicode \u0000',
        flags: [ true, false, null ],
        nested: { deep: [ { id: 1, label: "你好 😊" }, { id: -2.5e10, label: "world" } ] },
        numbers: [ 0, -0, 42, -3.14159, 1e+5, 6.022e-23 ],
      };
      const input = encoder.encode( JSON.stringify( sample ) );
      const reader = new JSONTextReader();
      const writer = new JSONTextWriter();

      for ( let index = 0; index < input.length; index++ ) {
        reader.push( input.subarray( index, index + 1 ) );

        for ( const token of reader ) {
          writer.writeToken( token );
        }
      }

      reader.close();

      for ( const token of reader ) {
        writer.writeToken( token );
      }

      writer.close();

      const output = decoder.decode( writer.pull() );

      expect( reader.done ).toBe( true );
      expect( writer.done ).toBe( true );
      expect( reader.offset ).toBe( input.length );
      expect( writer.offset ).toBe( input.length );
      expect( JSON.parse( output ) ).toEqual( sample );
    });

    await test.step("[case] should round-trip arbitrary chunk sizes with incremental writer pull", () => {
      const raw = '{\n  "escaped": "\\u0041\\uD83D\\uDE00",\n  "list": [10, 20, 30]\n}';
      const input = encoder.encode( raw );
      const reader = new JSONTextReader();
      const writer = new JSONTextWriter();
      const chunks: Uint8Array[] = [];

      for ( let offset = 0; offset < input.length; offset += 5 ) {
        reader.push( input.subarray( offset, Math.min( offset + 5, input.length ) ) );

        for ( const token of reader ) {
          writer.writeToken( token );
        }

        const out = writer.pull();

        if ( out.length > 0 ) {
          chunks.push( out );
        }
      }

      reader.close();

      for ( const token of reader ) {
        writer.writeToken( token );
      }

      writer.close();

      const tail = writer.pull();

      if ( tail.length > 0 ) {
        chunks.push( tail );
      }

      const combined = chunks.map( ( chunk ) => decoder.decode( chunk ) ).join( "" );

      expect( combined ).toBe( '{"escaped":"\\u0041\\uD83D\\uDE00","list":[10,20,30]}' );
      expect( JSON.parse( combined ) ).toEqual( JSON.parse( raw ) );
    });
  });

  await test.step("[scenario] format and minify", async ( test ) => {
    await test.step("[case] should format compact JSON to match JSON.stringify and minify back", () => {
      const sample = {
        a: [],
        b: {},
        c: [ 1, "two", { d: true, e: null, f: [ false, 3.5 ] } ],
      };
      const compact = JSON.stringify( sample );
      const expectedPretty = JSON.stringify( sample, null, 2 );

      const formatReader = new JSONTextReader();
      const formatWriter = new JSONTextWriter( { space: 2 } );

      formatReader.push( encoder.encode( compact ) );
      formatReader.close();

      for ( const token of formatReader ) {
        formatWriter.writeToken( token );
      }

      formatWriter.close();

      const prettyBytes = formatWriter.pull();

      expect( decoder.decode( prettyBytes ) ).toBe( expectedPretty );

      const minifyReader = new JSONTextReader();
      const minifyWriter = new JSONTextWriter();

      minifyReader.push( prettyBytes );
      minifyReader.close();

      for ( const token of minifyReader ) {
        minifyWriter.writeToken( token );
      }

      minifyWriter.close();

      expect( decoder.decode( minifyWriter.pull() ) ).toBe( compact );
    });

    await test.step("[case] should format with tab indentation and CRLF line endings", () => {
      const reader = new JSONTextReader();
      const writer = new JSONTextWriter( { newline: "\r\n", space: "\t" } );

      reader.push( encoder.encode( '{"k":[1,2]}' ) );
      reader.close();

      for ( const token of reader ) {
        writer.writeToken( token );
      }

      writer.close();

      expect( decoder.decode( writer.pull() ) ).toBe(
        '{\r\n\t"k": [\r\n\t\t1,\r\n\t\t2\r\n\t]\r\n}',
      );
    });
  });

  await test.step("[scenario] selective value extraction and rewriting", async ( test ) => {
    await test.step("[case] should skip unwanted fields and rewrite extracted values into a new document", () => {
      const source = '{"meta":{"version":1,"tags":["a","b"]},"keep":[10,{"x":true}],"drop":999}';
      const reader = new JSONTextReader();
      const writer = new JSONTextWriter( { space: 2 } );

      reader.push( encoder.encode( source ) );
      reader.close();

      expect( reader.peekKind() ).toBe( "begin-object" );
      writer.writeToken( reader.readToken()! );

      let wroteFirst = false;

      while ( reader.peekKind() !== "end-object" ) {
        const nameToken = reader.readToken()!;
        const name = JSON.parse( decoder.decode( nameToken ) );
        const colon = reader.readToken()!;

        if ( name === "keep" ) {
          if ( wroteFirst ) {
            writer.writeToken( encoder.encode( "," ) );
          }

          writer.writeToken( nameToken );
          writer.writeToken( colon );
          writer.writeValue( reader.readValue()! );
          wroteFirst = true;
        } else {
          expect( reader.skipValue() ).toBe( true );
        }

        if ( reader.peekKind() === "value-separator" ) {
          reader.readToken();
        }
      }

      writer.writeToken( reader.readToken()! );
      writer.close();

      expect( reader.done ).toBe( true );
      expect( writer.done ).toBe( true );
      expect( decoder.decode( writer.pull() ) ).toBe(
        JSON.stringify( { keep: [ 10, { x: true } ] }, null, 2 ),
      );
    });

    await test.step("[case] should stream skipValue and interleaved readValue/skipValue/readToken across chunks", () => {
      const reader = new JSONTextReader();
      const writer = new JSONTextWriter();
      const chunks = [
        encoder.encode( '{"skip":[1,' ),
        encoder.encode( '2,{"nested":true}],"keep":[10,' ),
        encoder.encode( '20],"drop":[30,' ),
        encoder.encode( "40]}" ),
      ];

      let chunkIndex = 0;

      const pump = (): void => {
        if ( chunkIndex < chunks.length ) {
          reader.push( chunks[chunkIndex++] );
        } else {
          reader.close();
        }
      };

      pump();
      writer.writeToken( reader.readToken()! ); // {

      // Skip "skip" value across chunks
      reader.readToken(); // "skip"
      reader.readToken(); // :

      while ( !reader.skipValue() ) {
        pump();
      }

      reader.readToken(); // ,

      // Extract "keep" value across chunks using readValue()
      writer.writeToken( reader.readToken()! ); // "keep"
      writer.writeToken( reader.readToken()! ); // :

      let keepValue: Uint8Array | undefined;

      while ( ( keepValue = reader.readValue() ) === undefined ) {
        pump();
      }

      writer.writeValue( keepValue );

      reader.readToken(); // ,

      // Start readValue() on "drop", suspend mid-chunk, then finish via skipValue()
      reader.readToken(); // "drop"
      reader.readToken(); // :
      expect( reader.readValue() ).toBeUndefined();

      pump();
      reader.close();

      expect( reader.skipValue() ).toBe( true );
      writer.writeToken( reader.readToken()! ); // }
      writer.close();

      expect( reader.done ).toBe( true );
      expect( writer.done ).toBe( true );
      expect( decoder.decode( writer.pull() ) ).toBe( '{"keep":[10,20]}' );
    });
  });

  await test.step("[scenario] cross-component validation consistency", async ( test ) => {
    await test.step("[case] should detect escaped duplicate property names consistently in reader and writer", () => {
      const duplicateEscaped = encoder.encode( '{"a":1,"\\u0061":2}' );

      const reader = new JSONTextReader();

      reader.push( duplicateEscaped );
      reader.close();

      expect( () => Array.from( reader ) ).toThrow( "Duplicate object name a" );

      const writer = new JSONTextWriter();

      expect( () => writer.writeValue( duplicateEscaped ) ).toThrow( "Duplicate object name a" );

      const laxReader = new JSONTextReader( { uniqueNames: false } );
      const laxWriter = new JSONTextWriter( { uniqueNames: false } );

      laxReader.push( duplicateEscaped );
      laxReader.close();

      for ( const token of laxReader ) {
        laxWriter.writeToken( token );
      }

      laxWriter.close();

      expect( decoder.decode( laxWriter.pull() ) ).toBe( '{"a":1,"\\u0061":2}' );
    });

    await test.step("[case] should enforce maxDepth and strict UTF-8 consistently across reader and writer", () => {
      const invalidUTF8 = new Uint8Array( [ 0x5B, 0x22, 0xFF, 0x22, 0x5D ] );

      const reader = new JSONTextReader();

      reader.push( invalidUTF8 );
      reader.close();

      expect( () => Array.from( reader ) ).toThrow( TypeError );

      const writer = new JSONTextWriter();

      expect( () => writer.writeValue( invalidUTF8 ) ).toThrow( TypeError );

      const deepInput = encoder.encode( "[[1]]" );
      const shallowReader = new JSONTextReader( { maxDepth: 1 } );

      shallowReader.push( deepInput );
      shallowReader.close();

      expect( () => Array.from( shallowReader ) ).toThrow( RangeError );

      const shallowWriter = new JSONTextWriter( { maxDepth: 1 } );

      expect( () => shallowWriter.writeValue( deepInput ) ).toThrow( RangeError );
    });
  });

  await test.step("[scenario] instance reuse across documents", async ( test ) => {
    await test.step("[case] should process multiple unrelated documents cleanly after reset", () => {
      const reader = new JSONTextReader();
      const writer = new JSONTextWriter( { space: 2 } );
      const documents = [
        "null",
        '"hello"',
        "[1,2,3]",
        '{"a":{"b":true}}',
      ];

      for ( const doc of documents ) {
        reader.reset();
        writer.reset();

        reader.push( encoder.encode( doc ) );
        reader.close();

        for ( const token of reader ) {
          writer.writeToken( token );
        }

        writer.close();

        expect( reader.done ).toBe( true );
        expect( writer.done ).toBe( true );
        expect( decoder.decode( writer.pull() ) ).toBe(
          JSON.stringify( JSON.parse( doc ), null, 2 ),
        );
      }
    });
  });
});
