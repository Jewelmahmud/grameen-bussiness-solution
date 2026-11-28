/** Send a private file to a person who may read it: always as a download, never cached or re-typed. */
function sendDownload(res, { file_name: fileName, mime_type: mimeType }, bytes) {
  const extension = fileName.slice(fileName.lastIndexOf('.') + 1).replace(/[^a-z0-9]/gi, '');
  res.set({
    'Content-Type': mimeType,
    // A plain name for old clients, and the real (possibly Bangla) name encoded.
    'Content-Disposition': `attachment; filename="file.${extension}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  return res.send(bytes);
}

module.exports = { sendDownload };
