/**
 * Show packages: one ZIP file with everything private for a show (logos, videos, texts …) and a
 * description `paket.json`. They never go into the repository – the owner imports them into one
 * show. A new import replaces the items with the same id instead of adding them twice; parts a
 * newer package brings that this version does not know are skipped and reported.
 *
 * The ZIP is read from a file on disk (stored entries, as written by the packer; deflated ones
 * are refused) – nothing big is held in memory.
 */
import { open } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';

export const PACKAGE_FILE = 'paket.json';

const id = z.string().regex(/^[A-Za-z0-9_.-]{1,60}$/);

export const PackageSchema = z.object({
  format: z.literal('spectrastage-paket'),
  version: z.number().int().min(1),
  /** Shown to the owner (e.g. "Weihnachtsfeier 2026"). */
  name: z.string().max(80),
  created: z.string().max(40).optional(),
  by: z.string().max(80).optional(),
  notes: z.string().max(2000).optional(),
  /** Themes the package is made for (a hint – the import works anyway). */
  requires: z.object({ themes: z.array(z.string().max(40)).max(10).optional() }).optional(),
  brand: z
    .object({
      title: z.string().max(80).optional(),
      subtitle: z.string().max(120).optional(),
      footer: z.string().max(80).optional(),
      /** Day after which texts and logos are deleted (YYYY-MM-DD). */
      until: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
      /** Id of the logo to show first. */
      activeLogo: id.optional(),
      /** Id of the overlay (kind 'frame') to show over the main wall right away. */
      activeFrame: id.optional(),
    })
    .optional(),
  logos: z
    .array(
      z.object({
        id,
        name: z.string().max(60),
        file: z.string().max(200),
        /** 'logo': placed by the scenes; 'frame': a full 16:9 overlay picture (transparent around). */
        kind: z.enum(['logo', 'frame']).optional(),
        note: z.string().max(500).optional(),
      }),
    )
    .max(24)
    .optional(),
  videos: z
    .array(
      z.object({
        id,
        name: z.string().max(80),
        file: z.string().max(200),
        sec: z.number().min(0.5).max(600),
        key: z.enum(['none', 'green', 'black']).optional(),
        note: z.string().max(500).optional(),
      }),
    )
    .max(40)
    .optional(),
});
export type ShowPackage = z.infer<typeof PackageSchema>;

export interface ZipEntry {
  name: string;
  size: number;
  /** Where the data starts in the file. */
  offset: number;
}

/** The entries of a stored (uncompressed) ZIP file. */
export async function zipEntries(path: string): Promise<Map<string, ZipEntry>> {
  const fh = await open(path, 'r');
  try {
    const { size } = await fh.stat();
    const tailLen = Math.min(size, 65_557);
    const tail = Buffer.alloc(tailLen);
    await fh.read(tail, 0, tailLen, size - tailLen);
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--)
      if (tail.readUInt32LE(i) === 0x06054b50) {
        eocd = i;
        break;
      }
    if (eocd < 0) throw new Error('not a zip file');
    const count = tail.readUInt16LE(eocd + 10);
    const cdSize = tail.readUInt32LE(eocd + 12);
    const cdOff = tail.readUInt32LE(eocd + 16);
    const cd = Buffer.alloc(cdSize);
    await fh.read(cd, 0, cdSize, cdOff);
    const out = new Map<string, ZipEntry>();
    let p = 0;
    for (let i = 0; i < count; i++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) throw new Error('broken zip directory');
      const method = cd.readUInt16LE(p + 10);
      const csize = cd.readUInt32LE(p + 20);
      const nlen = cd.readUInt16LE(p + 28);
      const xlen = cd.readUInt16LE(p + 30);
      const clen = cd.readUInt16LE(p + 32);
      const local = cd.readUInt32LE(p + 42);
      const name = cd.toString('utf8', p + 46, p + 46 + nlen);
      p += 46 + nlen + xlen + clen;
      if (name.endsWith('/')) continue;
      if (method !== 0) throw new Error(`"${name}" is compressed – packages must be stored (no compression)`);
      const lh = Buffer.alloc(30);
      await fh.read(lh, 0, 30, local);
      if (lh.readUInt32LE(0) !== 0x04034b50) throw new Error('broken zip entry');
      const offset = local + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
      out.set(name.replace(/\\/g, '/'), { name, size: csize, offset });
    }
    return out;
  } finally {
    await fh.close();
  }
}

export async function readEntry(path: string, e: ZipEntry, max = 2_000_000): Promise<Buffer> {
  if (e.size > max) throw new Error(`"${e.name}" is too big`);
  const fh = await open(path, 'r');
  try {
    const b = Buffer.alloc(e.size);
    await fh.read(b, 0, e.size, e.offset);
    return b;
  } finally {
    await fh.close();
  }
}

export async function copyEntry(path: string, e: ZipEntry, to: string): Promise<void> {
  if (e.size === 0) throw new Error(`"${e.name}" is empty`);
  await pipeline(
    createReadStream(path, { start: e.offset, end: e.offset + e.size - 1 }),
    createWriteStream(to),
  );
}

/** Width / height of a PNG (from its header), null when it is no PNG. */
export function pngAspect(head: Buffer): number | null {
  if (head.length < 24 || head.readUInt32BE(0) !== 0x89504e47) return null;
  const w = head.readUInt32BE(16);
  const h = head.readUInt32BE(20);
  return w > 0 && h > 0 ? w / h : null;
}
