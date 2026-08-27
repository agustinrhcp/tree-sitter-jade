# tree-sitter-jade

Tree-sitter grammar for the Jade programming language.

## Helix setup

Symlink the queries so changes are picked up automatically on restart:

```sh
GRAMMAR_DIR=$(pwd)
QUERIES_DIR=~/.config/helix/runtime/queries/jade

mkdir -p "$QUERIES_DIR"
ln -s "$GRAMMAR_DIR/queries/highlights.scm" "$QUERIES_DIR/highlights.scm"
ln -s "$GRAMMAR_DIR/queries/locals.scm"     "$QUERIES_DIR/locals.scm"
```

## Keeping up with the compiler

The compiler decides what the language is, so the grammar has to parse anything
it accepts. `script/parse-sources.sh` walks every `.jd` in a set of checkouts
and fails on the first one the grammar rejects:

```
script/parse-sources.sh ../jade ../jade-sql
```

CI runs it against the tips of `agustinrhcp/jade` and `agustinrhcp/jade-sql`, so
a syntax change upstream turns this repo red rather than going unnoticed. A file
the compiler itself rejects belongs in the script's `SKIP` list, with the reason.
