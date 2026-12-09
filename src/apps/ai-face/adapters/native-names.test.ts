import { describe, it, expect } from 'vitest';
import { nativeNames } from './native-names';

describe('nativeNames', () => {
  it('reads the keys of an object literal, quoted or bare', () => {
    const js = "const x=1;\n  const activities = {\n idle:'Idle', 'needs-input':'Needs input', sleeping:'Sleeping'\n };";
    expect(nativeNames(js, 'activities')).toEqual(['idle', 'needs-input', 'sleeping']);
  });

  it('reads only the top-level keys when values are nested objects', () => {
    const js = "const emotions={ calm:{...neutral}, happy:{...neutral,smile:.17,eyes:.64}, 'needs-x':{a:{b:1}} };";
    expect(nativeNames(js, 'emotions')).toEqual(['calm', 'happy', 'needs-x']);
  });

  it('reads the strings of an array literal', () => {
    expect(nativeNames("const modes=['idle','thinking', \"talking\"];", 'modes')).toEqual(['idle', 'thinking', 'talking']);
  });

  it('returns an empty list when the name is not declared', () => {
    expect(nativeNames('const other = {a:1};', 'activities')).toEqual([]);
  });
});
