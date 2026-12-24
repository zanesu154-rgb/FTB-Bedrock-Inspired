import { useLayoutEffect, useRef, useState } from "react";

/** The largest scale, in quarter steps, at which something this wide fits its place. Measured, because a phone's zoom and a dialog's edges cannot be guessed. */
export function useFitScale(width: number, most = 3) {
  const place = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const element = place.current;
    if (!element) return;
    const measure = () => {
      const style = getComputedStyle(element);
      setRoom(element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { place, scale: Math.min(most, Math.max(0.25, Math.floor((room || 280) / width * 4) / 4)) };
}
