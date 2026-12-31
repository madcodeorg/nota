import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { AfFiNeIcon as legacyLitIcon } from '@blocksuite/icons/lit';
import { AfFiNeIcon as LegacyReactIcon } from '@blocksuite/icons/rc';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

await test('legacy document icons render the Nota glyph in both renderers', () => {
  const fixture = readFileSync(
    new URL('../../tests/fixtures/nota.svg', import.meta.url),
    'utf8'
  );
  const glyph = fixture.match(/ d="([^"]+)"/)?.[1];
  assert.ok(glyph);

  const react = renderToStaticMarkup(createElement(LegacyReactIcon));
  const lit = legacyLitIcon().strings.join('');
  for (const icon of [react, lit]) {
    assert.ok(icon.includes(`d="${glyph}"`));
  }
});
