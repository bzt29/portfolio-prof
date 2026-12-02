import { NextRequest, NextResponse } from "next/server";
import {
  ContactDeliveryError,
  ContactService,
} from "@/services/contactService";
import { validateEmail, validateLength } from "@/utils/validation";

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 5;
const rateLimitMap = new Map<string, number[]>();

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;

  for (const [key, timestamps] of rateLimitMap.entries()) {
    const recent = timestamps.filter((ts) => ts > windowStart);
    if (recent.length === 0) {
      rateLimitMap.delete(key);
    } else {
      rateLimitMap.set(key, recent);
    }
  }

  const hits = rateLimitMap.get(ip) || [];
  if (hits.length >= RATE_LIMIT_MAX_REQUESTS) {
    return true;
  }

  hits.push(now);
  rateLimitMap.set(ip, hits);
  return false;
}

export async function POST(request: NextRequest) {
  try {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { success: false, error: "Format payload JSON tidak valid." },
        { status: 400 }
      );
    }

    // Honeypot anti-spam trap: silently accept bot submissions without sending
    if (typeof body.website === "string" && body.website.trim().length > 0) {
      return NextResponse.json({
        success: true,
        message: "Message received",
      });
    }

    const clientIp = getClientIp(request);
    if (isRateLimited(clientIp)) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Terlalu banyak percobaan pengiriman. Silakan tunggu beberapa menit lalu coba lagi.",
        },
        { status: 429 }
      );
    }

    const name = typeof body.name === "string" ? body.name : "";
    const email = typeof body.email === "string" ? body.email : "";
    const subject =
      typeof body.subject === "string" && body.subject.trim().length > 0
        ? body.subject
        : "Portfolio Contact Inquiry";
    const message = typeof body.message === "string" ? body.message : "";

    if (!validateLength(name, 2, 100)) {
      return NextResponse.json(
        { success: false, error: "Nama harus terdiri dari 2–100 karakter." },
        { status: 400 }
      );
    }

    if (!validateEmail(email)) {
      return NextResponse.json(
        { success: false, error: "Alamat email tidak valid." },
        { status: 400 }
      );
    }

    if (!validateLength(subject, 1, 150)) {
      return NextResponse.json(
        { success: false, error: "Subjek maksimal 150 karakter." },
        { status: 400 }
      );
    }

    if (!validateLength(message, 5, 5000)) {
      return NextResponse.json(
        { success: false, error: "Pesan harus terdiri dari 5–5000 karakter." },
        { status: 400 }
      );
    }

    const result = await ContactService.sendMessage({
      name: name.trim(),
      email: email.trim(),
      subject: subject.trim(),
      message: message.trim(),
    });

    return NextResponse.json({
      success: true,
      message: "Email berhasil dikirim.",
      data: result,
    });
  } catch (error) {
    if (error instanceof ContactDeliveryError) {
      return NextResponse.json(
        {
          success: false,
          error: error.message,
          code: error.code,
        },
        { status: error.statusCode }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Internal server error",
      },
      { status: 500 }
    );
  }
}
