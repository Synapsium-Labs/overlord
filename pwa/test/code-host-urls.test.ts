// The code host's two addresses beside `pullUrl`: a repository slug split once, and a commit page built from a hash.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { COMMIT_SHA_SOURCE, commitUrl, pullUrl, repoSourceOf } from '../../shared/release-notes';

// M6: the 7 to 40 lowercase hex rule is written once, in shared/release-notes.ts; the splitter builds its hash pattern from it.
describe('COMMIT_SHA_SOURCE: the one commit hash rule', () => {
  it('is the rule commitUrl checks by', () => {
    const own = new RegExp(`^${COMMIT_SHA_SOURCE}$`);
    for (const sha of ['b00b4ab', 'a'.repeat(40)]) { expect(own.test(sha)).toBe(true); expect(commitUrl({ owner: 'owner-a', repo: 'repo-a' }, sha)).not.toBeNull(); }
    for (const sha of ['abc12', 'a'.repeat(41), 'B00B4AB']) { expect(own.test(sha)).toBe(false); expect(commitUrl({ owner: 'owner-a', repo: 'repo-a' }, sha)).toBeNull(); }
  });
  it('the splitter holds no copy of the rule', () => {
    const src = readFileSync(path.join(import.meta.dirname, '..', 'src', 'ledgers', 'ledgerLinks.ts'), 'utf8');
    expect(src).not.toContain('{7,40}');
    expect(src).toContain('COMMIT_SHA_SOURCE');
  });
});

describe('repoSourceOf', () => {
  it('splits owner/repo once', () => {
    expect(repoSourceOf('owner-a/repo-a')).toEqual({ owner: 'owner-a', repo: 'repo-a' });
  });
  it.each([[null], [''], ['repo-a'], ['a/b/c'], ['/repo-a'], ['owner-a/'], ['owner-a/..'], ['../repo-a'], ['owner a/repo-a']])(
    'refuses %j',
    (slug) => {
      expect(repoSourceOf(slug as string | null)).toBeNull();
    },
  );
});

describe('commitUrl', () => {
  const source = { owner: 'owner-a', repo: 'repo-a' };
  it('builds the commit page for 7 to 40 lowercase hex', () => {
    expect(commitUrl(source, 'b00b4ab4a0')).toBe('https://github.com/owner-a/repo-a/commit/b00b4ab4a0');
    expect(commitUrl(source, 'b00b4ab')).toBe('https://github.com/owner-a/repo-a/commit/b00b4ab');
    expect(commitUrl(source, 'a'.repeat(40))).toBe(`https://github.com/owner-a/repo-a/commit/${'a'.repeat(40)}`);
  });
  it.each([['B00B4AB'], ['abc12'], ['a'.repeat(41)], ['b00b4ab4a0x'], ['']])('refuses the hash %j', (sha) => {
    expect(commitUrl(source, sha)).toBeNull();
  });
  it('is null without a usable source', () => {
    expect(commitUrl(null, 'b00b4ab4a0')).toBeNull();
    expect(commitUrl(undefined, 'b00b4ab4a0')).toBeNull();
    expect(commitUrl({ owner: '..', repo: 'repo-a' }, 'b00b4ab4a0')).toBeNull();
  });
});

describe('pullUrl with repoSourceOf', () => {
  it('builds the pull page from a slug', () => {
    expect(pullUrl(repoSourceOf('owner-a/repo-a'), 12)).toBe('https://github.com/owner-a/repo-a/pull/12');
  });
});
