/**
 * The Barcode window (as LightBurn's Create Bar Code): a Code 128 barcode — words or a number — engraved as bars, with
 * the words under it if wanted. Settings kept in localStorage `juracut.barcode`.
 */
import { useState } from "react";

import { barcodeBars, barcodeProblem } from "../geometry/barcode";
import { useStore } from "../model/store";
import { Modal } from "./Modal";

const KEY = "juracut.barcode";

interface BarcodeSettings {
  text: string;
  width: number;
  height: number;
  words: boolean;
}

function readSettings(): BarcodeSettings {
  const usual: BarcodeSettings = { text: "JURACUT-001", width: 50, height: 15, words: true };
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<BarcodeSettings>;
    return {
      text: typeof v.text === "string" ? v.text.slice(0, 60) : usual.text,
      width: typeof v.width === "number" && v.width >= 10 && v.width <= 600 ? v.width : usual.width,
      height: typeof v.height === "number" && v.height >= 3 && v.height <= 300 ? v.height : usual.height,
      words: v.words !== false,
    };
  } catch {
    return usual;
  }
}

export function BarcodeDialog() {
  const close = () => useStore.getState().openDialog(null);
  const [b, setB] = useState(readSettings);
  const [widthText, setWidthText] = useState(String(b.width));
  const [heightText, setHeightText] = useState(String(b.height));
  const set = (patch: Partial<BarcodeSettings>) => {
    const next = { ...b, ...patch };
    setB(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Not remembered; fine.
    }
  };
  const num = (t: string, lo: number, hi: number, put: (v: number) => void) => {
    const v = Number(t.replace(",", "."));
    if (Number.isFinite(v) && v >= lo && v <= hi) put(v);
  };
  const problem = barcodeProblem(b.text);
  const made = problem ? null : barcodeBars(b.text, b.width);
  const thin = made && made.module < 0.2 ? `The thinnest bars would be ${made.module.toFixed(2)} mm — narrower than a laser line. Make the barcode wider.` : null;
  const add = () => {
    useStore.getState().addBarcode(b.text, b.width, b.height, b.words);
    close();
  };
  const wordsH = b.words ? Math.max(2, Math.min(b.height * 0.2, (b.width / Math.max(6, b.text.length)) * 1.1)) * 1.6 : 0;
  return (
    <Modal
      title="Barcode"
      onClose={close}
      width={560}
      footer={
        <>
          <button type="button" className="text-button" onClick={close}>
            Cancel
          </button>
          <button type="button" className="primary-button" disabled={!made} onClick={add}>
            Put it on the bed
          </button>
        </>
      }
    >
      <p className="dialog-hint">An ordinary barcode (Code 128) that phone apps and shop scanners read. It's engraved, so the bars come out dark on light wood or card.</p>
      <label className="field">
        <span>Words or number</span>
        <input type="text" aria-label="Barcode words" value={b.text} maxLength={60} onChange={(e) => set({ text: e.target.value })} onKeyDown={(e) => e.key === "Enter" && made && add()} />
      </label>
      <div className="field-row">
        <label className="field">
          <span>Width</span>
          <span className="field-input">
            <input type="text" inputMode="decimal" aria-label="Barcode width" value={widthText} onChange={(e) => (setWidthText(e.target.value), num(e.target.value, 10, 600, (width) => set({ width })))} />
            <span className="unit">mm</span>
          </span>
        </label>
        <label className="field">
          <span>Height</span>
          <span className="field-input">
            <input type="text" inputMode="decimal" aria-label="Barcode height" value={heightText} onChange={(e) => (setHeightText(e.target.value), num(e.target.value, 3, 300, (height) => set({ height })))} />
            <span className="unit">mm</span>
          </span>
        </label>
      </div>
      <label className="check-row">
        <input type="checkbox" checked={b.words} onChange={(e) => set({ words: e.target.checked })} />
        <span>Write the words under it</span>
      </label>
      {made && (
        <svg className="barcode-preview" viewBox={`-2 -2 ${b.width + 4} ${b.height + wordsH + 4}`} aria-label="Preview">
          <rect x={-2} y={-2} width={b.width + 4} height={b.height + wordsH + 4} fill="#fff" />
          {made.bars.map((bar, i) => (
            <rect key={i} x={bar.x} y={0} width={bar.w} height={b.height} fill="#111" />
          ))}
          {b.words && (
            <text x={b.width / 2} y={b.height + wordsH * 0.8} textAnchor="middle" fontSize={wordsH / 1.6} fill="#111">
              {b.text}
            </text>
          )}
        </svg>
      )}
      {(problem || thin) && <p className="dialog-hint attention">{problem ?? thin}</p>}
    </Modal>
  );
}
