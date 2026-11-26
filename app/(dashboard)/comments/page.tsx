"use client";

/**
 * Comments
 *
 * Moderate comments on the connected account's own posts: write a comment,
 * reply, hide or unhide, edit our own comments and delete. Instagram's API has
 * no edit call, so Edit posts the new text in the same place and then deletes
 * the old comment; the page says so next to the button.
 */

import { useCallback, useEffect, useState } from "react";
import AccountSelect, { type AccountOption } from "@/components/account-select";

type Post = {
  id: string;
  caption?: string;
  media_type: string;
  media_url?: string;
  thumbnail_url?: string;
  timestamp: string;
  permalink?: string;
  comments_count?: number;
};

type Comment = {
  id: string;
  text: string;
  username?: string;
  timestamp: string;
  hidden?: boolean;
  replies?: { data?: Comment[] };
};

function when(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function snippet(caption?: string) {
  const text = (caption ?? "").replace(/\s+/g, " ").trim();
  return text ? (text.length > 70 ? `${text.slice(0, 70)}…` : text) : "Untitled post";
}

export default function CommentsPage() {
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountId, setAccountId] = useState("");
  const [posts, setPosts] = useState<Post[]>([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [mediaId, setMediaId] = useState("");
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [newComment, setNewComment] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editText, setEditText] = useState("");

  const account = accounts.find((a) => a.id === accountId);
  const ownUsername = account?.username?.toLowerCase() ?? "";
  const post = posts.find((p) => p.id === mediaId);

  useEffect(() => {
    fetch("/api/instagram/accounts")
      .then((r) => r.json())
      .then((payload) => {
        if (!payload.success) return;
        const next: AccountOption[] = payload.data.instagramAccounts ?? [];
        setAccounts(next);
        setAccountId(payload.data.selectedInstagramAccountId || next[0]?.id || "");
      })
      .catch(() => setAccounts([]));
  }, []);

  useEffect(() => {
    if (!accountId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPostsLoading(true);
    fetch(`/api/instagram/posts?instagramAccountId=${accountId}&limit=25`, { cache: "no-store" })
      .then((r) => r.json())
      .then((payload) => {
        const list: Post[] = payload.success ? payload.data : [];
        setPosts(list);
        setMediaId((prev) => (list.some((p) => p.id === prev) ? prev : list[0]?.id ?? ""));
      })
      .catch(() => setPosts([]))
      .finally(() => setPostsLoading(false));
  }, [accountId]);

  const load = useCallback(async () => {
    if (!accountId || !mediaId) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/instagram/comments?instagramAccountId=${accountId}&mediaId=${mediaId}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (data.success) {
        setComments(data.data);
        setError(null);
      } else {
        setError(data.error ?? "Could not load comments");
      }
    } catch {
      setError("Could not load comments");
    } finally {
      setLoading(false);
    }
  }, [accountId, mediaId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function call(method: string, body?: object, query = "") {
    const res = await fetch(`/api/instagram/comments${query}`, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify({ instagramAccountId: accountId, ...body }) : undefined,
    });
    const data = await res.json().catch(() => ({ success: false }));
    if (!data.success) throw new Error(data.error ?? "Request failed");
    return data.data;
  }

  async function run(key: string, done: string, action: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(done);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setBusy(null);
    }
  }

  function postComment() {
    const message = newComment.trim();
    if (!message) return;
    void run("new", "Comment posted", async () => {
      await call("POST", { mediaId, message });
      setNewComment("");
    });
  }

  function sendReply(commentId: string) {
    const message = replyText.trim();
    if (!message) return;
    void run(`reply:${commentId}`, "Reply posted", async () => {
      await call("POST", { commentId, message });
      setReplyText("");
      setReplyTo(null);
    });
  }

  function saveEdit(comment: Comment, parentId: string | null) {
    const message = editText.trim();
    if (!message || message === comment.text) {
      setEditing(null);
      return;
    }
    void run(`edit:${comment.id}`, "Comment edited", async () => {
      await call("POST", parentId ? { commentId: parentId, message } : { mediaId, message });
      await call("DELETE", undefined, `?instagramAccountId=${accountId}&commentId=${comment.id}`);
      setEditing(null);
    });
  }

  function toggleHidden(comment: Comment) {
    void run(`hide:${comment.id}`, comment.hidden ? "Comment shown again" : "Comment hidden", () =>
      call("PATCH", { commentId: comment.id, hide: !comment.hidden })
    );
  }

  function remove(comment: Comment) {
    void run(`delete:${comment.id}`, "Comment deleted", () =>
      call("DELETE", undefined, `?instagramAccountId=${accountId}&commentId=${comment.id}`)
    );
  }

  function row(comment: Comment, parentId: string | null) {
    const own = Boolean(ownUsername) && comment.username?.toLowerCase() === ownUsername;
    const isEditing = editing === comment.id;
    const button =
      "rounded border border-border px-2.5 py-1 text-xs text-muted hover:text-foreground hover:bg-surface-hover disabled:opacity-50";
    return (
      <div key={comment.id} className={parentId ? "ml-6 border-l border-border pl-4" : ""}>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm">
            <span className="font-semibold text-foreground">@{comment.username ?? "unknown"}</span>{" "}
            {own && <span className="text-xs text-muted">(you)</span>}{" "}
            {comment.hidden && <span className="rounded bg-surface-hover px-1.5 py-0.5 text-xs text-muted">Hidden</span>}
          </p>
          <span className="shrink-0 text-xs text-muted">{when(comment.timestamp)}</span>
        </div>

        {isEditing ? (
          <div className="mt-2 space-y-2">
            <textarea
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              rows={2}
              maxLength={2200}
              className="w-full rounded border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-accent/40"
            />
            <p className="text-xs text-muted">
              Instagram does not allow editing a comment, so saving posts your new text and deletes the old comment.
            </p>
            <div className="flex gap-2">
              <button className={button} disabled={busy !== null} onClick={() => saveEdit(comment, parentId)}>
                {busy === `edit:${comment.id}` ? "Saving…" : "Save edit"}
              </button>
              <button className={button} onClick={() => setEditing(null)}>Cancel</button>
            </div>
          </div>
        ) : (
          <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">{comment.text}</p>
        )}

        {!isEditing && (
          <div className="mt-2 flex flex-wrap gap-2">
            {!parentId && (
              <button
                className={button}
                onClick={() => {
                  setReplyTo(replyTo === comment.id ? null : comment.id);
                  setReplyText("");
                }}
              >
                Reply
              </button>
            )}
            {own ? (
              <button
                className={button}
                onClick={() => {
                  setEditing(comment.id);
                  setEditText(comment.text);
                }}
              >
                Edit
              </button>
            ) : (
              <button className={button} disabled={busy !== null} onClick={() => toggleHidden(comment)}>
                {busy === `hide:${comment.id}` ? "Saving…" : comment.hidden ? "Unhide" : "Hide"}
              </button>
            )}
            <button className={button} disabled={busy !== null} onClick={() => remove(comment)}>
              {busy === `delete:${comment.id}` ? "Deleting…" : "Delete"}
            </button>
          </div>
        )}

        {replyTo === comment.id && (
          <div className="mt-2 flex gap-2">
            <input
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && sendReply(comment.id)}
              placeholder={`Reply to @${comment.username ?? ""}`}
              maxLength={2200}
              className="min-w-0 flex-1 rounded border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-accent/40"
            />
            <button className={button} disabled={busy !== null} onClick={() => sendReply(comment.id)}>
              {busy === `reply:${comment.id}` ? "Sending…" : "Send reply"}
            </button>
          </div>
        )}

        {(comment.replies?.data ?? []).length > 0 && (
          <div className="mt-3 space-y-3">
            {[...(comment.replies?.data ?? [])]
              .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
              .map((reply) => row(reply, comment.id))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-foreground">Comments</h1>
          <p className="text-sm text-muted">Write, reply to, hide and delete comments on your own posts.</p>
        </div>
        {accounts.length > 0 && (
          <AccountSelect accounts={accounts} value={accountId} onChange={setAccountId} includeAll={false} />
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="rounded border border-border">
          <div className="border-b border-border px-4 py-3 text-sm font-semibold text-foreground">Your posts</div>
          <div className="max-h-[70dvh] overflow-y-auto">
            {postsLoading && posts.length === 0 && <p className="px-4 py-6 text-sm text-muted">Loading…</p>}
            {!postsLoading && posts.length === 0 && <p className="px-4 py-6 text-sm text-muted">No posts found.</p>}
            {posts.map((p) => (
              <button
                key={p.id}
                onClick={() => setMediaId(p.id)}
                className={`flex w-full items-center gap-3 border-b border-border px-4 py-3 text-left last:border-b-0 ${
                  p.id === mediaId ? "bg-surface-hover" : "hover:bg-surface-hover"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.thumbnail_url ?? p.media_url ?? ""}
                  alt=""
                  className="h-12 w-12 shrink-0 rounded object-cover bg-surface-hover"
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm text-foreground">{snippet(p.caption)}</span>
                  <span className="text-xs text-muted">
                    {when(p.timestamp)} · {p.comments_count ?? 0} comments
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded border border-border p-4">
          {post && (
            <div className="mb-4 flex items-center justify-between gap-3">
              <p className="min-w-0 truncate text-sm font-semibold text-foreground">{snippet(post.caption)}</p>
              {post.permalink && (
                <a href={post.permalink} target="_blank" rel="noopener noreferrer" className="shrink-0 text-xs text-muted underline hover:text-foreground">
                  Open on Instagram
                </a>
              )}
            </div>
          )}

          <div className="mb-5 flex gap-2">
            <input
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && postComment()}
              placeholder="Write a comment on this post"
              maxLength={2200}
              disabled={!mediaId}
              className="min-w-0 flex-1 rounded border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-accent/40"
            />
            <button
              onClick={postComment}
              disabled={!mediaId || busy !== null}
              className="rounded bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {busy === "new" ? "Posting…" : "Post comment"}
            </button>
          </div>

          {notice && <p className="mb-3 text-sm text-success">{notice}</p>}
          {error && <p className="mb-3 text-sm text-error">{error}</p>}

          {loading && comments.length === 0 ? (
            <p className="text-sm text-muted">Loading comments…</p>
          ) : comments.length === 0 ? (
            <p className="text-sm text-muted">No comments on this post yet.</p>
          ) : (
            <div className="space-y-5">{comments.map((c) => row(c, null))}</div>
          )}
        </div>
      </div>
    </div>
  );
}
