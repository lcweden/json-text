import { JSONTextReader, JSONTextWriter } from "@src/index.ts";
import { assertEquals, assertThrows, fail } from "@std/assert";
import { parse } from "@std/path/posix";
import { UntarStream } from "@std/tar/untar-stream";

const GITHUB_TOKEN = Deno.env.get( "GITHUB_TOKEN" );
const PARSING_FIXTURES = "/lcweden/json-text/releases/download/fixtures/test_parsing.tar.gz";

Deno.test("[spec] json-test-suite", async ( test ) => {
  const headers = new Headers( { "Accept": "application/octet-stream" } );

  if ( GITHUB_TOKEN !== undefined ) {
    headers.set( "Authorization", `Bearer ${GITHUB_TOKEN}` );
  }

  await test.step("[scenario] parsing", async ( test ) => {
    const url = new URL( PARSING_FIXTURES, "https://github.com" );
    const response = await fetch( url, { headers } );

    if ( !response.ok || response.body === null ) {
      throw new Error();
    }

    const decompresser = new DecompressionStream( "gzip" );
    const untar = new UntarStream();
    const entries = response.body.pipeThrough( decompresser ).pipeThrough( untar );

    for await ( const entry of entries ) {
      if ( !entry.readable ) {
        continue;
      }

      const { name, ext } = parse( entry.path );

      if ( ext !== ".json" || name.startsWith( "._" ) ) {
        await entry.readable.cancel();

        continue;
      }

      const bytes = await new Response( entry.readable ).bytes();
      const [ prefix, ...rest ] = name.split( "_" );
      const casename = `[case] ${rest.join( " " )}`;

      await test.step( casename, () => {
        switch ( prefix ) {
          case "y": {
            const reader = new JSONTextReader( { uniqueNames: false } );

            reader.push( bytes );
            reader.close();

            const tokens = Array.from( reader, ( token ) => token.slice() );

            assertEquals( reader.done, true );
            assertEquals( reader.depth, 0 );

            const writer = new JSONTextWriter( { uniqueNames: false } );

            for ( const token of tokens ) {
              writer.writeToken( token );
            }

            writer.close();

            assertEquals( writer.done, true );
            assertEquals( writer.depth, 0 );

            reader.reset();
            reader.push( writer.pull() );
            reader.close();

            assertEquals( Array.from( reader, ( token ) => token.slice() ), tokens );
            assertEquals( reader.done, true );

            break;
          }
          case "n": {
            assertThrows( () => {
              const reader = new JSONTextReader();

              reader.push( bytes );
              reader.close();
              Array.from( reader );
            } );

            break;
          }
          case "i": {
            let tokens: Uint8Array[] | undefined;

            try {
              const reader = new JSONTextReader();

              reader.push( bytes );
              reader.close();

              tokens = Array.from( reader, ( token ) => token.slice() );

              assertEquals( reader.done, true );
              assertEquals( reader.depth, 0 );
            } catch ( error ) {
              assertEquals( error instanceof Error, true );

              break;
            }

            const writer = new JSONTextWriter();

            for ( const token of tokens ) {
              writer.writeToken( token );
            }

            writer.close();

            assertEquals( writer.done, true );
            assertEquals( writer.depth, 0 );

            break;
          }
          default:
            fail( `Unexpected fixture ${name}` );
        }
      } );
    }
  });
});
