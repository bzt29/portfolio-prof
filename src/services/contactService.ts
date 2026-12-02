import nodemailer from "nodemailer";
import type {
  ContactMessageRequest,
  ContactMessageResponse,
  EmailProvider,
} from "@/types";
import { escapeHtml, sanitizeHeaderValue } from "@/utils/validation";

export class ContactDeliveryError extends Error {
  public readonly code: "NOT_CONFIGURED" | "DELIVERY_FAILED";
  public readonly statusCode: number;

  constructor(
    message: string,
    code: "NOT_CONFIGURED" | "DELIVERY_FAILED",
    statusCode: number
  ) {
    super(message);
    this.name = "ContactDeliveryError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

interface NormalizedPayload {
  name: string;
  email: string;
  subject: string;
  message: string;
  recipientEmail: string;
  text: string;
  html: string;
}

function buildEmailContent(payload: ContactMessageRequest): NormalizedPayload {
  const name = sanitizeHeaderValue(payload.name);
  const email = sanitizeHeaderValue(payload.email);
  const subject = sanitizeHeaderValue(
    payload.subject || `Portfolio Inquiry from ${name}`
  );
  const message = payload.message.trim();
  const recipientEmail = (
    process.env.CONTACT_TO_EMAIL ||
    process.env.NEXT_PUBLIC_DEV_EMAIL ||
    "afizmuhammad132@gmail.com"
  ).trim();

  const text = [
    `Pesan baru dari form kontak portofolio`,
    ``,
    `Nama    : ${name}`,
    `Email   : ${email}`,
    `Subjek  : ${subject}`,
    ``,
    `Pesan:`,
    message,
  ].join("\n");

  const safeMessageHtml = escapeHtml(message).replace(/\r?\n/g, "<br />");
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; color: #0f172a;">
      <h2 style="margin: 0 0 16px; font-size: 18px; color: #0f172a;">Pesan Baru dari Portofolio</h2>
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 14px;">
        <tr>
          <td style="padding: 6px 0; color: #475569; width: 90px;"><strong>Nama</strong></td>
          <td style="padding: 6px 0;">${escapeHtml(name)}</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #475569;"><strong>Email</strong></td>
          <td style="padding: 6px 0;"><a href="mailto:${escapeHtml(email)}" style="color: #0284c7;">${escapeHtml(email)}</a></td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #475569;"><strong>Subjek</strong></td>
          <td style="padding: 6px 0;">${escapeHtml(subject)}</td>
        </tr>
      </table>
      <div style="padding: 16px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 14px; line-height: 1.6;">
        ${safeMessageHtml}
      </div>
      <p style="margin: 16px 0 0; font-size: 12px; color: #64748b;">
        Balas email ini untuk langsung merespons ${escapeHtml(name)} (${escapeHtml(email)}).
      </p>
    </div>
  `.trim();

  return {
    name,
    email,
    subject,
    message,
    recipientEmail,
    text,
    html,
  };
}

async function sendViaSmtp(
  content: NormalizedPayload
): Promise<string | null> {
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  if (!user || !pass) return null;

  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT) || 465;
  const secure = process.env.SMTP_SECURE
    ? process.env.SMTP_SECURE === "true"
    : port === 465;
  const from =
    process.env.SMTP_FROM?.trim() || `"Portfolio Contact" <${user}>`;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  const info = await transporter.sendMail({
    from,
    to: content.recipientEmail,
    replyTo: { name: content.name, address: content.email },
    subject: `[Portfolio] ${content.subject}`,
    text: content.text,
    html: content.html,
  });

  return info.messageId || `smtp_${Date.now()}`;
}

async function sendViaResend(
  content: NormalizedPayload,
  apiKey: string
): Promise<string | null> {
  const from =
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "Portfolio Contact <onboarding@resend.dev>";

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      from,
      to: [content.recipientEmail],
      reply_to: content.email,
      subject: `[Portfolio] ${content.subject}`,
      text: content.text,
      html: content.html,
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      `Resend API error (${response.status}): ${data?.message || response.statusText}`
    );
  }

  return data?.id || `resend_${Date.now()}`;
}

async function sendViaFormspree(
  content: NormalizedPayload,
  formId: string
): Promise<string | null> {
  const response = await fetch(`https://formspree.io/f/${formId}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      name: content.name,
      email: content.email,
      subject: content.subject,
      message: content.message,
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      `Formspree API error (${response.status}): ${data?.error || response.statusText}`
    );
  }

  return `formspree_${Date.now()}`;
}

async function sendViaWeb3Forms(
  content: NormalizedPayload,
  accessKey: string
): Promise<string | null> {
  const response = await fetch("https://api.web3forms.com/submit", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      access_key: accessKey,
      name: content.name,
      email: content.email,
      subject: `[Portfolio] ${content.subject}`,
      message: content.message,
      from_name: `${content.name} (Portfolio)`,
      reply_to: content.email,
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.success) {
    throw new Error(
      `Web3Forms API error (${response.status}): ${data?.message || response.statusText}`
    );
  }

  return data?.data?.id || `web3forms_${Date.now()}`;
}

export class ContactService {
  /**
   * Returns which email transports currently have credentials configured.
   */
  public static getConfiguredProviders(): EmailProvider[] {
    const providers: EmailProvider[] = [];
    if (process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()) {
      providers.push("smtp");
    }
    if (process.env.RESEND_API_KEY?.trim()) {
      providers.push("resend");
    }
    if (process.env.FORMSPREE_KEY?.trim()) {
      providers.push("formspree");
    }
    if (process.env.WEB3FORMS_ACCESS_KEY?.trim()) {
      providers.push("web3forms");
    }
    return providers;
  }

  /**
   * Sends a contact inquiry through the first configured provider that succeeds.
   */
  public static async sendMessage(
    payload: ContactMessageRequest
  ): Promise<ContactMessageResponse> {
    const content = buildEmailContent(payload);
    const configured = this.getConfiguredProviders();

    if (configured.length === 0) {
      throw new ContactDeliveryError(
        "Layanan pengiriman email belum dikonfigurasi di server. Silakan hubungi langsung melalui email atau WhatsApp.",
        "NOT_CONFIGURED",
        503
      );
    }

    const errors: string[] = [];

    for (const provider of configured) {
      try {
        let messageId: string | null = null;

        if (provider === "smtp") {
          messageId = await sendViaSmtp(content);
        } else if (provider === "resend") {
          messageId = await sendViaResend(
            content,
            process.env.RESEND_API_KEY!.trim()
          );
        } else if (provider === "formspree") {
          messageId = await sendViaFormspree(
            content,
            process.env.FORMSPREE_KEY!.trim()
          );
        } else if (provider === "web3forms") {
          messageId = await sendViaWeb3Forms(
            content,
            process.env.WEB3FORMS_ACCESS_KEY!.trim()
          );
        }

        if (messageId) {
          return {
            messageId,
            delivered: true,
            provider,
          };
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[ContactService:${provider}] delivery failed:`, msg);
        errors.push(`${provider}: ${msg}`);
      }
    }

    throw new ContactDeliveryError(
      "Gagal mengirim email melalui server saat ini. Silakan coba lagi atau kirim langsung via aplikasi email.",
      "DELIVERY_FAILED",
      502
    );
  }
}
