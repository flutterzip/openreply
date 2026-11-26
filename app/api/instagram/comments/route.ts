// Comment moderation for the connected account's own posts: list, comment or
// reply, hide or unhide, delete. Direct Meta connections only.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getWorkspaceInstagramAccount } from "@/lib/instagram-accounts";
import { createInstagramContext } from "@/lib/instagram/provider";
import {
  canManageWorkspace,
  getCurrentWorkspaceContext,
} from "@/lib/workspace-access";
import * as meta from "@/lib/meta/client";

export const dynamic = "force-dynamic";

type Meta = { accessToken: string; unifiedLogin: boolean };

async function resolve(
  request: NextRequest,
  accountId: string | null,
  needsManage: boolean
): Promise<{ auth: Meta } | { error: NextResponse }> {
  const context = await getCurrentWorkspaceContext();
  if (!context) {
    return { error: NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 }) };
  }
  if (needsManage && !canManageWorkspace(context.role)) {
    return {
      error: NextResponse.json(
        { success: false, error: "Only owners and admins can moderate comments" },
        { status: 403 }
      ),
    };
  }
  const account = await getWorkspaceInstagramAccount(context.workspaceId, accountId);
  if (!account) {
    return {
      error: NextResponse.json(
        { success: false, error: "Connect an Instagram account first." },
        { status: 400 }
      ),
    };
  }
  const ig = await createInstagramContext(account);
  if (ig.provider !== "META") {
    return {
      error: NextResponse.json(
        { success: false, error: "Comment moderation needs a direct Meta connection." },
        { status: 400 }
      ),
    };
  }
  return { auth: { accessToken: ig.accessToken, unifiedLogin: ig.unifiedLogin } };
}

function failure(err: unknown) {
  const message = err instanceof Error ? err.message.replace(/ \[code=.*$/, "") : "Request failed";
  console.error("[Comments] Error:", err);
  return NextResponse.json({ success: false, error: message }, { status: 502 });
}

const idPattern = /^[0-9_]{5,40}$/;

export async function GET(request: NextRequest) {
  const mediaId = request.nextUrl.searchParams.get("mediaId") ?? "";
  if (!idPattern.test(mediaId)) {
    return NextResponse.json({ success: false, error: "Choose a post" }, { status: 400 });
  }
  const r = await resolve(request, request.nextUrl.searchParams.get("instagramAccountId"), false);
  if ("error" in r) return r.error;
  try {
    return NextResponse.json({ success: true, data: await meta.getCommentsForModeration(r.auth, mediaId) });
  } catch (err) {
    return failure(err);
  }
}

const postSchema = z
  .object({
    instagramAccountId: z.string().optional().nullable(),
    mediaId: z.string().regex(idPattern).optional(),
    commentId: z.string().regex(idPattern).optional(),
    message: z.string().trim().min(1).max(2200),
  })
  .refine((d) => Boolean(d.mediaId) !== Boolean(d.commentId), {
    message: "Send either a post or a comment to reply to",
  });

/** A new comment on a post (mediaId) or a reply to a comment (commentId). */
export async function POST(request: NextRequest) {
  const parsed = postSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "Invalid input" }, { status: 400 });
  }
  const d = parsed.data;
  const r = await resolve(request, d.instagramAccountId ?? null, true);
  if ("error" in r) return r.error;
  try {
    const result = d.commentId
      ? await meta.sendCommentReply(r.auth, d.commentId, d.message)
      : await meta.createMediaComment(r.auth, d.mediaId!, d.message);
    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    return failure(err);
  }
}

const patchSchema = z.object({
  instagramAccountId: z.string().optional().nullable(),
  commentId: z.string().regex(idPattern),
  hide: z.boolean(),
});

export async function PATCH(request: NextRequest) {
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "Invalid input" }, { status: 400 });
  }
  const r = await resolve(request, parsed.data.instagramAccountId ?? null, true);
  if ("error" in r) return r.error;
  try {
    return NextResponse.json({
      success: true,
      data: await meta.setCommentHidden(r.auth, parsed.data.commentId, parsed.data.hide),
    });
  } catch (err) {
    return failure(err);
  }
}

export async function DELETE(request: NextRequest) {
  const commentId = request.nextUrl.searchParams.get("commentId") ?? "";
  if (!idPattern.test(commentId)) {
    return NextResponse.json({ success: false, error: "Invalid input" }, { status: 400 });
  }
  const r = await resolve(request, request.nextUrl.searchParams.get("instagramAccountId"), true);
  if ("error" in r) return r.error;
  try {
    return NextResponse.json({ success: true, data: await meta.deleteComment(r.auth, commentId) });
  } catch (err) {
    return failure(err);
  }
}
