import { apiRoute, ok } from "@/lib/api";
import { destroyCurrentSession } from "@/lib/auth";

export const POST = apiRoute(async () => {
  await destroyCurrentSession();
  return ok({ ok: true });
});
