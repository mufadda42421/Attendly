import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodSchema } from "zod";
import { getAuth } from "./auth";
import { getOptionalOrgContext, LimitError, type OrgContext } from "./org";
import type { Permission } from "./rbac";
import type { FeatureKey } from "./org-presets";
import { getClientInfo } from "./auth";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
    public code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function ok<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function fail(status: number, message: string, details?: unknown, code?: string) {
  return NextResponse.json({ error: message, details, code }, { status });
}

function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function errorResponse(e: unknown) {
  if (e instanceof ApiError) {
    return fail(e.status, e.message, e.details, e.code);
  }
  if (e instanceof ZodError) {
    const first = e.issues[0];
    return fail(422, first ? `${first.path.join(".") || "Input"}: ${first.message}` : "Invalid input", e.issues.map((i) => ({ path: i.path.join("."), message: i.message, code: i.code })), "VALIDATION");
  }
  if (e instanceof LimitError) {
    return fail(403, e.message, { limitKey: e.limitKey, limit: e.limit }, "PLAN_LIMIT");
  }
  // Prisma known errors
  const code = (e as { code?: string })?.code;
  if (code === "P2002") {
    return fail(409, "A record with the same unique value already exists.", (e as { meta?: unknown }).meta, "DUPLICATE");
  }
  if (code === "P2025") {
    return fail(404, "The record was not found.", undefined, "NOT_FOUND");
  }
  console.error("[api] unhandled error:", e);
  return fail(500, "Something went wrong on the server. Please try again.", undefined, "SERVER");
}

type RouteCtx = { params: Promise<Record<string, string>> };

/** Wrap a route handler with CSRF origin check and consistent error responses. */
export function apiRoute(fn: (req: NextRequest, ctx: RouteCtx) => Promise<Response>) {
  return async (req: NextRequest, ctx: RouteCtx): Promise<Response> => {
    try {
      if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && !sameOrigin(req)) {
        return fail(403, "Cross-origin requests are not allowed.", undefined, "CSRF");
      }
      return await fn(req, ctx);
    } catch (e) {
      return errorResponse(e);
    }
  };
}

/** Parse and validate a JSON body. */
export async function readJson<T>(req: NextRequest, schema: ZodSchema<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, "Request body must be valid JSON.");
  }
  return schema.parse(raw);
}

/** Require a signed-in user. */
export async function requireUserApi() {
  const auth = await getAuth();
  if (!auth) throw new ApiError(401, "You must sign in to do that.", undefined, "UNAUTHENTICATED");
  return auth;
}

/** Require a signed-in user with an active organization, optional permission and feature gate. */
export async function requireOrgApi(
  permission?: Permission,
  opts?: { feature?: FeatureKey },
): Promise<OrgContext> {
  await requireUserApi();
  const ctx = await getOptionalOrgContext();
  if (!ctx) throw new ApiError(400, "No active organization. Create or select an organization first.", undefined, "NO_ORG");
  if (permission && !ctx.can(permission)) {
    throw new ApiError(403, "You do not have permission to do that.", { permission }, "FORBIDDEN");
  }
  if (opts?.feature) assertFeature(ctx, opts.feature);
  return ctx;
}

export function assertFeature(ctx: OrgContext, feature: FeatureKey) {
  if (!ctx.hasFeature(feature)) {
    throw new ApiError(403, "This feature is not available on your current plan or organization settings.", { feature }, "FEATURE_LOCKED");
  }
}

export async function clientInfo() {
  return getClientInfo();
}
