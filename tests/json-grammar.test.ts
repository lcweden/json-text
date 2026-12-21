import JSONGrammar from "@src/modules/json-grammar.ts";
import { expect } from "@std/expect";

Deno.test("[unit] json-grammar", async ( test ) => {
  await test.step("[scenario] constructor and maxDepth options", () => {
    expect( () => new JSONGrammar( null as unknown as Record<string, never> ) )
      .toThrow( TypeError );

    expect( () => new JSONGrammar( 1 as unknown as Record<string, never> ) )
      .toThrow( TypeError );

    expect( () => new JSONGrammar( { maxDepth: "10" as unknown as number } ) )
      .toThrow( TypeError );

    expect( () => new JSONGrammar( { maxDepth: -1 } ) ).toThrow( RangeError );
    expect( () => new JSONGrammar( { maxDepth: 1.5 } ) ).toThrow( RangeError );
    expect( () => new JSONGrammar( { maxDepth: NaN } ) ).toThrow( RangeError );
    expect( () => new JSONGrammar( { maxDepth: Infinity } ) ).toThrow( RangeError );

    const defaultGrammar = new JSONGrammar();

    expect( defaultGrammar.maxDepth ).toBe( 10000 );

    const zero = new JSONGrammar( { maxDepth: 0 } );

    expect( zero.maxDepth ).toBe( 0 );

    expect( () => zero.stepBeginArray() ).toThrow( RangeError );
    expect( zero.depth ).toBe( 0 );
    expect( zero.context ).toBeUndefined();

    expect( () => zero.stepBeginObject() ).toThrow( RangeError );
    expect( zero.depth ).toBe( 0 );
    expect( zero.context ).toBeUndefined();

    zero.stepValue();

    expect( zero.done ).toBe( true );
  });

  await test.step("[scenario] maxDepth atomicity and syntax-error priority", () => {
    const arrayGrammar = new JSONGrammar( { maxDepth: 1 } );

    arrayGrammar.stepBeginArray();
    arrayGrammar.stepValue();

    expect( () => arrayGrammar.stepBeginArray() )
      .toThrow( "Expected ',' or ']' after array element" );

    arrayGrammar.stepValueSeparator();

    expect( () => arrayGrammar.stepBeginArray() ).toThrow( RangeError );
    expect( arrayGrammar.depth ).toBe( 1 );
    expect( arrayGrammar.context ).toBe( "array" );

    arrayGrammar.stepValue();
    arrayGrammar.stepEndArray();

    expect( arrayGrammar.done ).toBe( true );

    const objectGrammar = new JSONGrammar( { maxDepth: 1 } );

    objectGrammar.stepBeginObject();
    objectGrammar.stepName();
    objectGrammar.stepNameSeparator();

    expect( () => objectGrammar.stepBeginObject() ).toThrow( RangeError );
    expect( objectGrammar.depth ).toBe( 1 );
    expect( objectGrammar.context ).toBe( "object" );

    objectGrammar.stepValue();
    objectGrammar.stepEndObject();

    expect( objectGrammar.done ).toBe( true );
  });

  await test.step("[scenario] top-level scalar value lifecycle", () => {
    const grammar = new JSONGrammar();

    expect( grammar.depth ).toBe( 0 );
    expect( grammar.done ).toBe( false );
    expect( grammar.context ).toBeUndefined();
    expect( grammar.expectsName() ).toBe( false );
    expect( () => grammar.assertDone() ).toThrow( "Unexpected end of data" );

    grammar.assertNotDone();
    grammar.assertCanBeginValue();

    expect( grammar.done ).toBe( false );

    grammar.stepValue();

    expect( grammar.depth ).toBe( 0 );
    expect( grammar.done ).toBe( true );
    expect( grammar.context ).toBeUndefined();

    grammar.assertDone();

    expect( () => grammar.assertNotDone() )
      .toThrow( "Unexpected non-whitespace character after JSON data" );

    expect( () => grammar.assertCanBeginValue() )
      .toThrow( "Unexpected non-whitespace character after JSON data" );

    expect( () => grammar.stepValue() )
      .toThrow( "Unexpected non-whitespace character after JSON data" );

    expect( () => grammar.stepBeginArray() )
      .toThrow( "Unexpected non-whitespace character after JSON data" );

    expect( () => grammar.stepBeginObject() )
      .toThrow( "Unexpected non-whitespace character after JSON data" );

    expect( () => grammar.stepEndArray() )
      .toThrow( "Unexpected non-whitespace character after JSON data" );

    expect( () => grammar.stepEndObject() )
      .toThrow( "Unexpected non-whitespace character after JSON data" );

    expect( () => grammar.stepName() )
      .toThrow( "Unexpected non-whitespace character after JSON data" );

    expect( () => grammar.stepNameSeparator() )
      .toThrow( "Unexpected non-whitespace character after JSON data" );

    expect( () => grammar.stepValueSeparator() )
      .toThrow( "Unexpected non-whitespace character after JSON data" );

    grammar.reset();

    expect( grammar.done ).toBe( false );
    expect( () => grammar.stepValueSeparator() )
      .toThrow( "Unexpected character" );
  });

  await test.step("[scenario] array lifecycle and transitions", () => {
    const grammar = new JSONGrammar();

    grammar.stepBeginArray();

    expect( grammar.depth ).toBe( 1 );
    expect( grammar.context ).toBe( "array" );
    expect( grammar.expectsName() ).toBe( false );

    grammar.assertCanBeginValue();
    grammar.stepValue();

    expect( () => grammar.assertCanBeginValue() )
      .toThrow( "Expected ',' or ']' after array element" );

    grammar.stepValueSeparator();
    grammar.assertCanBeginValue();
    grammar.stepValue();
    grammar.stepEndArray();

    expect( grammar.depth ).toBe( 0 );
    expect( grammar.done ).toBe( true );
    expect( grammar.context ).toBeUndefined();
  });

  await test.step("[scenario] empty array handling", () => {
    const grammar = new JSONGrammar();

    grammar.stepBeginArray();
    grammar.assertCanBeginValue();
    grammar.stepEndArray();

    expect( grammar.depth ).toBe( 0 );
    expect( grammar.done ).toBe( true );
  });

  await test.step("[scenario] array syntax violations", () => {
    const grammar = new JSONGrammar();

    grammar.stepBeginArray();
    grammar.stepValue();

    expect( () => grammar.stepValue() )
      .toThrow( "Expected ',' or ']' after array element" );

    expect( () => grammar.stepBeginArray() )
      .toThrow( "Expected ',' or ']' after array element" );

    expect( () => grammar.stepBeginObject() )
      .toThrow( "Expected ',' or ']' after array element" );

    expect( () => grammar.stepNameSeparator() )
      .toThrow( "Expected ',' or ']' after array element" );

    grammar.reset();
    grammar.stepBeginArray();

    expect( () => grammar.stepNameSeparator() )
      .toThrow( "Unexpected character" );

    grammar.reset();
    grammar.stepBeginArray();
    grammar.stepValue();
    grammar.stepValueSeparator();

    expect( () => grammar.stepEndArray() )
      .toThrow( "Unexpected character" );

    grammar.reset();
    grammar.stepBeginArray();

    expect( () => grammar.stepValueSeparator() )
      .toThrow( "Unexpected character" );

    grammar.reset();
    grammar.stepBeginArray();
    grammar.stepValue();
    grammar.stepValueSeparator();

    expect( () => grammar.stepValueSeparator() )
      .toThrow( "Unexpected character" );

    grammar.reset();

    expect( () => grammar.stepEndArray() )
      .toThrow( "Unexpected character" );
  });

  await test.step("[scenario] object lifecycle and expectations", () => {
    const grammar = new JSONGrammar();

    grammar.stepBeginObject();

    expect( grammar.depth ).toBe( 1 );
    expect( grammar.context ).toBe( "object" );
    expect( grammar.expectsName() ).toBe( true );
    expect( () => grammar.assertCanBeginValue() )
      .toThrow( "Expected property name or '}'" );

    grammar.stepName();

    expect( grammar.expectsName() ).toBe( false );
    expect( () => grammar.assertCanBeginValue() )
      .toThrow( "Expected ':' after property name in object" );

    grammar.stepNameSeparator();

    expect( grammar.expectsName() ).toBe( false );

    grammar.assertCanBeginValue();
    grammar.stepValue();

    expect( grammar.expectsName() ).toBe( false );
    expect( () => grammar.assertCanBeginValue() )
      .toThrow( "Expected ',' or '}' after property value in object" );

    grammar.stepValueSeparator();

    expect( grammar.expectsName() ).toBe( true );
    expect( () => grammar.assertCanBeginValue() )
      .toThrow( "Expected double-quoted property name" );

    grammar.stepName();
    grammar.stepNameSeparator();
    grammar.stepValue();
    grammar.stepEndObject();

    expect( grammar.depth ).toBe( 0 );
    expect( grammar.done ).toBe( true );
    expect( grammar.context ).toBeUndefined();
    expect( grammar.expectsName() ).toBe( false );
  });

  await test.step("[scenario] empty object handling", () => {
    const grammar = new JSONGrammar();

    grammar.stepBeginObject();

    expect( grammar.expectsName() ).toBe( true );

    grammar.stepEndObject();

    expect( grammar.depth ).toBe( 0 );
    expect( grammar.done ).toBe( true );
  });

  await test.step("[scenario] object syntax violations", () => {
    const grammar = new JSONGrammar();

    grammar.stepBeginObject();

    expect( () => grammar.stepNameSeparator() )
      .toThrow( "Expected property name or '}'" );

    expect( () => grammar.stepBeginArray() )
      .toThrow( "Expected property name or '}'" );

    expect( () => grammar.stepBeginObject() )
      .toThrow( "Expected property name or '}'" );

    expect( () => grammar.stepValue() )
      .toThrow( "Expected property name or '}'" );

    expect( () => grammar.stepValueSeparator() )
      .toThrow( "Expected property name or '}'" );

    grammar.reset();
    grammar.stepBeginObject();
    grammar.stepName();
    grammar.stepNameSeparator();
    grammar.stepValue();
    grammar.stepValueSeparator();

    expect( () => grammar.stepEndObject() )
      .toThrow( "Expected double-quoted property name" );

    expect( () => grammar.stepBeginArray() )
      .toThrow( "Expected double-quoted property name" );

    expect( () => grammar.stepBeginObject() )
      .toThrow( "Expected double-quoted property name" );

    expect( () => grammar.stepNameSeparator() )
      .toThrow( "Expected double-quoted property name" );

    expect( () => grammar.stepValue() )
      .toThrow( "Expected double-quoted property name" );

    expect( () => grammar.stepValueSeparator() )
      .toThrow( "Expected double-quoted property name" );

    grammar.reset();
    grammar.stepBeginObject();
    grammar.stepName();

    expect( () => grammar.stepValue() )
      .toThrow( "Expected ':' after property name in object" );

    expect( () => grammar.stepBeginArray() )
      .toThrow( "Expected ':' after property name in object" );

    expect( () => grammar.stepBeginObject() )
      .toThrow( "Expected ':' after property name in object" );

    expect( () => grammar.stepName() )
      .toThrow( "Expected ':' after property name in object" );

    expect( () => grammar.stepValueSeparator() )
      .toThrow( "Expected ':' after property name in object" );

    expect( () => grammar.stepEndObject() )
      .toThrow( "Expected ':' after property name in object" );

    grammar.reset();
    grammar.stepBeginObject();
    grammar.stepName();
    grammar.stepNameSeparator();

    expect( () => grammar.stepName() )
      .toThrow( "Unexpected character" );

    expect( () => grammar.stepNameSeparator() )
      .toThrow( "Unexpected character" );

    expect( () => grammar.stepValueSeparator() )
      .toThrow( "Unexpected character" );

    expect( () => grammar.stepEndObject() )
      .toThrow( "Unexpected character" );

    grammar.stepValue();

    expect( () => grammar.stepName() )
      .toThrow( "Expected ',' or '}' after property value in object" );

    expect( () => grammar.stepBeginArray() )
      .toThrow( "Expected ',' or '}' after property value in object" );

    expect( () => grammar.stepBeginObject() )
      .toThrow( "Expected ',' or '}' after property value in object" );

    expect( () => grammar.stepNameSeparator() )
      .toThrow( "Expected ',' or '}' after property value in object" );

    expect( () => grammar.stepValue() )
      .toThrow( "Expected ',' or '}' after property value in object" );

    grammar.reset();

    expect( () => grammar.stepName() )
      .toThrow( "Unexpected character" );

    expect( () => grammar.stepNameSeparator() )
      .toThrow( "Unexpected character" );

    expect( () => grammar.stepEndObject() )
      .toThrow( "Unexpected character" );
  });

  await test.step("[scenario] nested structures and parent stack restoration", () => {
    const grammar = new JSONGrammar();

    grammar.stepBeginObject();

    expect( grammar.depth ).toBe( 1 );

    grammar.stepName();
    grammar.stepNameSeparator();
    grammar.assertCanBeginValue();
    grammar.stepBeginArray();

    expect( grammar.depth ).toBe( 2 );
    expect( grammar.context ).toBe( "array" );

    grammar.stepBeginObject();

    expect( grammar.depth ).toBe( 3 );
    expect( grammar.context ).toBe( "object" );

    grammar.stepName();
    grammar.stepNameSeparator();
    grammar.stepBeginObject();

    expect( grammar.depth ).toBe( 4 );
    expect( grammar.context ).toBe( "object" );

    grammar.stepEndObject();

    expect( grammar.depth ).toBe( 3 );
    expect( grammar.context ).toBe( "object" );

    grammar.stepEndObject();

    expect( grammar.depth ).toBe( 2 );
    expect( grammar.context ).toBe( "array" );

    grammar.stepValueSeparator();
    grammar.stepBeginArray();

    expect( grammar.depth ).toBe( 3 );
    expect( grammar.context ).toBe( "array" );

    grammar.stepEndArray();

    expect( grammar.depth ).toBe( 2 );
    expect( grammar.context ).toBe( "array" );

    grammar.stepEndArray();

    expect( grammar.depth ).toBe( 1 );
    expect( grammar.context ).toBe( "object" );

    grammar.stepEndObject();

    expect( grammar.depth ).toBe( 0 );
    expect( grammar.done ).toBe( true );
  });

  await test.step("[scenario] stack frame inspection via at()", () => {
    const grammar = new JSONGrammar();

    expect( grammar.at( 0 ) ).toBeUndefined();
    expect( grammar.at( -1 ) ).toBeUndefined();
    expect( grammar.at( 0.5 ) ).toBeUndefined();

    // {"a": [10, {"b": 20}]}
    grammar.stepBeginObject();
    expect( grammar.at( 0 ) ).toEqual( { context: "object", index: -1 } );
    expect( grammar.at( 1 ) ).toBeUndefined();

    grammar.stepName();
    expect( grammar.at( 0 ) ).toEqual( { context: "object", index: 0 } );

    grammar.stepNameSeparator();
    expect( grammar.at( 0 ) ).toEqual( { context: "object", index: 0 } );

    grammar.stepBeginArray();
    expect( grammar.at( 0 ) ).toEqual( { context: "object", index: 0 } );
    expect( grammar.at( 1 ) ).toEqual( { context: "array", index: -1 } );

    grammar.stepValue();
    expect( grammar.at( 1 ) ).toEqual( { context: "array", index: 0 } );

    grammar.stepValueSeparator();
    expect( grammar.at( 1 ) ).toEqual( { context: "array", index: 0 } );

    grammar.stepBeginObject();
    expect( grammar.at( 0 ) ).toEqual( { context: "object", index: 0 } );
    expect( grammar.at( 1 ) ).toEqual( { context: "array", index: 1 } );
    expect( grammar.at( 2 ) ).toEqual( { context: "object", index: -1 } );

    grammar.stepName();
    grammar.stepNameSeparator();
    grammar.stepValue();
    expect( grammar.at( 2 ) ).toEqual( { context: "object", index: 0 } );

    grammar.stepEndObject();
    expect( grammar.at( 1 ) ).toEqual( { context: "array", index: 1 } );

    grammar.stepEndArray();
    expect( grammar.at( 0 ) ).toEqual( { context: "object", index: 0 } );

    grammar.stepEndObject();
    expect( grammar.at( 0 ) ).toBeUndefined();
  });
});
