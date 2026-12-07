import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Collapse } from "@connected-repo/ui-mui/feedback/Collapse";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { IconChevronDown } from "@connected-repo/ui-mui/kosh/icons";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Broker } from "@connected-repo/zod-schemas/enums.zod";
import { DOWNLOAD_GUIDE } from "@frontend/copy/download-guide.copy";
import { useId, useState } from "react";

interface DownloadGuideProps {
	broker: Broker;
	/** Open from the start: the account has no statements yet. */
	openAtFirst: boolean;
}

/**
 * Which of the broker's files Kosh needs and where its site keeps them, so
 * nobody has to guess. Nothing for a broker with no guide.
 */
export const DownloadGuide = ({ broker, openAtFirst }: DownloadGuideProps) => {
	const guide = DOWNLOAD_GUIDE[broker];
	const [open, setOpen] = useState(openAtFirst);
	const id = useId();
	if (!guide) return null;

	return (
		<SectionCard>
		<Box sx={{ display: "flex", flexDirection: "column", alignItems: "flex-start", textAlign: "left", mt: -1 }}>
			<Button
				variant="text"
				onClick={() => setOpen((was) => !was)}
				aria-expanded={open}
				aria-controls={id}
				endIcon={<IconChevronDown sx={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 150ms" }} />}
				sx={{ px: 0 }}
			>
				{guide.toggle}
			</Button>
			<Collapse in={open} id={id} sx={{ width: "100%" }}>
				<Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, pt: 0.5 }}>
					<Typography variant="body2">{guide.intro}</Typography>
					<Box
						component="ol"
						sx={{
							m: 0,
							pl: 2.5,
							display: "grid",
							gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))", xl: "repeat(4, minmax(0, 1fr))" },
							columnGap: 4,
							rowGap: 1.5,
						}}
					>
						{guide.reports.map((report) => (
							<Box component="li" key={report.name}>
								<Typography variant="body2" sx={{ fontWeight: 700, color: "text.primary" }}>
									{report.name}
									{report.only && (
										<Typography component="span" variant="caption" sx={{ ml: 0.75 }}>
											{report.only}
										</Typography>
									)}
								</Typography>
								<Typography variant="body2">{report.where}</Typography>
								<Typography variant="caption" component="div">
									{report.range}
								</Typography>
								<Typography variant="caption" component="div">
									{report.why}
								</Typography>
							</Box>
						))}
					</Box>
					{guide.notes.map((note) => (
						<Typography key={note} variant="caption" component="p" sx={{ m: 0 }}>
							{note}
						</Typography>
					))}
					<Typography variant="caption" component="p" sx={{ m: 0 }}>
						{guide.notNeeded}
					</Typography>
				</Box>
			</Collapse>
		</Box>
		</SectionCard>
	);
};
