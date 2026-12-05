import {
	type ConnectableBroker,
	isConnectableBroker,
} from "@connected-repo/zod-schemas/kosh/connections.zod";
import type { BrokerConnector } from "./broker.connector";
import { dhanConnector } from "./dhan/dhan.connector";

/**
 * Every broker Kosh can connect to, by broker. Adding one: a connector in
 * `brokers/<broker>/`, a line here, and its name in `CONNECTABLE_BROKERS`
 * (`@connected-repo/zod-schemas/kosh/connections.zod`) — the type checker
 * then asks for the rest (its client id rule, its words on screen).
 */
const CONNECTORS: Record<ConnectableBroker, BrokerConnector> = {
	dhan: dhanConnector,
};

/** The connector for an account's broker, or null when that broker can't be connected. */
export const connectorFor = (broker: string): BrokerConnector | null =>
	isConnectableBroker(broker) ? CONNECTORS[broker] : null;
