// Renders every raster app icon from one drawing. Run: node scripts/generate-icons.mjs
// The same geometry is drawn in components/brand-logo.tsx, ios/Shared/BrandMark.swift
// and android/app/src/main/res/drawable/ic_{launcher_foreground,notification}.xml.
import { writeFile } from "node:fs/promises";
import sharp from "sharp";

const mark = (dot) =>
  `<g fill="#fff"><rect x="146" y="136" width="224" height="60" rx="30"/><rect x="146" y="226" width="152" height="60" rx="30"/><circle cx="176" cy="346" r="34" fill="${dot}"/></g>`;

/** `scale` sizes the mark around the centre; 1.2 stays inside the maskable safe zone. */
const icon = ({ radius = 0, scale = 1.2 } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#0a84ee"/><stop offset="1" stop-color="#0262b8"/></linearGradient></defs><rect width="512" height="512" rx="${radius}" fill="url(#g)"/><g transform="translate(256 256) scale(${scale}) translate(-258 -258)">${mark("#8fcdff")}</g></svg>`;

const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="116 116 284 284">${mark("#fff")}</svg>`;

const png = (svg, size) => sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png();

function ico(images) {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const at = 6 + i * 16;
    header.writeUInt8(size % 256, at);
    header.writeUInt8(size % 256, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((image) => image.data)]);
}

const rounded = icon({ radius: 112 });
const square = icon();
const favicon = icon({ radius: 112, scale: 1.4 });

for (const size of [192, 512]) {
  await png(rounded, size).toFile(`public/icons/icon-${size}.png`);
  await png(square, size).toFile(`public/icons/icon-maskable-${size}.png`);
}
await png(badge, 96).toFile("public/icons/badge-96.png");
await png(square, 180).removeAlpha().toFile("app/apple-icon.png");
await png(square, 1024)
  .removeAlpha()
  .toFile("ios/Feedwise/Resources/Assets.xcassets/AppIcon.appiconset/AppIcon.png");
await writeFile(
  "app/favicon.ico",
  ico(
    await Promise.all(
      [16, 32, 48, 256].map(async (size) => ({ size, data: await png(favicon, size).toBuffer() })),
    ),
  ),
);
