// A desk module that keeps its names private wraps its body in a function and
// exports the few names other files still read (see AISystem6SeamHoist). A raw
// test world that wants to reach a module's own internals (a private helper, a
// state variable) evaluates the module's body at the top level instead: this
// strips the wrapper and the export prelude and leaves the original script.
// Only for contracts that test a module's private logic; the page's own world
// (app-boot-vm) never uses it.
export function unwrapSeamModule(source) {
  const open = source.match(/^\(\(\) => \{\n/m);
  if (!open || !source.trimEnd().endsWith("})();")) return source;
  let body = source.slice(0, open.index) + source.slice(open.index + open[0].length);
  body = body.replace(/\n?\}\)\(\);\s*$/, "\n");
  return body
    .replace(/^ {2}\/\/ Names other files still read as bare globals[^\n]*\n/m, "")
    .replace(/^ {2}(?:\/\*\* @type \{any\} \*\/ \(window\)\.\w+ = \w+;|seamBind\("\w+", \w+\);|const seamBind = [^\n]*;|Object\.defineProperty\(window, "\w+", \{[^\n]*\}\);)\n/gm, "");
}
