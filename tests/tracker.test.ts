import Tracker from "@src/modules/tracker.ts";
import { expect } from "@std/expect";

Deno.test("[unit] tracker", async ( test ) => {
  await test.step("[scenario] constructor and options", async ( test ) => {
    await test.step("[case] should initialize with depth 0", () => {
      const tracker = new Tracker();

      expect( tracker.depth ).toBe( 0 );
    });

    await test.step("[case] should throw TypeError when options or uniqueNames has an invalid type", () => {
      expect( () => new Tracker( null as unknown as Record<string, never> ) )
        .toThrow( TypeError );

      expect( () => new Tracker( 1 as unknown as Record<string, never> ) )
        .toThrow( TypeError );

      expect( () => new Tracker( { uniqueNames: 1 as unknown as boolean } ) )
        .toThrow( TypeError );
    });
  });

  await test.step("[scenario] lifecycle and guards", async ( test ) => {
    await test.step("[case] should throw Error when adding a name outside an object scope", () => {
      const strict = new Tracker();

      expect( () => strict.add( "a" ) )
        .toThrow( "Cannot add property name outside an object scope" );

      const lax = new Tracker( { uniqueNames: false } );

      expect( () => lax.add( "a" ) )
        .toThrow( "Cannot add property name outside an object scope" );
    });

    await test.step("[case] should safely ignore pop when depth is 0", () => {
      const tracker = new Tracker();

      tracker.pop();

      expect( tracker.depth ).toBe( 0 );
    });

    await test.step("[case] should reset active scopes and depth", () => {
      const tracker = new Tracker();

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
      const tracker = new Tracker();

      tracker.push();

      expect( tracker.depth ).toBe( 1 );

      tracker.add( "first" );
      tracker.add( "second" );

      expect( () => tracker.add( "first" ) )
        .toThrow( "Duplicate object name first" );
    });

    await test.step("[case] should allow duplicate names when uniqueNames is false", () => {
      const tracker = new Tracker( { uniqueNames: false } );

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
      const tracker = new Tracker();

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
  });
});
