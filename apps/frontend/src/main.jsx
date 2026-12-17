import Gallery from "./Gallery.jsx";
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { extensions, safeName, imageTypes, maxImageBytes } from '@gallery/shared';
import { upload } from './upload.js';
import './style.css';

function Artwork() {
  return <svg width="150" height="103" viewBox="0 0 150 103" aria-hidden="true">
    <g transform="rotate(-14 64 53)">
      <rect x="26" y="16" width="79" height="72" rx="8" fill="#c5bbff"/>
      <rect x="33" y="23" width="65" height="51" rx="4" fill="#9183ed"/>
    </g>
    <g transform="rotate(9 86 55)">
      <rect x="47" y="13" width="80" height="78" rx="8" fill="white" stroke="#dedaf7"/>
      <rect x="54" y="20" width="66" height="56" rx="4" fill="#dedaff"/>
      <circle cx="99" cy="36" r="9" fill="#ffb46f"/>
      <path fill="#8978ed" d="M54 61 73 39 106 76H58Q54 76 54 72Z"/>
      <path fill="#5144ba" d="M70 76 103 49 120 63V72Q120 76 116 76Z"/>
    </g>
    <path fill="#7663ea" d="M25 7l3 8 8 3-8 3-3 8-3-8-8-3 8-3zm112 51 2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>
  </svg>;
}

function Preview({ file }) {
  const [src, setSrc] = useState();
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <img src={src} alt="" />;
}

function UploadPage() {
  const [items, setItems] = useState([]);
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState('');
  const pending = items.filter(item => item.status !== 'Uploaded');

  function add(files) {
    if (busy || !files.length) return;
    const accepted = [], rejected = [];
    for (const file of files) {
      if (!imageTypes.includes(file.type) || !safeName(file.name, extensions[file.type])) {
        rejected.push(file.name + ' — choose a JPG, PNG or WebP with a matching extension');
      }
      else if (!file.size || file.size > maxImageBytes) rejected.push(file.name + ' — choose a nonempty file up to 5 MB');
      else accepted.push({ id: crypto.randomUUID(), file, status: 'Ready', percent: 0 });
    }
    setItems(current => [...current, ...accepted]);
    setErrors(rejected);
    setNotice('');
  }

  async function submit() {
    setBusy(true);
    setNotice('');
    let failed = 0;
    for (const { id, file } of pending) {
      const update = (status, percent) => setItems(current =>
        current.map(item => item.id === id ? { ...item, status, percent } : item));
      update('Uploading', 0);
      try {
        await upload(file, percent => update('Uploading', percent));
        update('Uploaded', 100);
      } catch {
        failed++;
        update('Failed', 0);
      }
    }
    setBusy(false);
    setNotice(failed ? failed + ' failed. Select Upload to retry failed files.' :
      pending.length === 1 ? 'Image uploaded successfully.' : pending.length + ' images uploaded successfully.');
  }

  return <main>
    <h1>Upload images</h1>
    <p>Add photos to your private Azure container.</p>
    <section>
      <label className={dragging ? 'drop active' : 'drop'}
        onDragOver={e => { e.preventDefault(); setDragging(!busy); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); add(e.dataTransfer.files); }}>
        <input aria-label="Choose images" type="file" multiple accept={imageTypes.join(',')} disabled={busy}
          onChange={e => { add(e.target.files); e.target.value = ''; }} />
        <Artwork />
        <strong>Drop images here or <span>browse files</span></strong>
        <small>JPG, PNG or WebP · Up to 5 MB each</small>
      </label>
      <div role="alert">{errors.map((error, i) => <div key={i}>{error}</div>)}</div>
      {items.map(({ id, file, status, percent }) => <div className="row" key={id}>
        <Preview file={file} />
        <div className="details">
          <b title={file.name}>{file.name}</b>
          <small data-state={status}>{Math.ceil(file.size / 1024)} KB · {status} {status === 'Uploading' && percent + '%'}</small>
          {status === 'Uploading' && <progress aria-label={file.name} value={percent} max="100" />}
        </div>
        <button disabled={busy} aria-label={'Remove ' + file.name} onClick={() => {
          setItems(items.filter(item => item.id !== id));
          setNotice('');
        }}>×</button>
      </div>)}
      <div role="status">{notice}</div>
      <button className="primary" disabled={busy || !pending.length} onClick={submit}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M12 16V3m-6 6 6-6 6 6M4 15v5h16v-5"/>
        </svg>
        {busy ? 'Uploading…' : 'Upload' + (pending.length ? ' (' + pending.length + ')' : '')}
      </button>
    </section>
    {!busy && <a href="/gallery">View images →</a>}
  </main>;
}


createRoot(document.getElementById('root')).render(location.pathname === '/gallery' ? <Gallery /> : <UploadPage />);
