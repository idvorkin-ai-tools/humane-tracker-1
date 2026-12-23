import { useEffect, useState } from "react";
import { toDateString } from "../repositories";

/**
 * Today as YYYY-MM-DD, kept current while the app stays open: checked at local
 * midnight, and when the app is shown again because timers stop while a phone
 * sleeps.
 */
export function useToday(): string {
	const [today, setToday] = useState(() => toDateString(new Date()));

	useEffect(() => {
		let timer: ReturnType<typeof setTimeout>;

		const refresh = () => {
			const now = new Date();
			setToday(toDateString(now));
			const midnight = new Date(
				now.getFullYear(),
				now.getMonth(),
				now.getDate() + 1,
			);
			clearTimeout(timer);
			timer = setTimeout(refresh, midnight.getTime() - now.getTime());
		};

		refresh();
		document.addEventListener("visibilitychange", refresh);
		return () => {
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", refresh);
		};
	}, []);

	return today;
}
