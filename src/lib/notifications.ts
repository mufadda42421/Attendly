import type { NotificationType } from "@prisma/client";
import { prisma } from "./prisma";
import { sendEmail, type EmailMessage } from "./email";

interface NotifyInput {
  orgId?: string | null;
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
  email?: { to?: string | null; subject?: string; text?: string };
}

/** Create an in-app notification and, when enabled for the organization, send an email. */
export async function notifyUser(input: NotifyInput): Promise<void> {
  try {
    await prisma.notification.create({
      data: {
        orgId: input.orgId ?? null,
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body ?? null,
        link: input.link ?? null,
      },
    });
  } catch (e) {
    console.error("[notify] failed to create notification", e instanceof Error ? e.message : e);
  }

  if (input.email && process.env.RESEND_API_KEY) {
    let enabled = true;
    if (input.orgId) {
      const org = await prisma.organization.findUnique({ where: { id: input.orgId }, select: { settings: true } });
      const settings = (org?.settings ?? {}) as { notifications?: { emailEnabled?: boolean } };
      enabled = Boolean(settings.notifications?.emailEnabled);
    }
    if (enabled) {
      const user = await prisma.user.findUnique({ where: { id: input.userId }, select: { email: true } });
      const to = input.email.to ?? user?.email;
      if (to) {
        const message: EmailMessage = {
          to,
          subject: input.email.subject ?? input.title,
          text: input.email.text ?? `${input.title}${input.body ? `\n\n${input.body}` : ""}`,
        };
        await sendEmail(message);
      }
    }
  }
}

/** Notify the login user linked to a Person profile (staff self-service, students, parents). */
export async function notifyPerson(
  personId: string,
  input: Omit<NotifyInput, "userId" | "orgId"> & { orgId?: string | null },
): Promise<void> {
  const memberships = await prisma.membership.findMany({
    where: { personId, status: "ACTIVE", userId: { not: null } },
    select: { userId: true, orgId: true },
  });
  for (const m of memberships) {
    if (!m.userId) continue;
    await notifyUser({ ...input, userId: m.userId, orgId: input.orgId ?? m.orgId });
  }
}
