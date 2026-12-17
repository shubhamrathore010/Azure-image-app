import { useEffect, useRef, useState } from 'react';
import './gallery.css';

function Photo({ image }) {
  const [broken, setBroken] = useState(false);
  return broken ? <small>Preview unavailable</small> :
    <img src={image.url} alt={image.fileName} onError={() => setBroken(true)} />;
}

export default function Gallery() {
  const [tokens, setTokens] = useState(['']);
  const [page, setPage] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(null);
  const dialog = useRef(null);

  function navigate(next) {
    setError('');
    setPage(null);
    setTokens(next);
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const query = new URLSearchParams({ limit: 12 });
      if (tokens.at(-1)) query.set('continuationToken', tokens.at(-1));
      try {
        const response = await fetch('/api/images?' + query, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!data.images.length && !data.nextToken && tokens.length > 1) {
          setTokens(tokens.slice(0, -1));
        } else setPage(data);
      } catch {
        if (!controller.signal.aborted) setError('Could not load images. Check the storage connection.');
      }
    }
    load();
    return () => controller.abort();
  }, [tokens]);

  async function remove(image) {
    if (!window.confirm('Delete “' + image.fileName + '” from storage?')) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/images/' + encodeURIComponent(image.id), {
        method: 'DELETE', signal: AbortSignal.timeout(15000)
      });
      if (!res.ok && res.status !== 404) throw new Error();
      navigate([...tokens]);
    } catch {
      setError('Could not confirm deletion. Refresh to check the gallery.');
    } finally {
      setBusy(false);
    }
  }

  async function download(image) {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(image.url, { signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await res.blob());
      link.download = image.fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch {
      setError('Download failed. Refresh to get a new image link.');
    } finally {
      setBusy(false);
    }
  }

  return <main className="gallery">
    <header>
      <h1>Image gallery</h1>
      <a href="/">← Back to upload</a>
    </header>
    {error && <div role="alert">{error}</div>}
    {(error || page?.images.length > 0) &&
      <button disabled={busy} onClick={() => navigate([...tokens])}>{error ? 'Retry' : 'Refresh'}</button>}
    {!page && !error && <p role="status">Loading images…</p>}
    {page && <>
      {!page.images.length && !page.nextToken && <section>
        <h2>No images yet</h2><a href="/">Upload your first image →</a>
      </section>}
      <div className="grid">
        {page.images.map(image => <article key={image.id}>
          <button className="photo" aria-label={'Enlarge ' + image.fileName} onClick={() => {
            setSelected(image);
            dialog.current.showModal();
          }}><Photo image={image} /></button>
          <b title={image.fileName}>{image.fileName}</b>
          <small>Uploaded {new Date(image.uploadedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</small>
          <footer>
            <button disabled={busy} onClick={() => download(image)}>Download</button>
            <button disabled={busy} className="delete" onClick={() => remove(image)}>Delete</button>
          </footer>
        </article>)}
      </div>
      {!!(page.images.length || page.nextToken) && <nav aria-label="Gallery pages">
        <button disabled={busy || tokens.length === 1} onClick={() => navigate(tokens.slice(0, -1))}>Previous</button>
        Page {tokens.length}
        <button disabled={busy || !page.nextToken} onClick={() => navigate([...tokens, page.nextToken])}>Next</button>
      </nav>}
    </>}
    <dialog ref={dialog} aria-label="Image preview" onClose={() => setSelected(null)}>
      <button onClick={() => dialog.current.close()}>Close ×</button>
      {selected && <><Photo image={selected} /><b>{selected.fileName}</b></>}
    </dialog>
  </main>;
}
