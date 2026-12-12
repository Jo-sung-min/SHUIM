import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export async function writeAndroidLauncherIcons(sharp, storeIcon, res) {
  const drawable = path.join(res, "drawable-nodpi");
  await mkdir(drawable, { recursive: true });
  await writeFile(path.join(drawable, "sorow_mask.png"), storeIcon);

  // Android applies the user's theme through alpha. Keep the mask's eyes and mouth transparent.
  const alpha = await sharp(storeIcon).removeAlpha().greyscale()
    .linear(255 / (255 - 32), -32 * 255 / (255 - 32)).raw().toBuffer();
  const dimensions = { width: 512, height: 512 };
  await sharp({ create: { ...dimensions, channels: 3, background: "white" } })
    .joinChannel(alpha, { raw: { ...dimensions, channels: 1 } })
    .png({ compressionLevel: 9 }).toFile(path.join(drawable, "sorow_mask_monochrome.png"));

  const legacySizes = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
  for (const [density, size] of Object.entries(legacySizes)) {
    const directory = path.join(res, `mipmap-${density}`);
    await mkdir(directory, { recursive: true });
    // Legacy launchers display the icon as supplied, without applying a platform mask.
    const roundedSquare = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48"><rect width="48" height="48" rx="10" fill="white"/></svg>`);
    await sharp(storeIcon).resize(size, size).composite([{ input: roundedSquare, blend: "dest-in" }])
      .png({ compressionLevel: 9 })
      .toFile(path.join(directory, "ic_launcher.png"));
  }
}
