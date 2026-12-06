// Drains a web ReadableStream reader and refuses input larger than maxBytes. The crawler's
// gateway fetch (Node, in the audit container) and the audit Worker both need this loop;
// tooLarge() builds the error to throw so each caller keeps its own error contract.
async function readLimitedChunks(reader, maxBytes, tooLarge) {
  const chunks = [];
  let size = 0;
  if (reader) {
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) { await reader.cancel(); throw tooLarge(); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
  }
  return { chunks, size };
}

module.exports = { readLimitedChunks };
