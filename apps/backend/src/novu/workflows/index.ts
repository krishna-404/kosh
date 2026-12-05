import { accessSharedWorkflow } from "./access_shared.workflow";
import { activityWorkflow } from "./activity.workflow";
import { authEmailWorkflow } from "./auth_email.workflow";
import { userCreatedWorkflow } from "./user_created.workflow";

export const novuWorkflows = [
	userCreatedWorkflow,
	activityWorkflow,
	accessSharedWorkflow,
	authEmailWorkflow,
];
