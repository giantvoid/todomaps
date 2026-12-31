const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const MAX_UNCOMPRESSED = 8 * 1024 * 1024;

function u16(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function u32(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

async function inflate(data: Uint8Array, method: number): Promise<Uint8Array> {
  if (method === 0) return data;
  if (method !== 8) throw new Error("Unsupported zip compression");
  if (typeof DecompressionStream === "undefined") throw new Error("This browser cannot read zip files");
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

export async function readZipText(buffer: ArrayBuffer, wanted: string): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let eocd = -1;
  for (let offset = bytes.length - 22; offset >= 0; offset -= 1) {
    if (u32(view, offset) === EOCD) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error("Invalid zip file");
  const entries = u16(view, eocd + 10);
  let cursor = u32(view, eocd + 16);
  const decoder = new TextDecoder();
  for (let index = 0; index < entries; index += 1) {
    if (u32(view, cursor) !== CENTRAL) throw new Error("Invalid zip directory");
    const method = u16(view, cursor + 10);
    const compressed = u32(view, cursor + 20);
    const uncompressed = u32(view, cursor + 24);
    const nameLength = u16(view, cursor + 28);
    const extraLength = u16(view, cursor + 30);
    const commentLength = u16(view, cursor + 32);
    const localOffset = u32(view, cursor + 42);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    cursor += 46 + nameLength + extraLength + commentLength;
    if (name !== wanted && !name.endsWith(`/${wanted}`)) continue;
    if (uncompressed > MAX_UNCOMPRESSED) throw new Error("Zip entry is too large");
    if (u32(view, localOffset) !== LOCAL) throw new Error("Invalid zip entry");
    const localName = u16(view, localOffset + 26);
    const localExtra = u16(view, localOffset + 28);
    const start = localOffset + 30 + localName + localExtra;
    const inflated = await inflate(bytes.subarray(start, start + compressed), method);
    if (inflated.byteLength > MAX_UNCOMPRESSED) throw new Error("Zip entry is too large");
    return decoder.decode(inflated);
  }
  throw new Error(`Zip file has no ${wanted}`);
}
