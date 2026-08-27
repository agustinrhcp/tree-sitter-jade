// Tree-sitter grammar for the Jade programming language.
// Jade is a statically-typed functional language that compiles to Ruby.

module.exports = grammar({
  name: 'jade',

  // The token used for keyword disambiguation.
  // Ensures keywords like `def` are not confused with identifiers like `default`.
  word: $ => $.identifier,

  // Whitespace and comments are allowed anywhere.
  extras: $ => [/\s+/, $.comment],

  // Conflicts that tree-sitter resolves via GLR.
  conflicts: $ => [
    // `identifier` starts both a variable_binding and a variable_reference (expression).
    [$.variable_binding, $.variable_reference],
    // `(expr` starts both a tuple and a grouping.
    [$.tuple, $.grouping],
    // A type_atom/expression starts both a type_function and a standalone type.
    [$._type_atom, $.type_function],
    // `_` is a curried-call placeholder in an argument and a wildcard in a pattern.
    [$.placeholder, $.wildcard_pattern],
    // A port's comma either separates its arguments or the next declaration.
    [$.interop_arity, $.interop_function],
    [$.interop_arity, $._type_expression],
    [$._type_expression, $.type_function],
    // record_literal vs record_update both start with `{ identifier`.
    [$.record_literal, $.record_update],
    // constructor_pattern with no args looks like a bare constant reference.
    [$.constructor_pattern, $.constructor_reference],
    // `case x in Constant • (` — `(` may extend the constructor pattern
    // (`Just(arg)`) or start the branch body. Language-wise it's always
    // the pattern; tree-sitter just needs to GLR-explore.
    [$.constructor_pattern],
    // tuple_pattern vs grouping-like patterns both start with `(`.
    [$.tuple_pattern, $.pattern],
    // Lambda params vs grouped type expressions.
    [$.lambda_param, $.type_variable],
    // Lambda params vs variable_reference (both are identifiers inside parens).
    [$.lambda_param, $.variable_reference],
    // _primary vs member_access / function_call (left-recursive postfix chain).
    [$._primary, $.member_access],
    [$._primary, $.function_call],
    // `def f -> Int\n  -> { 42 }` — without an `end`, the return type
    // `Int` is greedy: type_function would consume the body-starting
    // `->`. GLR explores both `Int -> body` (type_function) and
    // `Int` + nullary-lambda body.
    [$.function_declaration, $.type_function],
    // `(literal` could start a tuple expression or a tuple pattern
    // (the latter now appears as LHS of variable_binding/task_bind).
    [$._atom, $.literal_pattern],
    // `(identifier` could start a tuple expression, a tuple pattern,
    // or a lambda param list — three-way GLR ambiguity.
    [$.lambda_param, $.binding_pattern, $.variable_reference],
    // `{ key: identifier` could be a record field with either a
    // binding_pattern (in record_pattern) or a variable_reference (in
    // record_literal). GLR resolves by what comes next.
    [$.binding_pattern, $.variable_reference],
    // `[…]` could be a list literal or a list pattern (LHS of a binding).
    [$.list, $.list_pattern],
  ],

  rules: {
    // =========================================================================
    // Top-level
    // =========================================================================

    source_file: $ => choice(
      seq($.module_header, repeat($._top_level_item)),
      repeat($._top_level_item),
    ),

    module_header: $ => seq(
      'module',
      field('name', $.module_name),
      'exposing',
      $.exposing_clause,
    ),

    module_name: $ => prec.right(seq(
      $.constant,
      repeat(seq('.', $.constant)),
    )),

    exposing_clause: $ => seq(
      '(',
      choice('..', sep1_trailing($.expose_item, ',')),
      ')',
    ),

    expose_item: $ => choice(
      seq($.constant, '(', '..', ')'),  // Type(..) — export type + constructors
      $.constant,                        // Type — export type only
      $.identifier,                      // value — export value
    ),

    _top_level_item: $ => choice(
      $.function_declaration,
      $.type_declaration,
      $.struct_declaration,
      $.import_declaration,
      $.interop_import_declaration,
      $.interface_declaration,
      $.implementation,
      $._statement,
    ),

    // =========================================================================
    // Declarations
    // =========================================================================

    function_declaration: $ => seq(
      'def',
      field('name', $.identifier),
      optional(seq('(', optional(sep1_trailing($.param, ',')), ')')),
      '->',
      field('return_type', $._type_expression),
      field('body', $._body),
      'end',
    ),

    param: $ => seq(
      field('name', $.identifier),
      ':',
      field('type', $._type_expression),
    ),

    type_declaration: $ => seq(
      'type',
      field('name', $.constant),
      optional($.type_params),
      '=',
      sep1($.variant_declaration, '|'),
    ),

    variant_declaration: $ => prec.right(seq(
      field('name', $.constant),
      optional(seq('(', sep1_trailing($._type_expression, ','), ')')),
    )),

    struct_declaration: $ => seq(
      'struct',
      field('name', $.constant),
      optional($.type_params),
      '=',
      $.record_type,
    ),

    import_declaration: $ => seq(
      'import',
      field('module', $.module_name),
      optional(seq('as', field('alias', $.constant))),
      optional(choice(
        seq('exposing', '(', '..', ')'),
        seq('exposing', '(', sep1_trailing($.expose_item, ','), ')'),
      )),
    ),

    interop_import_declaration: $ => seq(
      'uses',
      field('module', $.interop_module_name),
      'with',
      sep1_trailing($.interop_function, ','),
      'end',
    ),

    interop_module_name: $ => seq(
      $.constant,
      repeat(seq('::', $.constant)),
    ),

    interop_function: $ => seq(
      field('name', $.identifier),
      ':',
      field('type', choice($.interop_arity, $._type_expression)),
    ),

    // `entries : String, Int -> Task(...)` declares a two-argument port. The
    // commas also separate declarations inside `uses`, so the arrow is what
    // tells the two apart.
    interop_arity: $ => prec.dynamic(1, seq(
      $._type_atom,
      repeat1(seq(',', $._type_atom)),
      '->',
      $._type_expression,
    )),

    // `interface Name(a) with name : type, name : type, ... end`
    interface_declaration: $ => seq(
      'interface',
      field('name', $.constant),
      '(',
      field('type_param', $.identifier),
      ')',
      'with',
      optional(sep1_trailing($.interface_function_decl, ',')),
      'end',
    ),

    interface_function_decl: $ => seq(
      field('name', choice(
        $.identifier,
        seq('(', $._operator_symbol, ')'),
      )),
      ':',
      field('type', $._type_expression),
    ),

    _operator_symbol: $ => choice(
      '+', '-', '*', '/',
      '==', '!=', '<', '<=', '>', '>=',
      '++', '|>', '<|',
    ),

    // `implements Iface(Type) [extends Iface, ...] with name: fn, ... end`
    implementation: $ => seq(
      'implements',
      field('interface', $.constant),
      '(',
      field('applied_type', $._type_expression),
      ')',
      optional(seq(
        'extends',
        field('extends', sep1_trailing($.constant, ',')),
      )),
      'with',
      optional(sep1_trailing($.implementation_function, ',')),
      'end',
    ),

    implementation_function: $ => seq(
      field('name', choice(
        $.identifier,
        seq('(', $._operator_symbol, ')'),
      )),
      ':',
      field('value', $._expression),
    ),

    // =========================================================================
    // Types
    // =========================================================================

    _type_expression: $ => choice(
      $.type_function,
      $._type_atom,
      $.record_type,
    ),

    // Function type: `a -> b` or `a -> b -> c` (right-associative, curried form)
    type_function: $ => prec.right(1, seq(
      $._type_atom,
      '->',
      $._type_expression,
    )),

    _type_atom: $ => choice(
      $.type_application,
      $.qualified_type_name,
      $.type_variable,
      $.type_tuple,
      seq('(', $.type_function, ')'),
    ),

    // `Maybe(a)`, `Result(a, e)`, `List(Int)`
    type_application: $ => prec(1, seq(
      field('name', $.qualified_type_name),
      '(',
      sep1_trailing($._type_expression, ','),
      ')',
    )),

    // `Module.Type` or just `Type`. `prec.right` is essential — without
    // it the `.` after `Calendar` in `-> Calendar.Date` gets stranded
    // (the parser prefers to stop qualified_type_name early and let the
    // body start, even though the body can't begin with `.`).
    qualified_type_name: $ => prec.right(seq(
      $.constant,
      repeat(seq('.', $.constant)),
    )),

    type_variable: $ => $.identifier,

    // `{ r | field: Type, ... }` or `{ field: Type, ... }`
    record_type: $ => seq(
      '{',
      optional(seq($.type_variable, '|')),  // row variable
      sep1_trailing($.type_field, ','),
      '}',
    ),

    type_field: $ => seq(
      field('name', $.identifier),
      ':',
      field('type', $._type_expression),
    ),

    // `(a, b)` — tuple type
    type_tuple: $ => seq(
      '(',
      $._type_atom,
      ',',
      sep1_trailing($._type_atom, ','),
      ')',
    ),

    // `(a, b)` after `type Name`
    type_params: $ => seq(
      '(',
      sep1_trailing($.identifier, ','),
      ')',
    ),

    // =========================================================================
    // Statements & Expressions
    // =========================================================================

    _statement: $ => choice(
      $.variable_binding,
      $.task_bind,
      $._expression,
    ),

    // LHS is a full pattern, so destructuring binds like `Just(x) = …` and
    // `(a, b) = …` parse the same as the simple `name = …` case.
    variable_binding: $ => seq(
      field('pattern', $.pattern),
      '=',
      field('value', $._expression),
    ),

    // `pattern <- task_expr` — task-monad bind.
    task_bind: $ => seq(
      field('pattern', $.pattern),
      '<-',
      field('value', $._expression),
    ),

    _expression: $ => choice(
      $.case_of,
      $.if_then_else,
      $.lambda,
      $.ternary,
      $.binary_expression,
      $._primary,
    ),

    _body: $ => repeat1($._statement),

    // Always block-form: `if c then B1 else B2 end`. For an inline
    // single-expression conditional, use the ternary `c ? a : b`.
    if_then_else: $ => seq(
      'if',
      field('condition', $._expression),
      'then',
      field('then_branch', $._body),
      'else',
      field('else_branch', $._body),
      'end',
    ),

    // Explicit precedence 0 keeps ternary below all binary operators
    // (which sit at 1-6). Right-associative so `a ? b : c ? d : e`
    // parses as `a ? b : (c ? d : e)`.
    ternary: $ => prec.right(0, seq(
      field('condition', $._expression),
      '?',
      field('then_branch', $._expression),
      ':',
      field('else_branch', $._expression),
    )),

    // Ruby-flavored: `case <expr> (in <pat> ...)* (else ...)? end`.
    // `then` is optional before either kind of body — the in-process
    // parser only emits an error if it's missing AND the body sits on
    // the same source line as `in` (a forgotten `then`). Tree-sitter
    // can't see layout, so the grammar accepts both shapes uniformly;
    // IDE diagnostics flag the missing-`then` case via the compiler.
    case_of: $ => seq(
      'case',
      field('subject', $._expression),
      repeat($.case_of_branch),
      optional($.case_else_branch),
      'end',
    ),

    case_of_branch: $ => seq(
      'in',
      field('pattern', $.pattern),
      field('body', $._case_branch_body),
    ),

    case_else_branch: $ => seq(
      'else',
      field('body', $._case_branch_body),
    ),

    _case_branch_body: $ => seq(
      optional('then'),
      $._body,
    ),

    lambda: $ => choice(
      // (a, b) -> { body }
      seq(
        '(',
        optional(sep1_trailing($.lambda_param, ',')),
        ')',
        '->',
        '{',
        field('body', $._body),
        '}',
      ),
      // -> { body }  (nullary)
      seq(
        '->',
        '{',
        field('body', $._body),
        '}',
      ),
    ),

    lambda_param: $ => choice($.identifier, $.placeholder),

    // `_` in an argument position curries the call; as a lambda
    // parameter it names a value the body ignores.
    placeholder: $ => '_',

    // Binary infix expressions with operator precedence.
    binary_expression: $ => {
      const table = [
        [1, prec.left,  choice('|>', '<|')],
        [2, prec.left,  choice('&&', '||')],
        [3, prec.left,  choice('==', '!=', '<', '<=', '>', '>=')],
        [4, prec.left,  '++'],
        [5, prec.left,  choice('+', '-')],
        [6, prec.left,  choice('*', '/')],
      ];
      return choice(...table.map(([precedence, fn, op]) =>
        fn(precedence, seq(
          field('left', $._primary),
          field('operator', op),
          field('right', choice($.binary_expression, $._primary)),
        ))
      ));
    },

    // primary = atom followed by zero or more postfix applications (left-recursive)
    _primary: $ => choice(
      $.function_call,
      $.member_access,
      $._atom,
    ),

    // Function call: `foo(a, b)` or `foo()` — postfix chains left-recursively
    function_call: $ => prec.left(10, seq(
      field('function', $._primary),
      '(',
      field('arguments', optional(sep1_trailing(choice($._expression, $.placeholder), ','))),
      ')',
    )),

    // Member access: `foo.bar` or `Mod.Ctor` — postfix chains left-recursively
    member_access: $ => prec.left(10, seq(
      field('object', $._primary),
      '.',
      field('member', choice($.identifier, $.constant)),
    )),

    _atom: $ => choice(
      $.variable_reference,
      $.constructor_reference,
      $.tuple,
      $.grouping,
      $.record_literal,
      $.record_update,
      $.record_access_sugar,
      $.record_update_sugar,
      $.list,
      $.integer,
      $.float,
      $.boolean,
      $.string,
    ),

    // =========================================================================
    // Records
    // =========================================================================

    record_literal: $ => seq(
      '{',
      sep1_trailing($.record_field, ','),
      '}',
    ),

    record_field: $ => seq(
      field('name', $.identifier),
      ':',
      field('value', $._expression),
    ),

    // `{ person | name: "Alice" }` — record update
    record_update: $ => seq(
      '{',
      field('target', $.variable_reference),
      '|',
      sep1_trailing($.record_field, ','),
      '}',
    ),

    // `.field` — partial field access function
    record_access_sugar: $ => seq('.', $.identifier),

    // `.field =` — partial field update function
    record_update_sugar: $ => seq('.', $.identifier, '='),

    // =========================================================================
    // Grouping & Tuples
    // =========================================================================

    // `(expr, expr, ...)` — tuple literal (2+ elements)
    tuple: $ => seq(
      '(',
      $._expression,
      ',',
      sep1_trailing($._expression, ','),
      ')',
    ),

    // `(expr)` — grouping / parenthesized expression
    grouping: $ => seq(
      '(',
      $._expression,
      ')',
    ),

    // List literal `[a, b, c]`
    list: $ => seq(
      '[',
      optional(sep1_trailing($._expression, ',')),
      ']',
    ),

    // =========================================================================
    // Patterns
    // =========================================================================

    pattern: $ => choice(
      $.wildcard_pattern,
      $.literal_pattern,
      $.tuple_pattern,
      $.record_pattern,
      $.constructor_pattern,
      $.list_pattern,
      $.binding_pattern,
    ),

    // `[]`, `[a, b]`, `[head | tail]`, `[a, b | rest]`
    list_pattern: $ => seq(
      '[',
      optional(seq(
        sep1($.pattern, ','),
        optional(seq('|', choice($.binding_pattern, $.wildcard_pattern))),
      )),
      ']',
    ),

    wildcard_pattern: $ => '_',

    binding_pattern: $ => $.identifier,

    literal_pattern: $ => choice(
      $.integer,
      $.float,
      $.boolean,
      $.string,
    ),

    constructor_pattern: $ => seq(
      field('constructor', $.constant),
      optional(seq('(', optional(sep1_trailing($.pattern, ',')), ')')),
    ),

    tuple_pattern: $ => seq(
      '(',
      $.pattern,
      ',',
      sep1_trailing($.pattern, ','),
      ')',
    ),

    record_pattern: $ => seq(
      '{',
      sep1_trailing($.record_field_pattern, ','),
      '}',
    ),

    // `name: pattern` or shorthand `name:` (binds to same name)
    record_field_pattern: $ => seq(
      field('name', $.identifier),
      ':',
      optional(field('pattern', $.pattern)),
    ),

    // =========================================================================
    // References
    // =========================================================================

    variable_reference: $ => $.identifier,
    constructor_reference: $ => $.constant,

    // =========================================================================
    // Literals
    // =========================================================================

    integer: $ => /\d+/,

    // float must be checked before integer (longer match wins in tree-sitter)
    float: $ => /\d+\.\d+/,

    boolean: $ => token(choice('True', 'False')),

    string: $ => seq(
      '"',
      optional($.string_content),
      '"',
    ),

    // String content: any characters except quote and newline
    string_content: $ => /[^"\n]*/,

    // =========================================================================
    // Primitives
    // =========================================================================

    // Identifiers start with a lowercase letter (not underscore, to avoid
    // conflict with the `_` wildcard token).
    // Trailing `?` is allowed on identifiers; the convention is that
    // names ending in `?` denote Bool-returning predicates. The
    // type-checker (not the grammar) enforces the return-type rule.
    identifier: $ => /[a-z][a-z0-9_]*\??/,

    // Type names, constructors, module names start with uppercase.
    constant: $ => /[A-Z][A-Za-z0-9_]*/,

    // Line comment
    comment: $ => /#[^\n]*/,
  },
});

// =========================================================================
// Helpers
// =========================================================================

// One or more occurrences of `rule` separated by `separator`.
function sep1(rule, separator) {
  return seq(rule, repeat(seq(separator, rule)));
}

// Like sep1 but accepts an optional trailing separator.
function sep1_trailing(rule, separator) {
  return seq(rule, repeat(seq(separator, rule)), optional(separator));
}
