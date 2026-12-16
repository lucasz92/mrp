const MAX_ARCHIVE_ENTRIES = 100;
const MAX_ENTRY_EXPANDED_BYTES = 16 * 1024 * 1024;
const MAX_TOTAL_EXPANDED_BYTES = 32 * 1024 * 1024;
const MAX_COMPRESSION_RATIO = 200;

export function validateXlsxArchive(buffer: Uint8Array): void {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const minimum = Math.max(0, buffer.byteLength - 65_557);
  let endRecord = -1;

  for (let offset = buffer.byteLength - 22; offset >= minimum; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      endRecord = offset;
      break;
    }
  }

  if (endRecord < 0) throw new Error("El archivo .xlsx está dañado.");

  const entries = view.getUint16(endRecord + 10, true);
  const centralSize = view.getUint32(endRecord + 12, true);
  let offset = view.getUint32(endRecord + 16, true);

  if (
    entries === 0xffff ||
    centralSize === 0xffffffff ||
    offset === 0xffffffff ||
    entries > MAX_ARCHIVE_ENTRIES ||
    offset + centralSize > endRecord
  ) {
    throw new Error("El archivo Excel tiene una estructura no admitida.");
  }

  let expandedTotal = 0;
  let foundWorkbook = false;

  for (let index = 0; index < entries; index += 1) {
    if (
      offset + 46 > buffer.byteLength ||
      view.getUint32(offset, true) !== 0x02014b50
    ) {
      throw new Error("El archivo Excel está dañado.");
    }

    const flags = view.getUint16(offset + 8, true);
    const compression = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const expandedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const entryLength = 46 + nameLength + extraLength + commentLength;

    if (offset + entryLength > buffer.byteLength) {
      throw new Error("El archivo Excel está dañado.");
    }
    if ((flags & 1) !== 0 || ![0, 8].includes(compression)) {
      throw new Error("El archivo Excel usa una compresión no admitida.");
    }
    if (compressedSize === 0xffffffff || expandedSize === 0xffffffff) {
      throw new Error("El archivo Excel supera los tamaños admitidos.");
    }

    const name = new TextDecoder().decode(
      buffer.subarray(offset + 46, offset + 46 + nameLength),
    );
    if (name === "xl/workbook.xml") foundWorkbook = true;

    expandedTotal += expandedSize;
    if (
      expandedSize > MAX_ENTRY_EXPANDED_BYTES ||
      expandedTotal > MAX_TOTAL_EXPANDED_BYTES
    ) {
      throw new Error(
        "El contenido descomprimido del Excel supera el límite seguro.",
      );
    }
    if (
      expandedSize > 1024 * 1024 &&
      compressedSize > 0 &&
      expandedSize / compressedSize > MAX_COMPRESSION_RATIO
    ) {
      throw new Error("El archivo tiene una relación de compresión no admitida.");
    }

    offset += entryLength;
  }

  if (!foundWorkbook) throw new Error("El archivo no contiene un libro Excel válido.");
}
