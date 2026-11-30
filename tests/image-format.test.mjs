import assert from "node:assert/strict";
import test from "node:test";
import {
  isHeicHeader,
  looksHeicByName,
  photoAccept,
} from "../src/lib/image-format.ts";

const header = (brand) =>
  new Uint8Array([0, 0, 0, 24, ...Buffer.from("ftyp"), ...Buffer.from(brand)]);

test("HEIC photos are recognised by their bytes, whatever the browser says", () => {
  for (const brand of ["heic", "heix", "mif1", "msf1", "hevc"])
    assert.equal(isHeicHeader(header(brand)), true, brand);
  // Other ISO-BMFF files (MP4 video, AVIF) and JPEGs are not HEIC.
  for (const brand of ["isom", "mp42", "avif"])
    assert.equal(isHeicHeader(header(brand)), false, brand);
  assert.equal(isHeicHeader(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), false);
  assert.equal(isHeicHeader(new Uint8Array(4)), false);
});

test("HEIC by type or name, and pickers that offer it", () => {
  assert.ok(looksHeicByName({ name: "IMG_0001.HEIC", type: "" }));
  assert.ok(looksHeicByName({ name: "foto", type: "image/heif" }));
  assert.ok(looksHeicByName({ name: "foto", type: "image/heic-sequence" }));
  assert.ok(!looksHeicByName({ name: "foto.jpg", type: "image/jpeg" }));
  assert.match(photoAccept, /\.heic/);
  assert.match(photoAccept, /image\/\*/);
});
