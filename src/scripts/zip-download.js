// Builds a ZIP archive in the browser from already-created files.
// Images and PDFs are already compressed, so files are stored without
// re-compressing them (faster, same size).

/**
 * @param {{ filename: string, blob: Blob }[]} files
 * @returns {Promise<Blob>}
 */
export async function createZip(files) {
  const { zip } = await import("fflate");
  const entries = {};
  for (const item of files) entries[item.filename] = new Uint8Array(await item.blob.arrayBuffer());
  const archive = await new Promise((resolve, reject) => {
    zip(entries, { level: 0 }, (error, data) => error ? reject(error) : resolve(data));
  });
  return new Blob([archive], { type: "application/zip" });
}

/** Returns a filename that is not yet in usedNames ("a.jpg", "a-2.jpg", …) and records it. */
export function uniqueFilename(filename, usedNames) {
  if (!usedNames.has(filename)) {
    usedNames.add(filename);
    return filename;
  }
  const dot = filename.lastIndexOf(".");
  const base = dot > 0 ? filename.slice(0, dot) : filename;
  const extension = dot > 0 ? filename.slice(dot) : "";
  let suffix = 2;
  while (usedNames.has(`${base}-${suffix}${extension}`)) suffix += 1;
  const unique = `${base}-${suffix}${extension}`;
  usedNames.add(unique);
  return unique;
}
