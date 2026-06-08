; ===========================================================================
; Jade indent rules for Helix
; ===========================================================================
;
; Nodes that introduce an indented region. Helix increases the indent on the
; line after the opening token, and decreases on the closing token (matched
; via @outdent below).

[
  (function_declaration)
  (case_of)
  (case_of_branch)
  (if_then_else)
  (lambda)
  (record_literal)
  (record_update)
  (record_pattern)
  (record_type)
  (list)
  (list_pattern)
  (tuple)
  (tuple_pattern)
  (function_call)
  (type_application)
  (interface_declaration)
  (implementation)
  (interop_import_declaration)
  (grouping)
] @indent

; Closing delimiters pop back out. `end` closes def / case / if /
; implements / interface / uses bodies.
[
  ")"
  "]"
  "}"
  "end"
] @outdent
