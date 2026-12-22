/** Whether the visitor asked for less motion. */
export const STILL = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Whether the visitor uses a finger, which has to be able to scroll the page over a graph. */
export const TOUCH = matchMedia("(pointer: coarse)").matches;

/**
 * Lets a swipe that starts on a node scroll the page. Cytoscape listens on the window, and takes
 * such a swipe for itself even when the node cannot be moved. Taps are not affected.
 */
export const leaveSwipes = (element: HTMLElement): void => {
  if (TOUCH) element.addEventListener("touchmove", (e) => e.stopPropagation(), { passive: true });
};

/**
 * Calls `frame` for every frame the canvas can be seen in, with the seconds since the last one, and
 * a context that is cleared and in CSS pixels. Answers how to stop.
 */
export const startCanvas = (
  canvas: HTMLCanvasElement,
  frame: (context: CanvasRenderingContext2D, seconds: number, now: number) => void,
): (() => void) => {
  const context = canvas.getContext("2d")!;
  let request = 0;
  let before = performance.now();
  let seen = true;
  const observer = new IntersectionObserver(([entry]) => (seen = entry!.isIntersecting));
  observer.observe(canvas);

  const tick = (now: number) => {
    request = requestAnimationFrame(tick);
    // A tab that was away does not catch up.
    const seconds = Math.min((now - before) / 1000, 0.1);
    before = now;
    if (!seen) return;
    const { clientWidth: width, clientHeight: height } = canvas;
    const ratio = Math.min(devicePixelRatio, 2);
    if (
      canvas.width !== Math.round(width * ratio) ||
      canvas.height !== Math.round(height * ratio)
    ) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.globalAlpha = 1;
    frame(context, seconds, now);
  };
  request = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(request);
    observer.disconnect();
  };
};
