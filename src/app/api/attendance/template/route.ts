import { apiRoute, requireOrgApi } from "@/lib/api";

export const GET = apiRoute(async () => {
  await requireOrgApi("attendance.view");
  const csv = [
    "date,person_code,status,check_in,check_out,note",
    "2026-12-24,EMP-1001,PRESENT,09:02,17:35,",
    "2026-12-24,EMP-1002,LATE,09:40,17:30,Traffic delay",
    "2026-12-24,EMP-1003,ABSENT,,,Sick",
    "2026-12-24,EMP-1004,ON_LEAVE,,,Approved annual leave",
  ].join("\n");
  return new Response("\uFEFF" + csv + "\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="attendly-attendance-template.csv"',
      "Cache-Control": "no-store",
    },
  });
});
