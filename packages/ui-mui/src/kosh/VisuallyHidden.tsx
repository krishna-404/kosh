import Box from "@mui/material/Box";
import type { ReactNode } from "react";

/** Read by screen readers, never seen: names a control whose face says only part of it. */
export const VisuallyHidden = ({ children }: { children: ReactNode }) => (
	<Box
		component="span"
		sx={{
			position: "absolute",
			width: "1px",
			height: "1px",
			margin: "-1px",
			padding: 0,
			border: 0,
			overflow: "hidden",
			clip: "rect(0 0 0 0)",
			clipPath: "inset(50%)",
			whiteSpace: "nowrap",
		}}
	>
		{children}
	</Box>
);
