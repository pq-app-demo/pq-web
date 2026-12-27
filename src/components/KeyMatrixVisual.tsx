import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { hexToBytes, type Hex } from 'viem';

interface KeyMatrixVisualProps {
  pkHex: Hex | null;
  /** Where the key is stored, shown until a byte is focused or hovered. */
  note: string;
  /** Whether a backup file for the current key has been downloaded. */
  backedUp?: boolean;
  /** Offered once the key belongs to an account. */
  onDownloadBackup?: () => void;
}

const KEY_BYTES = 1952;
const COLUMNS = 122;
const ROWS = KEY_BYTES / COLUMNS;
const COPY_BYTES = 4;

/**
 * Interactive lattice-style grid of every byte in the 1,952-byte ML-DSA-65 public key.
 * Rendered in Bramus palette (Line, Graphite, Ink, Pine) with zero motion effects.
 */
export function KeyMatrixVisual({
  pkHex,
  note,
  backedUp = false,
  onDownloadBackup,
}: KeyMatrixVisualProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [width, setWidth] = useState(0);
  const [activeByte, setActiveByte] = useState<number | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);

  const keyBytes = useMemo(() => (pkHex ? hexToBytes(pkHex) : null), [pkHex]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const observer = new ResizeObserver(([entry]) => {
      setWidth(entry.contentRect.width);
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context || width === 0) return;

    const pixelRatio = window.devicePixelRatio || 1;
    const cell = width / COLUMNS;
    const canvasHeight = cell * ROWS;

    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(canvasHeight * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, canvasHeight);

    for (let index = 0; index < KEY_BYTES; index += 1) {
      const column = index % COLUMNS;
      const row = Math.floor(index / COLUMNS);
      const byteVal = keyBytes ? keyBytes[index] / 255 : 0;

      // Stepped discrete colors from the Bramus palette (no gradients or transparency)
      let fill = '#DDE1DE';
      if (index === activeByte) {
        fill = '#0F4A3C';
      } else if (keyBytes) {
        if (byteVal > 0.72) fill = '#121513';
        else if (byteVal > 0.42) fill = '#59605C';
        else fill = '#DDE1DE';
      }

      const size = cell * (index === activeByte ? 0.92 : 0.68);
      const inset = (cell - size) / 2;
      context.fillStyle = fill;
      context.fillRect(column * cell + inset, row * cell + inset, size, size);
    }
  }, [activeByte, keyBytes, width]);

  const selectByte = (index: number) => {
    if (!keyBytes || index === activeByte) return;
    setActiveByte(Math.max(0, Math.min(KEY_BYTES - 1, index)));
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const column = Math.min(
      COLUMNS - 1,
      Math.floor(((event.clientX - rect.left) / rect.width) * COLUMNS),
    );
    const row = Math.min(
      ROWS - 1,
      Math.floor(((event.clientY - rect.top) / rect.height) * ROWS),
    );
    selectByte(Math.max(0, row) * COLUMNS + Math.max(0, column));
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    const steps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -COLUMNS,
      ArrowDown: COLUMNS,
    };
    const step = steps[event.key];
    if (step === undefined) return;
    event.preventDefault();
    selectByte((activeByte ?? 0) + step);
  };

  const activeSlice =
    pkHex && activeByte !== null
      ? `0x${pkHex.slice(2 + activeByte * 2, 2 + (activeByte + COPY_BYTES) * 2)}`
      : null;

  const handleCopy = async () => {
    if (!activeSlice) return;
    try {
      await navigator.clipboard.writeText(activeSlice);
      setCopiedText(`Copied ${activeSlice}`);
      window.setTimeout(() => setCopiedText(null), 1500);
    } catch {
      setCopiedText('Could not copy');
    }
  };

  let caption = note;
  if (copiedText) caption = copiedText;
  else if (activeSlice) caption = `Byte ${activeByte}: ${activeSlice}, click to copy`;

  return (
    <article className="b-card key-matrix-card">
      <div className="key-matrix-top">
        <div>
          <h2 className="b-h3">Post-quantum key</h2>
          <p className="b-small">ML-DSA-65 public key, 1,952 bytes</p>
        </div>
        <span className={`b-state ${pkHex ? 'new' : ''}`}>
          {pkHex ? 'In this browser' : 'Not in this browser'}
        </span>
      </div>

      <div className="key-matrix-shell">
        <button
          type="button"
          className="key-matrix"
          disabled={!pkHex}
          aria-label="ML-DSA-65 public key bytes. Use arrow keys to inspect, Enter to copy 4 bytes."
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setActiveByte(null)}
          onKeyDown={handleKeyDown}
          onClick={() => void handleCopy()}
        >
          <canvas ref={canvasRef} style={{ aspectRatio: `${COLUMNS} / ${ROWS}` }} />
        </button>
        {!pkHex && (
          <span className="key-matrix-overlay" aria-hidden="true">
            ML-DSA-65, 1,952 bytes
          </span>
        )}
      </div>

      <div className="key-matrix-foot">
        <p className={copiedText || activeSlice ? 'b-address' : 'b-small'}>{caption}</p>
        {onDownloadBackup && (
          <button
            type="button"
            className="b-button second small"
            onClick={onDownloadBackup}
          >
            {backedUp ? 'Download backup again' : 'Download backup'}
          </button>
        )}
      </div>
    </article>
  );
}
