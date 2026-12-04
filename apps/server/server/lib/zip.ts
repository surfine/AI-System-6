// A zip reader for the app installer. No dependency: Node's zlib inflates the
// deflate member and this file parses the archive's own directory.
//
// It accepts exactly what an app bundle needs: files at relative paths,
// stored or deflated, no encryption, no links, no absolute paths, no `..`.
// Every entry is checked against the archive's CRC and the caller's caps, so
// a truncated or edited bundle is refused instead of unpacked.
//
// Contract: tests/features/get-more.test.mjs (a zip with `..` or a link is
// refused).



import { inflateRawSync } from "node:zlib";

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const EOCD_MIN_BYTES = 22;
const EOCD_MAX_COMMENT = 0xffff;
const UNIX_LINK = 0o120000;
const UNIX_TYPE_MASK = 0o170000;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

/** CRC-32 of a buffer, as zip stores it. */
function crc32(buffer: Uint8Array): number {
  let value = 0xffffffff;
  for (let index = 0; index < buffer.length; index += 1) {
    // index < buffer.length, and the 0xff mask keeps the table index under 256.
    value = CRC_TABLE[(value ^ buffer[index]!) & 0xff]! ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
}

/**
 * A bundle-relative path, or "" when the zip entry must not be unpacked.
 * Absolute paths, drive letters, empty/`.`/`..` segments, backslashes and
 * control characters are refused; the caller turns "" into bundle_invalid.
 */
function safeEntryPath(raw: unknown): string {
  const name = String(raw || "").replace(/\\/g, "/");
  if (!name || name.length > 512) return "";
  if (name.startsWith("/") || /^[A-Za-z]:/.test(name)) return "";
  if (/[\u0000-\u001f]/.test(name)) return "";
  const parts = name.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) return "";
  if (parts.some((part) => part.length > 255)) return "";
  return parts.join("/");
}

class ZipError extends Error {
  code: string;
  constructor(message: string) {
    super(message);
    this.code = "bundle_invalid";
  }
}

/**
 * @param {Buffer} buffer
 * @param {{ maxBytes?: number, maxFiles?: number }} [limits]
 * @returns {{ files: Array<{ path: string, data: Buffer }>, bytes: number }}
 */
function readZip(
  buffer: Buffer,
  { maxBytes = 128 * 1024 * 1024, maxFiles = 5000 }: { maxBytes?: number; maxFiles?: number } = {}
): { files: Array<{ path: string; data: Buffer }>; bytes: number } {
  if (!Buffer.isBuffer(buffer) || buffer.length < EOCD_MIN_BYTES) throw new ZipError("the bundle is not a zip file");
  if (buffer.length > maxBytes) throw new ZipError("the bundle is too large");

  let eocd = -1;
  const lowest = Math.max(0, buffer.length - EOCD_MIN_BYTES - EOCD_MAX_COMMENT);
  for (let offset = buffer.length - EOCD_MIN_BYTES; offset >= lowest; offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD_SIGNATURE) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new ZipError("the bundle has no zip directory");

  const diskNumber = buffer.readUInt16LE(eocd + 4);
  const centralDisk = buffer.readUInt16LE(eocd + 6);
  const entriesOnDisk = buffer.readUInt16LE(eocd + 8);
  const totalEntries = buffer.readUInt16LE(eocd + 10);
  const centralSize = buffer.readUInt32LE(eocd + 12);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (diskNumber !== 0 || centralDisk !== 0 || entriesOnDisk !== totalEntries) {
    throw new ZipError("multi-disk zips are not accepted");
  }
  if (totalEntries === 0) throw new ZipError("the bundle is empty");
  if (totalEntries > maxFiles) throw new ZipError(`the bundle has more than ${maxFiles} files`);
  if (centralOffset + centralSize > buffer.length) throw new ZipError("the zip directory is outside the bundle");

  const files: Array<{ path: string; data: Buffer }> = [];
  let cursor = centralOffset;
  let total = 0;
  for (let index = 0; index < totalEntries; index += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== CENTRAL_SIGNATURE) {
      throw new ZipError("the zip directory is malformed");
    }
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const expectedCrc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const externalAttributes = buffer.readUInt32LE(cursor + 38);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLength;
    if (nameEnd > buffer.length) throw new ZipError("a zip entry name is outside the bundle");
    const rawName = buffer.toString("utf8", nameStart, nameEnd);
    cursor = nameEnd + extraLength + commentLength;

    if (flags & 0x1) throw new ZipError("encrypted zips are not accepted");
    const unixMode = (externalAttributes >>> 16) & 0xffff;
    if ((unixMode & UNIX_TYPE_MASK) === UNIX_LINK) throw new ZipError(`"${rawName}" is a link`);
    if (rawName.endsWith("/")) continue;
    const path = safeEntryPath(rawName);
    if (!path) throw new ZipError(`"${rawName}" is not a safe path inside the bundle`);

    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) {
      throw new ZipError(`"${path}" has no zip entry`);
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataStart > buffer.length || dataEnd > buffer.length) throw new ZipError(`"${path}" is truncated`);

    total += uncompressedSize;
    if (total > maxBytes) throw new ZipError(`the bundle unpacks to more than ${maxBytes} bytes`);
    let data;
    if (method === 0) {
      data = Buffer.from(buffer.subarray(dataStart, dataEnd));
    } else if (method === 8) {
      try {
        data = inflateRawSync(buffer.subarray(dataStart, dataEnd), { maxOutputLength: Math.max(1, uncompressedSize) });
      } catch (error) {
        throw new ZipError(`"${path}" does not inflate: ${String((error as { message?: unknown } | null)?.message || error)}`);
      }
    } else {
      throw new ZipError(`"${path}" uses compression method ${method}, which this desk does not read`);
    }
    if (data.length !== uncompressedSize) throw new ZipError(`"${path}" does not match its recorded size`);
    if (crc32(data) !== expectedCrc) throw new ZipError(`"${path}" does not match its recorded checksum`);
    files.push({ path, data });
  }
  return { files, bytes: total };
}

export { crc32, readZip, safeEntryPath, ZipError };
