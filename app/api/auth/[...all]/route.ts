import { toNextJsHandler } from "better-auth/next-js";

import { auth } from "@/lib/auth";
import { withEmailSignInAudit } from "@/lib/auth-audit";

const handlers = toNextJsHandler(auth);

export const GET = handlers.GET;
export const POST = withEmailSignInAudit(handlers.POST);
