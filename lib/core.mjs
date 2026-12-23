import { openSync, fstatSync, readSync, closeSync, constants, writeFileSync } from 'node:fs';
import { MAX_BYTES, parseJSON, requireThat } from './schema.mjs';
export * from './schema.mjs';
export function readBoundedFile(path, limit = MAX_BYTES) {
  requireThat(Number.isSafeInteger(limit) && limit > 0 && limit <= 8 * MAX_BYTES, 'Invalid byte limit');
  const label = `${limit / MAX_BYTES} MiB`;
  // Open once, then validate and read that descriptor. Nonblocking open avoids
  // waiting for a writer if a selected path is replaced with a FIFO on POSIX.
  const descriptor = openSync(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  let bytes;
  try {
    const stat = fstatSync(descriptor);
    requireThat(stat.isFile() && stat.size <= limit, `Input must be a regular file of at most ${label}`);
    const buffer = Buffer.alloc(limit + 1);
    let total = 0;
    while (total < buffer.length) {
      const count = readSync(descriptor, buffer, total, buffer.length - total, null);
      if (count === 0) break;
      total += count;
    }
    requireThat(total <= limit, `Input exceeds ${label}`);
    bytes = buffer.subarray(0, total);
  } finally {
    closeSync(descriptor);
  }
  return bytes;
}
export function readText(path) {
  try { return new TextDecoder('utf-8', { fatal:true }).decode(readBoundedFile(path)); }
  catch (error) {
    if (error instanceof TypeError) throw new Error('Input must be valid UTF-8');
    throw error;
  }
}
export function readJSON(path) { return parseJSON(readText(path)); }
export function writeNew(path, text) { writeFileSync(path, text, { encoding:'utf8', flag:'wx', mode:0o600 }); }
export function writeJSONNew(path, value) {
  const text = JSON.stringify(value, null, 2) + '\n';
  requireThat(Buffer.byteLength(text, 'utf8') <= MAX_BYTES, 'Output exceeds the 1 MiB JSON input limit; select a smaller corpus');
  writeNew(path, text);
}
