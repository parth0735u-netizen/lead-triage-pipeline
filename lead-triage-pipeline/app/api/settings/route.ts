import { NextResponse } from "next/server";
import { z } from "zod";
import { assertSafeUrl } from "@/lib/enrich";
import { getWebhookUrl, setWebhookUrl } from "@/lib/webhook";

export const runtime = "nodejs";

export async function GET() {
  try {
    return NextResponse.json({
      webhook_url: await getWebhookUrl(),
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to read settings" },
      { status: 500 }
    );
  }
}

const BodySchema = z.object({
  webhook_url: z.string().trim().max(2000),
});

export async function PUT(req: Request) {
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));

  if (!parsed.success) {
    return NextResponse.json(
      { error: "webhook_url must be a string" },
      { status: 400 }
    );
  }

  const url = parsed.data.webhook_url;

  if (url === "") {
    await setWebhookUrl("");
    return NextResponse.json({ webhook_url: null });
  }

  try {
    await assertSafeUrl(url);
  } catch (error) {
    return NextResponse.json(
      { error: `Unsafe or invalid URL: ${(error as Error).message}` },
      { status: 400 }
    );
  }

  try {
    await setWebhookUrl(url);
    return NextResponse.json({ webhook_url: url });
  } catch {
    return NextResponse.json(
      { error: "Failed to save webhook URL" },
      { status: 500 }
    );
  }
}