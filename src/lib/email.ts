
/**
 * Email and messaging integration interfaces.
 *
 * No provider is required to run Attendly. When RESEND_API_KEY is set, mail is
 * sent through Resend's HTTP API; otherwise messages are logged to the server
 * console so development and tests stay predictable.
 */

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailProvider {
  name: string;
  send(message: EmailMessage): Promise<{ id: string }>;
}

class LogEmailProvider implements EmailProvider {
  name = "console";
  async send(message: EmailMessage) {
    console.info(`[email:console] to=${message.to} subject=${JSON.stringify(message.subject)}`);
    return { id: `log_${Date.now()}` };
  }
}

class ResendEmailProvider implements EmailProvider {
  name = "resend";
  constructor(private apiKey: string, private from: string) {}
  async send(message: EmailMessage) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: this.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Resend error ${res.status}: ${body.slice(0, 200)}`);
    }
    const data = (await res.json()) as { id?: string };
    return { id: data.id ?? `resend_${Date.now()}` };
  }
}

export function getEmailProvider(): EmailProvider {
  const key = process.env.RESEND_API_KEY;
  if (key) {
    return new ResendEmailProvider(key, process.env.EMAIL_FROM || "Attendly <onboarding@resend.dev>");
  }
  return new LogEmailProvider();
}

export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

export async function sendEmail(message: EmailMessage): Promise<{ id: string } | null> {
  try {
    return await getEmailProvider().send(message);
  } catch (e) {
    console.error("[email] send failed:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Messaging interface (SMS / WhatsApp) for future providers. */
export interface MessagingProvider {
  name: string;
  send(to: string, text: string): Promise<{ id: string }>;
}

export function getMessagingProvider(): MessagingProvider | null {
  // No messaging provider is configured by default. Implement this interface
  // and return it here to enable SMS or WhatsApp notifications.
  return null;
}

/** Absolute URL helper for links inside notifications and emails. */
export function appUrl(path = ""): string {
  const base = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  return path.startsWith("/") ? `${base}${path}` : `${base}/${path}`;
}
