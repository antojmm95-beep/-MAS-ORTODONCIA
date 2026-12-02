import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQrDataUrl, buildQrSvg } from './qrCode';

test('buildQrSvg genera un SVG local con la matriz del QR', () => {
  const svg = buildQrSvg('SENIAT|FACT:00000001', { width: 160, margin: 1 });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /<rect/);
  assert.ok(svg.length > 1000);
  assert.doesNotMatch(svg, /api\.qrserver|https:\/\/api\./);
});

test('buildQrDataUrl devuelve un data URI embebible sin peticiones de red', () => {
  const dataUrl = buildQrDataUrl('https://corona.app/?historia_qr=pat-10', { width: 80 });
  assert.ok(dataUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.ok(dataUrl.includes('%3Csvg'));
});

test('contenidos distintos producen códigos distintos y el vacío se rechaza', () => {
  assert.notEqual(buildQrSvg('A'), buildQrSvg('B'));
  assert.throws(() => buildQrSvg('   '), /vacío/);
});
