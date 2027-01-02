// The frame of the app window: what the user last dragged or sized is kept, so the next open stands in the same place.
import { setWindowBox } from "../config/settings.js";

type Box = { x: number; y: number; w: number; h: number; max: boolean };

/**
 * Remembers the window frame when the user DRAGS or RESIZES it, so the next open rebuilds it exactly.
 *
 * The only hard point: **the maximized size is not the size the user chose.** Writing it over the remembered
 * frame means the next un-maximize gives a window as big as the screen — losing the size they once set. And
 * a native window has NO API to ask "are you maximized", nor does it know how wide the screen is.
 * What knows that is the PAGE, so the page sends the screen's WORK AREA over the `postMessage` channel.
 *
 * ⚠ The first version only had the page declare a boolean and then "undo one step" on hearing of a maximize —
 * MEASURED NOT TO WORK: one maximize produces more than one `onResize`, so the step back landed on
 * another screen size. Now it no longer depends on event order: once the work area is known, the window
 * recognizes by itself "this size is the maximized size" and does not let it touch the remembered size.
 */
export function rememberBox(win: { onResize: (cb: (w: number, h: number) => void) => void; onMove: (cb: (x: number, y: number) => void) => void; onMessage: (cb: (m: string, src: string) => void) => void }, saved: Box | null): void {
  let box: Box = saved ?? { x: 0, y: 0, w: 1320, h: 920, max: false };
  let area: { w: number; h: number } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const later = (): void => {
    if (timer) clearTimeout(timer);
    // Batches beats: one drag produces dozens of events, writing each one hammers the disk for nothing.
    timer = setTimeout(() => {
      try {
        setWindowBox(box);
      } catch {
        /* a failed write is fine — losing the window position is not worth killing the window */
      }
    }, 800);
  };
  /** Is this the maximized size? With the screen not known yet, we have to say no. */
  const isMaxSize = (w: number, h: number): boolean => !!area && w >= area.w - 24 && h >= area.h - 24;
  win.onResize((width, height) => {
    // While the screen width is NOT known yet, we CANNOT conclude whether this size was chosen by the user or
    // comes from maximizing ⇒ write nothing. The first open fires `onResize` before the page gets to declare the work area;
    // writing blindly there would carry the maximized size over the size the user once set (measured exactly this case).
    if (!area) return;
    if (isMaxSize(width, height)) {
      // The operating system's size, not the size the user chose ⇒ only record the STATE.
      if (!box.max) { box = { ...box, max: true }; later(); }
      return;
    }
    box = { ...box, w: width, h: height, max: false };
    later();
  });
  win.onMove((x, y) => {
    if (box.max) return;   // the position while maximized belongs to the operating system (usually a few pixels negative)
    box = { ...box, x, y };
    later();
  });
  win.onMessage((m) => {
    try {
      const j = JSON.parse(m) as { t?: string; v?: boolean; aw?: number; ah?: number };
      if (j?.t !== "winmax") return;
      if (typeof j.aw === "number" && typeof j.ah === "number" && j.aw > 0 && j.ah > 0) area = { w: j.aw, h: j.ah };
      const max = !!j.v;
      if (max === box.max) return;
      box = { ...box, max };
      later();
    } catch {
      /* a message that is not ours — skip */
    }
  });
}
