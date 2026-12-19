import { JSONTextReader, JSONTextWriter } from "@src/index.ts";

const CHUNK_SIZE = 65536;
const GITHUB_TOKEN = Deno.env.get( "GITHUB_TOKEN" );
const MB50_FIXTURE = "/lcweden/json-text/releases/download/fixtures/50_mb.har.gz";

const headers = new Headers( { "Accept": "application/octet-stream" } );

if ( GITHUB_TOKEN !== undefined ) {
  headers.set( "Authorization", `Bearer ${GITHUB_TOKEN}` );
}

const url = new URL( MB50_FIXTURE, "https://github.com" );
const response = await fetch( url, { headers } );

if ( !response.ok || response.body === null ) {
  throw new Error( `Failed to fetch fixture: ${response.status} ${response.statusText}` );
}

const decompressor = new DecompressionStream( "gzip" );
const bytes = await new Response( response.body.pipeThrough( decompressor ) ).bytes();

const decoder = new TextDecoder( "utf-8", { fatal: true } );
const encoder = new TextEncoder();
const parsed = JSON.parse( decoder.decode( bytes ) );

const tokens: Uint8Array[] = [];
const tokenizer = new JSONTextReader();

tokenizer.push( bytes );
tokenizer.close();

for ( const token of tokenizer ) {
  tokens.push( token.slice() );
}

Deno.bench( "JSON.parse", { group: "read", baseline: true }, () => {
  JSON.parse( decoder.decode( bytes ) );
} );

Deno.bench( "JSONTextReader", { group: "read" }, () => {
  const reader = new JSONTextReader();

  for ( let offset = 0; offset < bytes.byteLength; offset += CHUNK_SIZE ) {
    const end = Math.min( offset + CHUNK_SIZE, bytes.byteLength );

    reader.push( bytes.subarray( offset, end ) );

    for ( const _token of reader ) {
      // consume token
    }
  }

  reader.close();

  for ( const _token of reader ) {
    // consume trailing token
  }
} );

Deno.bench( "JSON.stringify", { group: "write", baseline: true }, () => {
  encoder.encode( JSON.stringify( parsed ) );
} );

Deno.bench( "JSONTextWriter", { group: "write" }, () => {
  const writer = new JSONTextWriter();
  let pulled = 0;

  for ( const token of tokens ) {
    writer.writeToken( token );

    if ( writer.offset - pulled >= CHUNK_SIZE ) {
      writer.pull();
      pulled = writer.offset;
    }
  }

  writer.close();
  writer.pull();
} );
