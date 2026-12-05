import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { env } from "@backend/configs/env.config";
import { generatePublicUrl, generateS3Key } from "@backend/utils/cdn.utils";
import { s3Client } from "@backend/utils/s3.client";
import type { z } from "zod";
import type { cdnFileLocatorInput } from "./generate_presigned_url.cdn.services";

export const checkFileExistsInCdnService = async (
	input: z.infer<typeof cdnFileLocatorInput>,
	userId: string,
) => {
	const key = generateS3Key({
		folderName: userId,
		fileName: input.fileName,
		resourceType: input.resourceType,
		id: input.id,
	});

	try {
		await s3Client.send(
			new HeadObjectCommand({
				Bucket: env.S3_BUCKET_NAME,
				Key: key,
			}),
		);
		return { exists: true, key, fetchUrl: generatePublicUrl(key) };
	} catch (error) {
		if (isNotFound(error)) {
			return { exists: false, key, fetchUrl: "" };
		}
		throw error;
	}
};

/** S3 says "no such object" as a NotFound name or a 404 status. */
function isNotFound(error: unknown): boolean {
	if (typeof error !== "object" || error === null) return false;
	if ("name" in error && error.name === "NotFound") return true;
	const meta = "$metadata" in error ? error.$metadata : null;
	return (
		typeof meta === "object" &&
		meta !== null &&
		"httpStatusCode" in meta &&
		meta.httpStatusCode === 404
	);
}
