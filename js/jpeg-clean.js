// js/jpeg-clean.js
//
// A JPEG without what it hides (2026-12-07, «Примерить на фото», the owner: a photo of the client's room
// must not tell where it was taken). Phones write into the file the place (GPS), the time, the camera,
// sometimes the owner's name, in Exif / XMP / IPTC records, and some append more pictures after the main
// one (a depth map, a thumbnail -- each with its own Exif). strip() keeps the picture byte for byte (no
// re-encoding: a drawing stays as sharp) and only drops those records:
//   kept:    APP0 (JFIF), APP2 ICC_PROFILE (colours), APP14 (Adobe: how to read the colours), the tables,
//            every scan up to the picture's end (EOI);
//   dropped: APP1 (Exif, XMP), APP2 MPF, APP3-APP13, APP15, comments, anything after EOI;
//   added:   a tiny Exif with the orientation alone when the photo was turned (6, 8...), so it does not
//            lie on its side.
// Anything that is not a JPEG, or does not read as one to its end, is returned as it came.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.JpegClean = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {

  const isJpeg = buffer => {
    const u8 = new Uint8Array(buffer, 0, Math.min(3, buffer.byteLength));
    return u8.length === 3 && u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff;
  };
  const ascii = (u8, from, n) => String.fromCharCode.apply(null, u8.subarray(from, from + n));

  // Orientation (tag 0x0112) from an Exif payload ("Exif\0\0" + TIFF); 1 when there is none.
  function orientationIn(p) {
    if (p.length < 14 || ascii(p, 0, 6) !== 'Exif\0\0') return 1;
    const t = p.subarray(6);
    const le = t[0] === 0x49 && t[1] === 0x49;
    if (!le && !(t[0] === 0x4d && t[1] === 0x4d)) return 1;
    const u16 = o => (le ? t[o] | (t[o + 1] << 8) : (t[o] << 8) | t[o + 1]);
    const u32 = o => (le ? (t[o] | (t[o + 1] << 8) | (t[o + 2] << 16)) + t[o + 3] * 0x1000000
      : t[o] * 0x1000000 + ((t[o + 1] << 16) | (t[o + 2] << 8) | t[o + 3]));
    const ifd = u32(4);
    if (ifd + 2 > t.length) return 1;
    const n = u16(ifd);
    for (let k = 0; k < n; k++) {
      const e = ifd + 2 + 12 * k;
      if (e + 12 > t.length) break;
      if (u16(e) === 0x0112) { const v = u16(e + 8); return v >= 1 && v <= 8 ? v : 1; }
    }
    return 1;
  }

  // APP1: "Exif\0\0", a big-endian TIFF with one IFD holding Orientation alone.
  function orientationSegment(value) {
    return Uint8Array.from([0xff, 0xe1, 0, 34,
      0x45, 0x78, 0x69, 0x66, 0, 0,
      0x4d, 0x4d, 0, 42, 0, 0, 0, 8,
      0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, value, 0, 0,
      0, 0, 0, 0]);
  }

  const DROP = m => m === 0xe1 || (m >= 0xe3 && m <= 0xed) || m === 0xef || m === 0xfe;

  function strip(buffer) {
    if (!buffer || !isJpeg(buffer)) return buffer;
    const u8 = new Uint8Array(buffer);
    const keep = [u8.subarray(0, 2)];
    let orientation = 1;
    let i = 2;
    // the header: marker segments up to the first scan
    for (;;) {
      if (i + 4 > u8.length || u8[i] !== 0xff) return buffer;
      const m = u8[i + 1];
      if (m === 0xff) { i++; continue; }              // fill bytes
      const len = (u8[i + 2] << 8) | u8[i + 3];
      if (len < 2 || i + 2 + len > u8.length) return buffer;
      const payload = u8.subarray(i + 4, i + 2 + len);
      if (m === 0xda) break;
      if (m === 0xe1) orientation = Math.max(orientation === 1 ? 1 : orientation, orientationIn(payload));
      const mpf = m === 0xe2 && ascii(payload, 0, 4) === 'MPF\0';
      if (!DROP(m) && !mpf) keep.push(u8.subarray(i, i + 2 + len));
      i += 2 + len;
    }
    // the scans: everything up to the picture's own end (EOI), markers between scans included
    const scanStart = i;
    let end = -1;
    let j = i;
    while (j + 1 < u8.length) {
      if (u8[j] !== 0xff) { j++; continue; }
      const m = u8[j + 1];
      if (m === 0x00 || m === 0xff || (m >= 0xd0 && m <= 0xd7)) { j += m === 0xff ? 1 : 2; continue; }
      if (m === 0xd9) { end = j + 2; break; }
      if (j + 4 > u8.length) return buffer;
      const len = (u8[j + 2] << 8) | u8[j + 3];
      if (len < 2 || j + 2 + len > u8.length) return buffer;
      j += 2 + len;                                     // SOS, DHT, DQT, DRI between scans: their own length
    }
    if (end < 0) return buffer;
    // after SOI: APP0 first if there is one, then the orientation, then the rest
    const parts = [keep[0]];
    let rest = keep.slice(1);
    if (rest.length && rest[0][1] === 0xe0) { parts.push(rest[0]); rest = rest.slice(1); }
    if (orientation !== 1) parts.push(orientationSegment(orientation));
    parts.push(...rest, u8.subarray(scanStart, end));
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    parts.forEach(p => { out.set(p, o); o += p.length; });
    return out.buffer;
  }

  return { strip, isJpeg };
});
