import { apiRoute, requireOrgApi } from "@/lib/api";

export const GET = apiRoute(async () => {
  await requireOrgApi("people.view");
  const csv = [
    "code,full_name,email,phone,designation,department,group,joining_date,status",
    "EMP-2001,Aarav Sharma,aarav.sharma@example.com,+91 9876543210,Software Engineer,Engineering,Engineering,2025-01-15,ACTIVE",
    "EMP-2002,Priya Patel,priya.patel@example.com,+91 9876543211,Product Designer,Design,Design,2025-02-01,ACTIVE",
    ",Rohan Mehta,rohan.mehta@example.com,,Sales Executive,Sales,Sales,2025-03-10,ACTIVE",
  ].join("\n");
  return new Response("\uFEFF" + csv + "\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="attendly-people-template.csv"',
      "Cache-Control": "no-store",
    },
  });
});
