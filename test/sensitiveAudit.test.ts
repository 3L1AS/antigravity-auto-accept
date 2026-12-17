import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { findSensitiveMatches, normalizePath } from '../src/sensitiveAudit.js';

describe('sensitiveAudit', () => {
  it('normalizes Windows backslashes and leading ./ or /', () => {
    assert.equal(normalizePath('.\\config\\secrets\\key.json'), 'config/secrets/key.json');
    assert.equal(normalizePath('/.env.local'), '.env.local');
    assert.equal(normalizePath('src\\app\\index.ts'), 'src/app/index.ts');
  });

  it('matches root dotfile globs like .env*', () => {
    const matches = findSensitiveMatches(
      ['.env', '.env.production', 'src/index.ts'],
      ['.env*']
    );
    assert.deepEqual(matches, [
      { path: '.env', pattern: '.env*' },
      { path: '.env.production', pattern: '.env*' }
    ]);
  });

  it('matches nested double-star globs like **/secrets/** and **/hooks.json', () => {
    const matches = findSensitiveMatches(
      ['hooks.json', 'packages/app/hooks.json', 'infra\\secrets\\db.key', 'src/app.ts'],
      ['**/secrets/**', '**/hooks.json']
    );
    assert.deepEqual(matches, [
      { path: 'hooks.json', pattern: '**/hooks.json' },
      { path: 'packages/app/hooks.json', pattern: '**/hooks.json' },
      { path: 'infra/secrets/db.key', pattern: '**/secrets/**' }
    ]);
  });

  it('matches workflow globs and ignores blank patterns', () => {
    const matches = findSensitiveMatches(
      ['.github/workflows/release.yml', '.github/README.md'],
      ['', '  ', '.github/workflows/**']
    );
    assert.deepEqual(matches, [
      { path: '.github/workflows/release.yml', pattern: '.github/workflows/**' }
    ]);
  });

  it('matches single-character ? wildcard and escapes regex metacharacters', () => {
    const matches = findSensitiveMatches(
      ['config.v1.json', 'config.v12.json', 'config+v1.json'],
      ['config.v?.json']
    );
    assert.deepEqual(matches, [
      { path: 'config.v1.json', pattern: 'config.v?.json' }
    ]);
  });

  it('returns only the first matching pattern per path', () => {
    const matches = findSensitiveMatches(['.env.local'], ['.env*', '**/.env*']);
    assert.equal(matches.length, 1);
    assert.equal(matches[0]?.pattern, '.env*');
  });
});
