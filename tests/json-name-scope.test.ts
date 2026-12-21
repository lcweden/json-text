import JSONNameScope from "@src/modules/json-name-scope.ts";
import { expect } from "@std/expect";

Deno.test("[unit] json-name-scope", async ( test ) => {
  await test.step("[scenario] constructor and options", async ( test ) => {
    await test.step("[case] should initialize with depth 0 and uniqueNames true", () => {
      const scope = new JSONNameScope();

      expect( scope.depth ).toBe( 0 );
      expect( scope.uniqueNames ).toBe( true );

      const lax = new JSONNameScope( { uniqueNames: false } );

      expect( lax.uniqueNames ).toBe( false );
    });

    await test.step("[case] should throw TypeError when options or uniqueNames has an invalid type", () => {
      expect( () => new JSONNameScope( null as unknown as Record<string, never> ) )
        .toThrow( TypeError );

      expect( () => new JSONNameScope( 1 as unknown as Record<string, never> ) )
        .toThrow( TypeError );

      expect( () => new JSONNameScope( { uniqueNames: 1 as unknown as boolean } ) )
        .toThrow( TypeError );
    });
  });

  await test.step("[scenario] lifecycle and guards", async ( test ) => {
    await test.step("[case] should throw Error when adding a name outside an object scope", () => {
      const strict = new JSONNameScope();

      expect( () => strict.add( "a" ) )
        .toThrow( "Cannot add property name outside an object scope" );

      const lax = new JSONNameScope( { uniqueNames: false } );

      expect( () => lax.add( "a" ) )
        .toThrow( "Cannot add property name outside an object scope" );
    });

    await test.step("[case] should safely ignore pop when depth is 0", () => {
      const tracker = new JSONNameScope();

      tracker.pop();

      expect( tracker.depth ).toBe( 0 );
    });

    await test.step("[case] should reset active scopes and depth", () => {
      const tracker = new JSONNameScope();

      tracker.push();
      tracker.add( "a" );
      tracker.push();
      tracker.add( "b" );

      expect( tracker.depth ).toBe( 2 );

      tracker.reset();

      expect( tracker.depth ).toBe( 0 );

      tracker.push();
      tracker.add( "a" );
      tracker.push();
      tracker.add( "b" );

      expect( tracker.depth ).toBe( 2 );
    });
  });

  await test.step("[scenario] scope management and duplicate detection", async ( test ) => {
    await test.step("[case] should reject duplicate names within the same scope by default", () => {
      const tracker = new JSONNameScope();

      tracker.push();

      expect( tracker.depth ).toBe( 1 );

      tracker.add( "first" );
      tracker.add( "second" );

      expect( () => tracker.add( "first" ) )
        .toThrow( "Duplicate object name first" );
    });

    await test.step("[case] should allow duplicate names when uniqueNames is false", () => {
      const tracker = new JSONNameScope( { uniqueNames: false } );

      tracker.push();
      tracker.add( "dup" );
      tracker.add( "dup" );

      expect( tracker.depth ).toBe( 1 );

      tracker.push();
      tracker.add( "dup" );
      tracker.pop();
      tracker.reset();

      expect( tracker.depth ).toBe( 0 );
    });

    await test.step("[case] should isolate scopes across nested objects and reuse cleared sets after pop", () => {
      const tracker = new JSONNameScope();

      tracker.push();
      tracker.add( "shared" );

      tracker.push();

      expect( tracker.depth ).toBe( 2 );

      tracker.add( "shared" );
      tracker.add( "inner" );

      tracker.pop();

      expect( tracker.depth ).toBe( 1 );
      expect( () => tracker.add( "shared" ) )
        .toThrow( "Duplicate object name shared" );

      tracker.push();

      expect( tracker.depth ).toBe( 2 );

      tracker.add( "inner" );

      tracker.pop();
      tracker.pop();

      expect( tracker.depth ).toBe( 0 );
    });

    await test.step("[case] should handle prototype-like and empty property names safely", () => {
      const scope = new JSONNameScope();

      scope.push();
      scope.add( "__proto__" );
      scope.add( "constructor" );
      scope.add( "toString" );
      scope.add( "" );

      expect( () => scope.add( "__proto__" ) )
        .toThrow( "Duplicate object name __proto__" );

      expect( () => scope.add( "" ) )
        .toThrow( "Duplicate object name " );
    });

    await test.step("[case] should expose active property names via at() regardless of uniqueNames", () => {
      for ( const uniqueNames of [ true, false ] ) {
        const scope = new JSONNameScope( { uniqueNames } );

        expect( scope.at( 0 ) ).toBeUndefined();
        expect( scope.at( -1 ) ).toBeUndefined();
        expect( scope.at( 0.5 ) ).toBeUndefined();

        scope.push();
        expect( scope.at( 0 ) ).toBeUndefined();

        scope.add( "outer" );
        expect( scope.at( 0 ) ).toBe( "outer" );

        scope.push();
        expect( scope.at( 1 ) ).toBeUndefined();

        scope.add( "inner" );
        expect( scope.at( 0 ) ).toBe( "outer" );
        expect( scope.at( 1 ) ).toBe( "inner" );

        scope.pop();
        expect( scope.at( 1 ) ).toBeUndefined();
        expect( scope.at( 0 ) ).toBe( "outer" );

        scope.reset();
        expect( scope.at( 0 ) ).toBeUndefined();
      }
    });
  });
});
