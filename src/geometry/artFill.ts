/**
 * Lettering and logos drawn the way fonts and PDFs draw them (pure): Coast & Contour's artwork (public/brand) comes from
 * the cards' and logos' own files, where a letter may be several strokes overlapping each other — an E's bars laid over
 * its upright, a 4's stem over its triangle — filled "nonzero". The laser (and every file JuraCUT writes) fills
 * engraving even–odd, which turns each overlap into a hole: notches in the letters. `filledArt` joins the overlaps into
 * one clean outline per letter (holes such as an A's or a 4's kept), so even–odd fills exactly what the artwork shows.
 */
import { nonzeroFill } from "./boolean";
import type { Pt } from "./segments";

const done = new WeakMap<Pt[][], Pt[][]>();

/** The loops with their overlaps joined (worked out once per loops array). */
export function filledLoops(loops: Pt[][]): Pt[][] {
  let out = done.get(loops);
  if (!out) {
    out = loops.length ? nonzeroFill(loops) : loops;
    done.set(loops, out);
    done.set(out, out);
  }
  return out;
}

/** A piece of artwork ({w, h, loops}) with its overlaps joined; the same object when there were none to join. */
export function filledArt<T extends { loops: Pt[][] }>(a: T): T {
  const loops = filledLoops(a.loops);
  return loops === a.loops ? a : { ...a, loops };
}
