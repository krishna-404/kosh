/**
 * Tells Novu to read the workflows from our bridge: the one request the
 * `novu sync` CLI makes (`POST /v1/bridge/sync?source=cli` with the bridge
 * URL, authorised by the secret key). Done here with `fetch` because
 * `npx -y novu@latest` downloaded the whole CLI into every new container on
 * every start; Swarm keeps stopped containers, and on 2026-11-05 those
 * copies filled the server's disk (ENOSPC) after a day of deploys.
 */
export const syncNovuBridge = async (input: {
	apiUrl: string;
	bridgeUrl: string;
	secretKey: string;
	timeoutMs?: number;
}): Promise<{ status: number; body: string }> => {
	const response = await fetch(
		`${input.apiUrl.replace(/\/$/, "")}/v1/bridge/sync?source=cli`,
		{
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `ApiKey ${input.secretKey}`,
			},
			body: JSON.stringify({ bridgeUrl: input.bridgeUrl }),
			// Novu calls the bridge back before answering, which can take a while.
			signal: AbortSignal.timeout(input.timeoutMs ?? 120_000),
		},
	);
	const body = await response.text();
	if (!response.ok) {
		throw new Error(
			`Novu sync answered ${response.status}: ${body.slice(0, 500)}`,
		);
	}
	return { status: response.status, body: body.slice(0, 500) };
};
