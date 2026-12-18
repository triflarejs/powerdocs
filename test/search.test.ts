import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'rstack/test';

import { scanContent } from '../src/core/content.ts';
import { buildSearchIndex } from '../src/core/search.ts';
import { dispose, makeSite } from './helpers.ts';

test('the search index covers built pages and leaves code blocks out', async (t) => {
  const root = await makeSite({
    'docs/guide/install.md': [
      '---',
      'title: Install',
      'description: Add it to a project.',
      '---',
      '# Install',
      '',
      'Run the `powerdocs` command.',
      '',
      '| Key | Meaning |',
      '| --- | --- |',
      '| dir | Content folder |',
      '',
      '## Requirements',
      '',
      '~~~bash',
      'npm install secret-code',
      '~~~',
      '',
      '##### Too deep',
      '',
    ].join('\n'),
    'docs/draft.md': '---\ndraft: true\n---\n# Draft\n',
  });
  t.onTestFinished(() => dispose(root));

  const pages = await scanContent(join(root, 'docs'));
  const index = buildSearchIndex(pages);

  assert.equal(index.length, 1);
  assert.equal(index[0].slug, '/guide/install');
  assert.equal(index[0].description, 'Add it to a project.');
  assert.match(index[0].text, /Run the powerdocs command/);
  assert.doesNotMatch(index[0].text, /secret-code/);
  // GFM tables are parsed, so their cells are prose and the pipes are gone.
  assert.match(index[0].text, /dir Content folder/);
  assert.doesNotMatch(index[0].text, /\|/);
  assert.doesNotMatch(index[0].text, /--- ---/);
  assert.deepEqual(index[0].headings, [{ depth: 2, id: 'requirements', text: 'Requirements' }]);
});
