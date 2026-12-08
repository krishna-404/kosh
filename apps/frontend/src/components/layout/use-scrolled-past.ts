import { useEffect, useState } from "react";

/** True once `marker` has scrolled up past `offset` pixels from the top. */
export const useScrolledPast = (marker: HTMLElement | null, offset: number): boolean => {
	const [past, setPast] = useState(false);
	useEffect(() => {
		if (!marker || typeof IntersectionObserver === "undefined") return;
		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry) setPast(!entry.isIntersecting && entry.boundingClientRect.top < offset);
			},
			{ rootMargin: `-${offset}px 0px 0px 0px` },
		);
		observer.observe(marker);
		return () => observer.disconnect();
	}, [marker, offset]);
	return past;
};
