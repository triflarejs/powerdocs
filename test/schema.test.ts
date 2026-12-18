import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'rstack/test';

import { BROKEN_LINK_MODES, CONFIG_SECTIONS, DEFAULT_CONFIG, parseConfig, THEME_MODES } from '../src/core/config.ts';

interface SchemaNode {
  properties?: Record<string, SchemaNode>;
  enum?: unknown[];
  default?: unknown;
}

const SCHEMA = JSON.parse(
  readFileSync(join(resolve(import.meta.dirname, '..'), 'schema.json'), 'utf8'),
) as SchemaNode & { properties: Record<string, SchemaNode> };

function keys(value: Record<string, unknown>): string[] {
  return Object.keys(value).sort();
}

test('schema sections match the settings the loader accepts', () => {
  const topLevel = keys(SCHEMA.properties);
  assert.deepEqual(topLevel, ['$schema', ...keys(CONFIG_SECTIONS)].sort());

  for (const name of Object.keys(CONFIG_SECTIONS) as (keyof typeof CONFIG_SECTIONS)[]) {
    const section = SCHEMA.properties[name];
    assert.ok(section?.properties, `schema has no ${name} section`);
    assert.deepEqual(keys(section.properties), [...CONFIG_SECTIONS[name]].sort());
  }
});

test('schema enums and defaults match the loader', () => {
  assert.deepEqual(SCHEMA.properties.theme.properties?.mode.enum, THEME_MODES);
  assert.deepEqual(SCHEMA.properties.check.properties?.brokenLinks.enum, BROKEN_LINK_MODES);

  for (const [name, settings] of Object.entries(DEFAULT_CONFIG)) {
    const section = SCHEMA.properties[name];
    for (const [key, fallback] of Object.entries(settings as Record<string, unknown>)) {
      assert.deepEqual(section.properties?.[key].default, fallback, `${name}.${key} default differs from the loader`);
    }
  }
});

test('every schema key is accepted by the loader', () => {
  const config = parseConfig(
    [
      '$schema: ./schema.json',
      'content:',
      '  dir: content',
      'output:',
      '  dir: public',
      '  basePath: /docs',
      'site:',
      '  url: https://example.com',
      '  nav:',
      '    - /',
      '    - title: Guides',
      '      items:',
      '        - /guide',
      '  editLink: https://example.com/edit/{path}',
      'theme:',
      '  mode: dark',
      'search:',
      '  enabled: false',
      'markdown:',
      '  codeTheme: github-dark',
      'check:',
      '  brokenLinks: warn',
      '',
    ].join('\n'),
  );

  assert.equal(config.content.dir, 'content');
  assert.equal(config.output.dir, 'public');
  assert.equal(config.output.basePath, '/docs');
  assert.equal(config.site.url, 'https://example.com');
  assert.deepEqual(config.site.nav, ['/', { title: 'Guides', items: ['/guide'] }]);
  assert.equal(config.site.editLink, 'https://example.com/edit/{path}');
  assert.equal(config.theme.mode, 'dark');
  assert.equal(config.search.enabled, false);
  assert.equal(config.markdown.codeTheme, 'github-dark');
  assert.equal(config.check.brokenLinks, 'warn');
});
