import { expect, it } from 'vitest';
import { BASE_URL_OK } from '../../shared/base-url.js';
import { baseUrlCases } from './fixtures/baseUrlCases.js';

// @promise OVD-S1
it('provider endpoint normalize: the result is https://orchard-api/V1', () => {
  const raw = 'HTTPS://Orchard-API/V1';
  const expected = { ok: true, url: 'https://orchard-api/V1' };
  expect(baseUrlCases.find((row) => row.raw === raw)?.expect).toEqual(expected);
  expect(BASE_URL_OK(raw)).toEqual(expected);
});

// @promise OVD-S2
it('provider endpoint local: the result is http://[::1]:8642/v1', () => {
  const raw = 'http://[::1]:8642/v1';
  const expected = { ok: true, url: 'http://[::1]:8642/v1' };
  expect(baseUrlCases.find((row) => row.raw === raw)?.expect).toEqual(expected);
  expect(BASE_URL_OK(raw)).toEqual(expected);
});

// @promise OVD-S3
it('provider endpoint insecure: the refusal is base-url-insecure', () => {
  const raw = 'http://127.0.0.2/v1';
  const expected = { ok: false, reason: 'base-url-insecure' };
  expect(baseUrlCases.find((row) => row.raw === raw)?.expect).toEqual(expected);
  expect(BASE_URL_OK(raw)).toEqual(expected);
});

// @promise OVD-S4
it('provider endpoint credentials: the refusal is base-url-credentials', () => {
  const raw = 'http://user:pass@orchard-api/v1';
  const expected = { ok: false, reason: 'base-url-credentials' };
  expect(baseUrlCases.find((row) => row.raw === raw)?.expect).toEqual(expected);
  expect(BASE_URL_OK(raw)).toEqual(expected);
});

// @promise OVD-S5
it('provider endpoint query: the refusal is base-url-query', () => {
  const raw = 'https://orchard-api/v1?';
  const expected = { ok: false, reason: 'base-url-query' };
  expect(baseUrlCases.find((row) => row.raw === raw)?.expect).toEqual(expected);
  expect(BASE_URL_OK(raw)).toEqual(expected);
});

// @promise OVD-S6
it('provider endpoint fragment: the refusal is base-url-fragment', () => {
  const raw = 'https://orchard-api/v1#';
  const expected = { ok: false, reason: 'base-url-fragment' };
  expect(baseUrlCases.find((row) => row.raw === raw)?.expect).toEqual(expected);
  expect(BASE_URL_OK(raw)).toEqual(expected);
});

// @promise OVD-S7
it('provider endpoint invalid: the refusal is base-url-unparseable', () => {
  const raw = 'orchard-api';
  const expected = { ok: false, reason: 'base-url-unparseable' };
  expect(baseUrlCases.find((row) => row.raw === raw)?.expect).toEqual(expected);
  expect(BASE_URL_OK(raw)).toEqual(expected);
});
