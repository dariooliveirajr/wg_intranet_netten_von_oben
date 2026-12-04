// Entfernt Standortdaten aus Bildern, bevor sie das WLAN verlassen (ADR 0012).
// JPEG: GPS-Block im EXIF wird geleert, XMP und IPTC entfallen; die Ausrichtung (Orientation) bleibt,
// damit Handyfotos nicht gedreht erscheinen. PNG: eXIf-, tEXt-, iTXt- und zTXt-Chunks entfallen.
// WebP: EXIF- und XMP-Chunks entfallen. GIF trägt keine Standortdaten.

const GPS_TAG = 0x8825;
const TYP_GROESSE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

/** Leert im TIFF-Block (Inhalt des EXIF-Segments ab "II"/"MM") den GPS-IFD. Ändert `tiff` an Ort und Stelle. */
function gpsLeeren(tiff) {
  if (tiff.length < 8) return;
  const le = tiff.toString('latin1', 0, 2) === 'II';
  if (!le && tiff.toString('latin1', 0, 2) !== 'MM') return;
  const u16 = (o) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  const ifd0 = u32(4);
  if (ifd0 + 2 > tiff.length) return;
  const n = u16(ifd0);
  for (let i = 0; i < n; i++) {
    const e = ifd0 + 2 + i * 12;
    if (e + 12 > tiff.length) return;
    if (u16(e) !== GPS_TAG) continue;
    const gps = u32(e + 8);
    if (gps + 2 > tiff.length) return;
    const m = u16(gps);
    for (let j = 0; j < m; j++) {
      const g = gps + 2 + j * 12;
      if (g + 12 > tiff.length) break;
      const groesse = (TYP_GROESSE[u16(g + 2)] || 1) * u32(g + 4);
      if (groesse > 4) {
        const ziel = u32(g + 8);
        if (ziel < tiff.length) tiff.fill(0, ziel, Math.min(tiff.length, ziel + groesse));
      }
    }
    // Einträge nullen und Anzahl auf 0: der GPS-IFD ist danach leer, die Datei bleibt gültig.
    tiff.fill(0, gps, Math.min(tiff.length, gps + 2 + m * 12 + 4));
  }
}

function jpeg(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const teile = [buf.subarray(0, 2)];
  let o = 2;
  while (o + 4 <= buf.length) {
    if (buf[o] !== 0xff) break;
    const marker = buf[o + 1];
    if (marker === 0xda || marker === 0xd9) break; // Bilddaten beginnen: Rest unverändert übernehmen
    const laenge = buf.readUInt16BE(o + 2);
    const ende = o + 2 + laenge;
    if (ende > buf.length) break;
    const segment = Buffer.from(buf.subarray(o, ende));
    const kopf = segment.toString('latin1', 4, 33);
    if (marker === 0xe1 && kopf.startsWith('Exif\0\0')) {
      gpsLeeren(segment.subarray(10));
      teile.push(segment);
    } else if ((marker === 0xe1 && kopf.startsWith('http://ns.adobe.com/')) || marker === 0xed) {
      // XMP (kann GPS enthalten) und IPTC/Photoshop (Ort, Personen) entfallen.
    } else {
      teile.push(segment);
    }
    o = ende;
  }
  teile.push(buf.subarray(o));
  return Buffer.concat(teile);
}

function png(buf) {
  const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIG)) return buf;
  const teile = [SIG];
  let o = 8;
  while (o + 12 <= buf.length) {
    const laenge = buf.readUInt32BE(o);
    const typ = buf.toString('latin1', o + 4, o + 8);
    const ende = o + 12 + laenge;
    if (ende > buf.length) break; // kaputter Rest: unverändert anhängen
    if (!['eXIf', 'tEXt', 'iTXt', 'zTXt'].includes(typ)) teile.push(buf.subarray(o, ende));
    o = ende;
  }
  teile.push(buf.subarray(o));
  return Buffer.concat(teile);
}

function webp(buf) {
  if (buf.length < 12 || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') return buf;
  const teile = [];
  let o = 12;
  while (o + 8 <= buf.length) {
    const typ = buf.toString('latin1', o, o + 4);
    const laenge = buf.readUInt32LE(o + 4);
    const ende = o + 8 + laenge + (laenge % 2);
    if (ende > buf.length) return buf;
    if (typ === 'VP8X') {
      const c = Buffer.from(buf.subarray(o, ende));
      c[8] &= ~(0x08 | 0x04); // Flags für EXIF und XMP löschen
      teile.push(c);
    } else if (typ !== 'EXIF' && typ !== 'XMP ') {
      teile.push(buf.subarray(o, ende));
    }
    o = ende;
  }
  const rumpf = Buffer.concat(teile);
  const kopf = Buffer.alloc(12);
  kopf.write('RIFF', 0, 'latin1');
  kopf.writeUInt32LE(rumpf.length + 4, 4);
  kopf.write('WEBP', 8, 'latin1');
  return Buffer.concat([kopf, rumpf]);
}

/** Liefert eine Kopie des Bildes ohne Standort- und Textmetadaten; unbekannte Formate unverändert. */
export function ohneStandort(buf) {
  try {
    return webp(png(jpeg(Buffer.from(buf))));
  } catch {
    return buf;
  }
}
