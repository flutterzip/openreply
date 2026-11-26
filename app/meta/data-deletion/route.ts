// Meta's data deletion callback (App settings > Basic > Data deletion callback URL).
// Meta POSTs signed_request = <b64url HMAC-SHA256 sig>.<b64url JSON payload>,
// signed with the app secret. We delete what we hold about that person (DM
// logs, their processed comments, raw webhook events naming them) and answer
// with a status URL and confirmation code, as Meta requires.
import { randomBytes } from "node:crypto";
import { parseSignedRequest } from "@/lib/meta/signed-request";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { getBaseUrl } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const secrets = [process.env.FACEBOOK_APP_SECRET, process.env.INSTAGRAM_APP_SECRET].filter(
    (s): s is string => Boolean(s)
  );
  const form = new URLSearchParams(await request.text());
  const data = parseSignedRequest(form.get("signed_request"), secrets);
  const userId = data?.user_id ? String(data.user_id) : "";
  if (!/^\d{1,40}$/.test(userId)) {
    return NextResponse.json({ error: "invalid request" }, { status: 400 });
  }

  const logs = await prisma.dmLog.findMany({
    where: { commenterId: userId },
    select: { commentId: true },
  });
  const commentIds = logs.map((l) => l.commentId);
  const [dm, processed, events] = await prisma.$transaction([
    prisma.dmLog.deleteMany({ where: { commenterId: userId } }),
    prisma.processedComment.deleteMany({ where: { commentId: { in: commentIds } } }),
    prisma.$executeRaw`DELETE FROM "WebhookEvent" WHERE payload::text LIKE ${"%" + userId + "%"}`,
  ]);

  const code = randomBytes(9).toString("base64url");
  console.log(
    JSON.stringify({ evt: "meta_data_deletion", code, dmLogs: dm.count, processed: processed.count, events })
  );
  return NextResponse.json({
    url: `${getBaseUrl()}/data-deletion?code=${code}`,
    confirmation_code: code,
  });
}
