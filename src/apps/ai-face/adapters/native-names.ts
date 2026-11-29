// Reads the names a vendored AI-Avatars page declares in one literal, so a
// test can hold an adapter's mapping table to the page's own vocabulary:
// `const <name> = { key: ..., 'quoted-key': ... }` gives the keys,
// `const <name> = ['a', "b"]` gives the strings.
export function nativeNames(js: string, listName: string): string[] {
  const start = js.search(new RegExp(`(?:const|let|var)\\s+${listName}\\s*=\\s*[\\[{]`));
  if (start < 0) return [];
  const open = js.indexOf(js.slice(start).match(/[[{]/)![0], start);
  const close = js.indexOf(js[open] === '{' ? '}' : ']', open);
  const body = js.slice(open + 1, close);
  if (js[open] === '[') return [...body.matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
  return [...body.matchAll(/(?:^|,)\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z_$][\w$-]*))\s*:/g)].map((m) => m[1] ?? m[2] ?? m[3]);
}
