import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('MiaoBooks header uses its dedicated mascot and packaged WebP', () => {
  const header = readFileSync(new URL('../src/components/MainSectionHeader.tsx', import.meta.url), 'utf8');
  const library = readFileSync(new URL('../src/components/MiaoBooksLibrary.tsx', import.meta.url), 'utf8');
  const icon = readFileSync(new URL('../public/miaoicons/libri.webp', import.meta.url));
  assert.match(header, /MiaoBooks:\s*'libri'/);
  assert.match(library, /<MainSectionHeader\s+title="MiaoBooks"/);
  assert.equal(icon.toString('ascii', 0, 4), 'RIFF');
  assert.equal(icon.toString('ascii', 8, 12), 'WEBP');
});
