import { describe, it, expect } from 'vitest';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_KIOSK_APP_IDS } from './capabilities';
import { SKIN_COVERAGE } from './skin-coverage';

const appsDir = fileURLToPath(new URL('../apps', import.meta.url));

describe('skin coverage', () => {
  it('lists exactly the apps that have a Fields renderer', () => {
    const drawn = readdirSync(appsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .filter((d) => readdirSync(join(appsDir, d.name)).some((f) => /^Fields\w*\.tsx$/.test(f)))
      .map((d) => d.name)
      .sort();
    expect([...SKIN_COVERAGE.fields].sort()).toEqual(drawn);
  });

  it('names only registered app ids', () => {
    for (const ids of Object.values(SKIN_COVERAGE)) {
      for (const id of ids) expect(ALL_KIOSK_APP_IDS).toContain(id);
    }
  });
});
