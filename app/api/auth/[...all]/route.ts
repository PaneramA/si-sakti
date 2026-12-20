import { toNextJsHandler } from "better-auth/next-js";

import { auth } from "@/lib/core/auth";
import { withEmailSignInAudit } from "@/lib/core/auth-audit";

const handlers = toNextJsHandler(auth);

export const GET = handlers.GET;
export const POST = withEmailSignInAudit(handlers.POST);
