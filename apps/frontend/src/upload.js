export async function upload(file, progress) {
  const response = await fetch('/api/images/upload-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName: file.name, type: file.type, size: file.size }),
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error('Could not start upload');
  const { url, headers } = await response.json();

  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.upload.onprogress = event => {
      if (event.lengthComputable) progress(Math.min(99, Math.floor(event.loaded * 100 / event.total)));
    };
    request.open('PUT', url);
    request.timeout = 120000;
    for (const [key, value] of Object.entries(headers)) request.setRequestHeader(key, value);
    const fail = () => reject(new Error('Upload failed'));
    request.onerror = request.ontimeout = request.onabort = fail;
    request.onload = () => request.status === 201 ? resolve() : fail();
    request.send(file);
  });
}
