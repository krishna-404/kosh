import { type KeyboardEvent, type MouseEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { MIN_DRAG, rangeFromPixels } from "./line-chart-geometry";

/** On touch a drag reads the chart; pressing and holding this long first makes it pick a period. */
const HOLD_MS = 350;

interface Drag {
	pointerId: number;
	startPx: number;
	armed: boolean;
	timer: ReturnType<typeof setTimeout> | null;
}

interface Options {
	/** Off: no selecting at all (the chart has no `onSelectRange`). */
	enabled: boolean;
	/** Index of the chart's last point. */
	last: number;
	plotWidth: number;
	/** The first and last point picked. */
	onSelect: (from: number, to: number) => void;
}

export interface PointRange {
	from: number;
	to: number;
}

/**
 * Picking a period on the chart: a drag with a mouse or pen; on touch, press
 * and hold, then drag (a plain drag keeps reading values); with the keyboard,
 * Enter or Space at the first day and again at the last. A drag under
 * `MIN_DRAG` px is a click; Escape lets go of a period half picked.
 *
 * Pointer positions are px from the plot's left edge.
 */
export function useChartRange({ enabled, last, plotWidth, onSelect }: Options) {
	const drag = useRef<Drag | null>(null);
	const [dragged, setDragged] = useState<PointRange | null>(null);
	// The first day marked from the keyboard, waiting for the last.
	const [mark, setMark] = useState<number | null>(null);

	const pointAt = (px: number) => Math.min(last, Math.max(0, Math.round((px / Math.max(1, plotWidth)) * last)));
	const stop = () => {
		const d = drag.current;
		if (d?.timer) clearTimeout(d.timer);
		drag.current = null;
		setDragged(null);
	};
	useEffect(
		() => () => {
			const timer = drag.current?.timer;
			if (timer) clearTimeout(timer);
		},
		[],
	);

	const onPointerDown = (event: PointerEvent<HTMLElement>, px: number) => {
		if (!enabled || (event.pointerType === "mouse" && event.button !== 0)) return;
		stop();
		setMark(null);
		const touch = event.pointerType === "touch";
		const d: Drag = { pointerId: event.pointerId, startPx: px, armed: !touch, timer: null };
		if (touch)
			d.timer = setTimeout(() => {
				d.armed = true;
				d.timer = null;
				// Held: the start is shown before the finger moves.
				const start = pointAt(px);
				setDragged({ from: start, to: start });
			}, HOLD_MS);
		// Keep the drag when the pointer leaves the chart before letting go.
		else event.currentTarget.setPointerCapture?.(event.pointerId);
		drag.current = d;
	};

	const onPointerMove = (event: PointerEvent<HTMLElement>, px: number) => {
		const d = drag.current;
		if (!d || d.pointerId !== event.pointerId) return;
		if (!d.armed) {
			// Moved before the hold: this finger is reading values, not picking a period.
			if (Math.abs(px - d.startPx) >= MIN_DRAG) stop();
			return;
		}
		const range = rangeFromPixels(d.startPx, px, plotWidth, last);
		const start = pointAt(d.startPx);
		setDragged(range ?? { from: start, to: start });
	};

	const onPointerUp = (event: PointerEvent<HTMLElement>, px: number) => {
		const d = drag.current;
		if (!d || d.pointerId !== event.pointerId) return;
		const range = d.armed ? rangeFromPixels(d.startPx, px, plotWidth, last) : null;
		stop();
		if (range) onSelect(range.from, range.to);
	};

	/** True when the key was about picking a period (the chart then leaves it alone). */
	const onKey = (event: KeyboardEvent<HTMLElement>, at: number | null): boolean => {
		if (!enabled) return false;
		if (event.key === "Escape") {
			if (mark === null && drag.current === null) return false;
			event.stopPropagation();
			setMark(null);
			stop();
			return true;
		}
		if (event.key !== "Enter" && event.key !== " ") return false;
		event.preventDefault();
		const here = at ?? last;
		if (mark === null) setMark(here);
		else {
			setMark(null);
			if (here !== mark) onSelect(Math.min(here, mark), Math.max(here, mark));
		}
		return true;
	};

	return {
		/** The days being picked, to shade; null when nothing is. */
		picking: (at: number | null): PointRange | null =>
			dragged ?? (mark === null ? null : { from: Math.min(mark, at ?? mark), to: Math.max(mark, at ?? mark) }),
		mark,
		onPointerDown,
		onPointerMove,
		onPointerUp,
		/** The browser took the pointer (a scroll began) or focus left: nothing is picked. */
		cancel: () => {
			setMark(null);
			stop();
		},
		onKey,
		/** A long press on touch would open the browser's menu over the chart. */
		onContextMenu: (event: MouseEvent<HTMLElement>) => {
			if (drag.current) event.preventDefault();
		},
	};
}
