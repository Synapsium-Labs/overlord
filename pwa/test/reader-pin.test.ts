// W8a: the shared Markdown library is pinned exactly (rich-docs spec M8.12, pin half; A21).
// Reads files from disk only; nothing here imports the library.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const LIB = '@synapsium-labs/pinax-lib';
const readJson = (rel: string): any => JSON.parse(readFileSync(path.join(root, rel), 'utf8'));

describe('W8a: the shared Markdown library is pinned exactly (M8.12, pin half)', () => {
  it('pwa/package.json pins @synapsium-labs/pinax-lib at exactly 1.3.0', () => {
    const pkg = readJson('package.json');
    expect(pkg.dependencies[LIB]).toBe('1.3.0');
    expect(pkg.devDependencies?.[LIB]).toBeUndefined();
  });

  it('the lock root and its node_modules entry carry 1.3.0 with a sha512 integrity', () => {
    const lock = readJson('package-lock.json');
    expect(lock.packages[''].dependencies[LIB]).toBe('1.3.0');
    const entry = lock.packages[`node_modules/${LIB}`];
    expect(entry.version).toBe('1.3.0');
    expect(entry.integrity).toMatch(/^sha512-[A-Za-z0-9+/]+=*$/);
    expect(entry.resolved.startsWith(`https://registry.npmjs.org/${LIB}/-/pinax-lib-1.3.0.tgz`)).toBe(true);
  });

  it('the installed package reports version 1.3.0', () => {
    expect(readJson(`node_modules/${LIB}/package.json`).version).toBe('1.3.0');
  });

  it('the installed assets manifest is 1.3.0 with bridge protocol 1', () => {
    const m = readJson(`node_modules/${LIB}/assets/assets.json`);
    expect(m.manifest).toBe(1);
    expect(m.package).toBe(LIB);
    expect(m.version).toBe('1.3.0');
    expect(m.bridgeProtocol).toBe(1);
  });

  it('the installed assets manifest records the eight hashes 1.3.0 moved and keeps the ones it did not move', () => {
    const m = readJson(`node_modules/${LIB}/assets/assets.json`);
    const sha = (p: string): string | undefined => m.files.find((f: { path: string; sha256: string }) => f.path === p)?.sha256;
    // Moved by 1.3.0, each as the library's changelog names it.
    expect(sha('frame/bootstrap.js')).toBe('b86cda3d38f60d71aabc03d7df2bd04f630d91e60d989cb77ef8898069fd1add');
    expect(sha('frame/enhance.js')).toBe('19d302f59d7d6f702c46e06793cafe99720dce49deae6b1fabeb27c1f40db725');
    expect(sha('frame/enhance-classic.js')).toBe('70510d9f98c25ed2d0696bbd4f77b1457ffb3042739250f8740be02989ea0166');
    expect(sha('frame/enhance-editorial.js')).toBe('087251501abb40c0f48678aa6c33483c4a33fbf1903191e8f0db32f583d84d9a');
    expect(sha('frame/enhance-guided.js')).toBe('826dfd8d68c31fe45844662dbb0a57000020ed698fcc3feaf17ffc0cc44b3d7d');
    expect(sha('frame/enhance-review.js')).toBe('a074c43386cda743b46465c21f0ab26d0966e0f00a73cf6baf7745f2bad78a43');
    expect(sha('frame/reader.css')).toBe('fa1c3ee079531db8e766f4c68cae8cc1d8936c075a89e2c951fc2833543b1be4');
    expect(sha('reader.css')).toBe('8bd9af187b3dac71fc191dd51d8e294642693cc3276539c4f90f4680c170aa51');
    // Kept from 1.2.0: the guard, the layout stylesheets, the print sheet, the faces and both Mermaid builds.
    expect(sha('frame/guard.js')).toBe('ff3c25da5703bc06d40ca0412b2e760c619a73a4153306f4d0f3b662bda65c4d');
    expect(sha('frame/layout-classic.css')).toBe('90de780c9e0f98fea4bb916357b1ce74a962e577027e1cb88f28e0470b7ea23c');
    expect(sha('frame/layout-editorial.css')).toBe('c15993de4b7d34298fe9287c25516e8254cc1ff70f5b4c9eca92f731b8835dda');
    expect(sha('frame/layout-guided.css')).toBe('9ceef0b3f36b5d9ec611767f20622d0edc7cf0a91f76be65e34f61dbb897304c');
    expect(sha('frame/layout-review.css')).toBe('920780aaeccf034223d33179d0f1a77fab74663d317825f75960b7920a7def68');
    expect(sha('print.css')).toBe('2ba6cfdc58eaf2e5bced8b767eb85fb3255bcd1c9a23ee1e62ee5add4bfb6113');
    expect(sha('fonts/source-sans-3-latin-wght-normal.woff2')).toBe('7a19a7027e125257d310c6dbd78ae3a30b5ea1e3794d60b12bb28227a003bfda');
    expect(sha('fonts/source-sans-3-latin-wght-italic.woff2')).toBe('9a15dafc2c2b2414aaa9d6c30830d9aab4361329d8495b1574633603b994b411');
    expect(sha('fonts/source-serif-4-latin-opsz-normal.woff2')).toBe('f2ea9c12d2fe9bd3a9589b02ad2c0909da88f30938c91adc838c4f4098f9f9e0');
    expect(sha('fonts/source-serif-4-latin-opsz-italic.woff2')).toBe('96e6393209728ab93c334ae739af8a040cd2006c82e8614d6465a8084db88f89');
    expect(sha('mermaid/mermaid.frame.js')).toBe('7585b2055ba386b9acff71b9c8a0c40b36dec79c2106a4aa56048c8fe59832c3');
    expect(sha('mermaid/mermaid.mjs')).toBe('dfba66fc5c75e030c35bf16d5e7a62bbee7be5496cabec94ec93f85d626b38df');
  });

  it('the lock holds exactly one highlight.js, at 11.12.0', () => {
    const lock = readJson('package-lock.json');
    const keys = Object.keys(lock.packages).filter((k) => k.endsWith('node_modules/highlight.js'));
    expect(keys).toEqual(['node_modules/highlight.js']);
    expect(lock.packages['node_modules/highlight.js'].version).toBe('11.12.0');
  });
});
