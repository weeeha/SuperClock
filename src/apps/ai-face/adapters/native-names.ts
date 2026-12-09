// Reads the names a vendored AI-Avatars page declares in one literal, so a
// test can hold an adapter's mapping table to the page's own vocabulary:
// `const <name> = { key: ..., 'quoted-key': ... }` gives the top-level keys
// (values may be nested objects), `const <name> = ['a', "b"]` gives the strings.
export function nativeNames(js: string, listName: string): string[] {
  const decl = new RegExp(`(?:const|let|var)\\s+${listName}\\s*=\\s*([\\[{])`).exec(js);
  if (!decl) return [];
  const open = decl.index + decl[0].length - 1;
  const closer = js[open] === '{' ? '}' : ']';
  // Split the literal's body at depth 1 only, ignoring nested braces.
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (let i = open + 1; i < js.length; i++) {
    const ch = js[i];
    if (depth === 0 && ch === closer) break;
    if (ch === '{' || ch === '[' || ch === '(') depth++;
    if (ch === '}' || ch === ']' || ch === ')') depth--;
    if (depth === 0 && ch === ',') {
      parts.push(current);
      current = '';
    } else current += ch;
  }
  parts.push(current);
  const names = parts.map((p) => p.trim()).filter(Boolean);
  if (closer === ']') return names.map((p) => p.match(/^['"]([^'"]+)['"]$/)?.[1]).filter((n): n is string => !!n);
  return names
    .map((p) => p.match(/^(?:'([^']+)'|"([^"]+)"|([A-Za-z_$][\w$-]*))\s*:/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => m[1] ?? m[2] ?? m[3]);
}
