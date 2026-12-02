import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSignedFileUrl,
  normalizeAssetUrls,
  refreshAssetUrls,
  stableFileUrl,
  verifyFileSignature
} from './fileUrls';

const FILE = 'file-abc123';
const CLINIC = 'clinica-principal';

function paramsFrom(url: string): { expires: number; sig: string } {
  const parsed = new URL(url, 'http://localhost');
  return {
    expires: Number(parsed.searchParams.get('expires')),
    sig: parsed.searchParams.get('sig') || ''
  };
}

test('la URL firmada contiene clinic, expires y sig', () => {
  const url = buildSignedFileUrl(FILE, CLINIC);
  const parsed = new URL(url, 'http://localhost');
  assert.equal(parsed.pathname, `/api/files/${FILE}`);
  assert.equal(parsed.searchParams.get('clinic'), CLINIC);
  assert.ok(Number(parsed.searchParams.get('expires')) > Date.now());
  assert.ok((parsed.searchParams.get('sig') || '').length > 10);
});

test('una firma válida se verifica y una manipulada se rechaza', () => {
  const { expires, sig } = paramsFrom(buildSignedFileUrl(FILE, CLINIC));
  assert.equal(verifyFileSignature(FILE, CLINIC, expires, sig), true);
  assert.equal(verifyFileSignature(FILE, CLINIC, expires, `${sig}x`), false);
  assert.equal(verifyFileSignature('otro-archivo', CLINIC, expires, sig), false);
  assert.equal(verifyFileSignature(FILE, 'otra-clinica', expires, sig), false);
});

test('una firma expirada no es válida', () => {
  const past = Date.now() - 1000;
  const url = buildSignedFileUrl(FILE, CLINIC);
  const sig = paramsFrom(url).sig;
  assert.equal(verifyFileSignature(FILE, CLINIC, past, sig), false);
});

test('normalizeAssetUrls deja una referencia estable sin firma', () => {
  const signed = buildSignedFileUrl(FILE, CLINIC);
  const record = {
    id: 'img-1',
    url: signed,
    nested: { signatures: [signed] },
    note: 'texto normal'
  };
  const normalized = normalizeAssetUrls(record);
  assert.equal(normalized.url, stableFileUrl(FILE, CLINIC));
  assert.equal(normalized.nested.signatures[0], stableFileUrl(FILE, CLINIC));
  assert.equal(normalized.note, 'texto normal');
});

test('refreshAssetUrls re-firma solo lo que no tiene firma vigente', () => {
  const stable = stableFileUrl(FILE, CLINIC);
  const refreshed = refreshAssetUrls({ url: stable });
  assert.match(refreshed.url, /expires=/);
  assert.match(refreshed.url, /sig=/);

  const alreadySigned = buildSignedFileUrl(FILE, CLINIC);
  const unchanged = refreshAssetUrls({ url: alreadySigned });
  assert.equal(unchanged.url, alreadySigned);
});

test('los valores que no son URLs de archivo no se alteran', () => {
  const input = { url: 'https://example.com/foto.jpg', id: 'x' };
  assert.deepEqual(normalizeAssetUrls(input), input);
});
