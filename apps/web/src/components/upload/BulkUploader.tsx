'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type DragEvent, type KeyboardEvent } from 'react';
import { ACCEPT_ATTR, HASH_LIMIT_BYTES, UploadQueue, formatBytes, statusLabel, uploadApi, type UploadItem } from '@/lib/upload';
import styles from './BulkUploader.module.css';

const POLL_MS = 3000;

/** Recursively collects files from a dropped folder (DataTransferItem.webkitGetAsEntry). */
async function filesFromDataTransfer(dt: DataTransfer): Promise<File[]> {
  const entries = Array.from(dt.items ?? [])
    .map((i) => (i.kind === 'file' && typeof i.webkitGetAsEntry === 'function' ? i.webkitGetAsEntry() : null))
    .filter((e): e is FileSystemEntry => !!e);
  if (entries.length === 0) return Array.from(dt.files);

  const out: File[] = [];
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
      out.push(file);
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      // readEntries returns results in chunks; call until empty.
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        if (batch.length === 0) break;
        for (const e of batch) await walk(e);
      }
    }
  };
  for (const e of entries) await walk(e);
  return out;
}

export function BulkUploader() {
  const [queue] = useState(() => new UploadQueue());
  const items = useSyncExternalStore(
    (cb) => queue.subscribe(cb),
    () => queue.getItems(),
    () => queue.getItems(),
  );
  const [dragging, setDragging] = useState(false);
  const [pollError, setPollError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  const s = queue.summary();
  const processingBatches = queue.batchesProcessing().join('|');

  // Poll GET /uploads?batchId= every 3s while anything is processing.
  useEffect(() => {
    if (!processingBatches) return;
    const batches = processingBatches.split('|');
    let stopped = false;
    const tick = async () => {
      try {
        const lists = await Promise.all(batches.map((b) => uploadApi.list(b)));
        if (!stopped) {
          queue.applySessions(lists.flat());
          setPollError(null);
        }
      } catch (err) {
        if (!stopped) setPollError(err instanceof Error ? err.message : 'Could not refresh upload status.');
      }
    };
    const t = setInterval(tick, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, [processingBatches, queue]);

  // Warn before leaving while bytes are still in flight.
  useEffect(() => {
    if (s.active === 0) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [s.active]);

  const add = (files: File[]) => {
    if (files.length) queue.addFiles(files);
  };

  const onDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    add(await filesFromDataTransfer(e.dataTransfer));
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.current?.click();
    }
  };

  const finished = s.done + s.processing;
  const summaryText =
    s.total === 0
      ? 'No files added yet.'
      : `${finished} of ${s.total} uploaded` +
        (s.processing ? ` (${s.processing} processing)` : '') +
        (s.duplicates ? `, ${s.duplicates} duplicate${s.duplicates === 1 ? '' : 's'} skipped` : '') +
        (s.failed ? `, ${s.failed} failed` : '') +
        (s.cancelled ? `, ${s.cancelled} cancelled` : '') +
        '.';

  return (
    <div className={styles.root}>
      <div
        role="button"
        tabIndex={0}
        aria-label="Add files to upload. Press Enter to choose files, or drop files and folders here."
        className={`${styles.drop} ${dragging ? styles.dragging : ''}`}
        onClick={() => fileInput.current?.click()}
        onKeyDown={onKey}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <p className={styles.dropTitle}>Drag and drop audio or video files and folders here</p>
        <p className={styles.hint}>
          MP3, FLAC, WAV, AAC, M4A, OGG, Opus up to 500 MiB · MP4, MOV, WebM, MKV up to 10 GiB. Files over{' '}
          {formatBytes(HASH_LIMIT_BYTES)} skip the local duplicate check.
        </p>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.btn} onClick={() => fileInput.current?.click()}>
          Choose files
        </button>
        <button type="button" className={styles.btn} onClick={() => folderInput.current?.click()}>
          Choose folder
        </button>
        {s.failed > 0 && (
          <button type="button" className={styles.btnGhost} onClick={() => queue.retryAllFailed()}>
            Retry failed
          </button>
        )}
        {s.total > 0 && s.active === 0 && (
          <button type="button" className={styles.btnGhost} onClick={() => queue.clearFinished()}>
            Clear finished
          </button>
        )}
      </div>
      <input
        ref={fileInput}
        type="file"
        multiple
        accept={ACCEPT_ATTR}
        hidden
        onChange={(e) => {
          add(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      <input
        ref={folderInput}
        type="file"
        multiple
        hidden
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => {
          add(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />

      <p className={styles.summary} aria-live="polite" role="status">
        {summaryText}
      </p>
      {pollError && (
        <p className={styles.error} role="alert">
          {pollError}
        </p>
      )}

      {items.length > 0 && (
        <ul className={styles.list} aria-label="Upload queue">
          {items.map((item) => (
            <Row key={item.id} item={item} onRetry={() => queue.retry(item.id)} onCancel={() => void queue.cancel(item.id)} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Row({ item, onRetry, onCancel }: { item: UploadItem; onRetry: () => void; onCancel: () => void }) {
  const st = item.state;
  const progress =
    st.status === 'uploading' ? st.progress : ['finalizing', 'processing', 'done'].includes(st.status) ? 100 : 0;
  const canCancel = ['queued', 'hashing', 'uploading', 'finalizing'].includes(st.status);
  const canRetry = (st.status === 'failed' && st.retryable) || st.status === 'cancelled';
  const tone =
    st.status === 'failed' ? styles.failed : st.status === 'done' ? styles.done : st.status === 'duplicate' ? styles.dup : '';

  return (
    <li className={styles.item}>
      <div className={styles.itemHead}>
        <span className={styles.name} title={item.name}>
          {item.name}
        </span>
        <span className={styles.size}>{formatBytes(item.size)}</span>
      </div>
      <div
        className={styles.bar}
        role="progressbar"
        aria-label={`${item.name} upload progress`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
      >
        <div className={`${styles.fill} ${tone}`} style={{ width: `${progress}%` }} />
      </div>
      <div className={styles.itemFoot}>
        <span className={`${styles.status} ${tone}`}>{statusLabel(st)}</span>
        <span className={styles.rowActions}>
          {canRetry && (
            <button type="button" className={styles.link} onClick={onRetry} aria-label={`Retry ${item.name}`}>
              Retry
            </button>
          )}
          {canCancel && (
            <button type="button" className={styles.link} onClick={onCancel} aria-label={`Cancel ${item.name}`}>
              Cancel
            </button>
          )}
        </span>
      </div>
    </li>
  );
}
