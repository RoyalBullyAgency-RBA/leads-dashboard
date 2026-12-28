import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { crc32, inflateSync } from "node:zlib";

// Playwright produces non-interlaced, 8-bit RGB or RGBA screenshots.
// Check the complete compressed stream without allocating an unbounded bitmap.
function completePng(data: Buffer): boolean {
  if (data.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return false;
  const width = data.readUInt32BE(16);
  const height = data.readUInt32BE(20);
  const channels = data[25] === 2 ? 3 : data[25] === 6 ? 4 : 0;
  const stride = width * channels + 1;
  const bytes = stride * height;
  if (!width || !height || !channels || bytes > 128 * 1024 * 1024) return false;
  if (data[24] !== 8 || data.readUIntBE(26, 3) !== 0) return false;
  const parts: Buffer[] = [];
  for (let pos = 8; pos < data.length;) {
    const size = data.readUInt32BE(pos);
    const type = data.toString("latin1", pos + 4, pos + 8);
    const end = pos + 8 + size;
    if (end + 4 > data.length || crc32(data.subarray(pos + 4, end)) !== data.readUInt32BE(end))
      return false;
    if (pos === 8 && (type !== "IHDR" || size !== 13)) return false;
    if (pos !== 8 && type === "IHDR") return false;
    if (type === "IDAT") parts.push(data.subarray(pos + 8, end));
    if (type === "IEND") {
      if (size || end + 4 !== data.length || !parts.length) return false;
      const rows = inflateSync(Buffer.concat(parts), { maxOutputLength: bytes });
      if (rows.length !== bytes) return false;
      for (let i = 0; i < bytes; i += stride) if (rows.readUInt8(i) > 4) return false;
      return true;
    }
    pos = end + 4;
  }
  return false;
}

export function validScreenshot(folder: string, file: string): boolean {
  try {
    if (isAbsolute(file) || file.split(/[\\/]/).includes("..")) return false;
    const root = realpathSync(folder);
    const path = realpathSync(resolve(root, file));
    const child = relative(root, path);
    if (isAbsolute(child) || child === ".." || child.startsWith(".." + sep)) return false;
    const stat = statSync(path);
    return stat.isFile() && stat.size <= 32 * 1024 * 1024 && completePng(readFileSync(path));
  } catch {
    return false;
  }
}
