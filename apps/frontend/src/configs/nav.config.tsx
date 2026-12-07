import {
	IconAccounts,
	IconActivity,
	IconGrid,
	IconGroup,
	IconInbox,
	IconOverview,
	IconProfitLoss,
	IconRefresh,
	IconSectors,
	IconShield,
	IconTrend,
} from "@connected-repo/ui-mui/kosh/icons";
import { NAV, ROUTES } from "@frontend/copy/nav.copy";
import type { ReactElement } from "react";

export interface NavItem {
	label: string;
	/** Shorter label for the phone tab bar, where space is tight. */
	shortLabel?: string;
	path: string;
	icon: ReactElement;
	/** Shown in the phone's bottom tab bar (four at most). */
	tab?: boolean;
	/** Only for Kosh's reviewers (`corporateActions.canReview`); the server refuses anyone else. */
	reviewersOnly?: boolean;
}

interface NavSection {
	title: string;
	items: NavItem[];
}

/** The app's destinations, in the order and grouping of the design. */
const navSections: NavSection[] = [
	{
		title: NAV.sectionMoney,
		items: [
			{ label: NAV.overview, path: ROUTES.overview, icon: <IconOverview />, tab: true },
			{ label: NAV.holdings, path: ROUTES.holdings, icon: <IconTrend />, tab: true },
			{ label: NAV.pnl, path: ROUTES.pnl, icon: <IconProfitLoss /> },
			{ label: NAV.sectors, path: ROUTES.sectors, icon: <IconSectors /> },
			{ label: NAV.groups, path: ROUTES.groups, icon: <IconGroup />, tab: true },
		],
	},
	{
		title: NAV.sectionPeople,
		items: [
			{
				label: NAV.accounts,
				shortLabel: NAV.accountsShort,
				path: ROUTES.accounts,
				icon: <IconAccounts />,
				tab: true,
			},
			{ label: NAV.shared, path: ROUTES.shared, icon: <IconInbox /> },
			{ label: NAV.access, path: ROUTES.access, icon: <IconGrid /> },
			{ label: NAV.activity, path: ROUTES.activity, icon: <IconActivity /> },
		],
	},
	{
		title: NAV.sectionTeam,
		items: [
			{
				label: NAV.reviewActions,
				path: ROUTES.reviewActions,
				icon: <IconShield />,
				reviewersOnly: true,
			},
			{ label: NAV.feeds, path: ROUTES.feeds, icon: <IconRefresh />, reviewersOnly: true },
			{ label: NAV.sectorDesk, path: ROUTES.sectorDesk, icon: <IconSectors />, reviewersOnly: true },
		],
	},
];

/** The sections a person sees: the reviewers' own only to a reviewer, and no section left empty. */
export const sectionsFor = (canReview: boolean): NavSection[] =>
	navSections
		.map((section) => ({
			...section,
			items: section.items.filter((item) => canReview || !item.reviewersOnly),
		}))
		.filter((section) => section.items.length > 0);

const navItems: NavItem[] = navSections.flatMap((section) => section.items);
export const tabItems: NavItem[] = navItems.filter((item) => item.tab);
/** Destinations a phone reaches from the menu rather than a tab. */
export const menuItemsFor = (canReview: boolean): NavItem[] =>
	sectionsFor(canReview).flatMap((section) => section.items.filter((item) => !item.tab));
