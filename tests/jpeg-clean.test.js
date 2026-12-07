// tests/jpeg-clean.test.js
//
// js/jpeg-clean.js (2026-12-07, «Примерить на фото», the owner: the photo goes without anything
// that tells where it was taken). A JPEG the client attaches goes without its Exif (GPS, camera,
// time), XMP, IPTC, comments and the extra pictures phones append after the main one; the picture
// itself (every byte from the first scan to its end) stays as it was, and a turned photo stays turned.
const test = require('node:test');
const assert = require('node:assert/strict');
const JpegClean = require('../js/jpeg-clean.js');

const bytes = (...parts) => Uint8Array.from(parts.flatMap(p => (typeof p === 'string' ? [...Buffer.from(p, 'latin1')] : Array.from(p))));
const seg = (marker, payload) => { const p = bytes(payload); return [0xff, marker, (p.length + 2) >> 8, (p.length + 2) & 255, ...p]; };
// Exif: "Exif\0\0" + a big-endian TIFF with IFD0 = { Orientation, GPS IFD pointer } and a GPS text after it.
function exif(orientation) {
  const tiff = [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 2,
    0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0,
    0x88, 0x25, 0, 4, 0, 0, 0, 1, 0, 0, 0, 38,
    0, 0, 0, 0];
  return bytes('Exif\0\0', tiff, 'GPS 55.7558N 37.6173E');
}
const SCAN = [0x12, 0xff, 0x00, 0x34, 0xff, 0xd3, 0x56];   // entropy data with a stuffed FF and a restart marker
function fixture({ orientation = 6, trailing = true } = {}) {
  return bytes([0xff, 0xd8],
    seg(0xe0, bytes('JFIF\0', [1, 1, 0, 0, 1, 0, 1, 0, 0])),
    seg(0xe1, exif(orientation)),
    seg(0xe1, bytes('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>GPSLatitude</x:xmpmeta>')),
    seg(0xe2, bytes('ICC_PROFILE\0', [1, 1, 9, 9])),
    seg(0xe2, bytes('MPF\0', [1, 2, 3])),
    seg(0xed, bytes('Photoshop 3.0\0 city: Moscow')),
    seg(0xfe, bytes('a comment')),
    seg(0xdb, bytes([0, 1, 2, 3])),
    seg(0xda, bytes([1, 1, 0, 0, 63, 0])), SCAN, [0xff, 0xd9],
    trailing ? bytes([0xff, 0xd8], seg(0xe1, exif(1)), [0xff, 0xd9]) : []);
}
const ascii = u8 => Buffer.from(u8).toString('latin1');
function segmentsOf(u8) {
  const out = [];
  let i = 2;
  while (i < u8.length && u8[i] === 0xff && u8[i + 1] !== 0xda) {
    const len = (u8[i + 2] << 8) | u8[i + 3];
    out.push({ marker: u8[i + 1], payload: u8.subarray(i + 4, i + 2 + len) });
    i += 2 + len;
  }
  return out;
}
function orientationOf(u8) {
  const app1 = segmentsOf(u8).find(s => s.marker === 0xe1 && ascii(s.payload.subarray(0, 6)) === 'Exif\0\0');
  if (!app1) return 1;
  const t = app1.payload.subarray(6);
  const le = t[0] === 0x49;
  const u16 = o => (le ? t[o] | (t[o + 1] << 8) : (t[o] << 8) | t[o + 1]);
  const u32 = o => (le ? (t[o] | (t[o + 1] << 8) | (t[o + 2] << 16)) + t[o + 3] * 0x1000000 : t[o] * 0x1000000 + ((t[o + 1] << 16) | (t[o + 2] << 8) | t[o + 3]));
  const ifd = u32(4);
  for (let k = 0; k < u16(ifd); k++) {
    const e = ifd + 2 + 12 * k;
    if (u16(e) === 0x0112) return u16(e + 8);
  }
  return 1;
}
const fromScan = u8 => { const s = ascii(u8); const i = s.indexOf('\xff\xda'); return s.slice(i); };

test('GPS and every other hidden record go; the picture stays byte for byte; a turned photo stays turned', () => {
  const src = fixture({ orientation: 6 });
  const out = new Uint8Array(JpegClean.strip(src.buffer));
  const text = ascii(out);
  ['GPS', 'xmpmeta', 'Photoshop', 'Moscow', 'a comment', 'MPF'].forEach(w => assert.equal(text.indexOf(w), -1, w));
  assert.equal(orientationOf(out), 6);
  assert.equal(fromScan(out), ascii(bytes(seg(0xda, bytes([1, 1, 0, 0, 63, 0])), SCAN, [0xff, 0xd9])), 'the picture as it was, and nothing after its end');
  const kept = segmentsOf(out).map(s => s.marker);
  assert.deepEqual(kept, [0xe0, 0xe1, 0xe2, 0xdb], 'JFIF, the orientation alone, the colour profile, the tables');
});

test('a photo the right way up keeps no Exif at all', () => {
  const out = new Uint8Array(JpegClean.strip(fixture({ orientation: 1, trailing: false }).buffer));
  assert.ok(!segmentsOf(out).some(s => s.marker === 0xe1));
  assert.equal(orientationOf(out), 1);
});

test('not a JPEG, or a broken one, is sent as it is', () => {
  const pdf = bytes('%PDF-1.7 plan').buffer;
  assert.equal(JpegClean.strip(pdf), pdf);
  const broken = bytes([0xff, 0xd8, 0xff, 0xe1, 0x40, 0x00, 1, 2]).buffer;   // a segment longer than the file
  assert.equal(JpegClean.strip(broken), broken);
  assert.equal(JpegClean.isJpeg(bytes([0xff, 0xd8, 0xff]).buffer), true);
  assert.equal(JpegClean.isJpeg(pdf), false);
});
