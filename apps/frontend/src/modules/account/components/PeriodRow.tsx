import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { ReactNode } from "react";

/**
 * The line above an account's figures (when prices are from). Over what time
 * they are is the header's, the same on every page.
 */
export const PeriodRow = ({ children }: { children?: ReactNode }) => (
	<Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minHeight: 0 }}>{children}</Box>
);
