// Feedback collector for the "Did this tool work for you?" widget.
// A Cloudflare Worker that accepts POST { toolId, vote, message? } from the
// site's own origin and stores it in a Cloudflare D1 (SQLite) database.
// It deliberately stores no IP address, user agent, cookie or file data.
//
// NOT DEPLOYED. See ../README.md for setup steps.

const TOOL_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const MAX_MESSAGE = 500;
const MAX_BODY_BYTES = 2048;

function corsHeaders(env) {
  return {
    "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin"
  };
}

function json(body, status, env) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...corsHeaders(env) }
  });
}

/** Returns a clean feedback record, or null when the request is invalid. */
export function validateFeedback(body) {
  if (!body || typeof body !== "object") return null;
  const { toolId, vote, message } = body;
  if (typeof toolId !== "string" || toolId.length > 60 || !TOOL_ID.test(toolId)) return null;
  if (vote !== "yes" && vote !== "no") return null;
  if (message !== undefined && typeof message !== "string") return null;
  const cleaned = (message ?? "").replace(/[\u0000-\u001F\u007F]/gu, " ").replace(/\s+/gu, " ").trim().slice(0, MAX_MESSAGE);
  return { toolId, vote, message: cleaned || null };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    if (request.method === "OPTIONS") {
      return new Response(null, { status: origin === env.ALLOWED_ORIGIN ? 204 : 403, headers: corsHeaders(env) });
    }
    if (request.method !== "POST") return json({ stored: false, error: "method_not_allowed" }, 405, env);
    if (origin !== env.ALLOWED_ORIGIN) return json({ stored: false, error: "forbidden_origin" }, 403, env);
    if (!(request.headers.get("Content-Type") ?? "").startsWith("application/json")) {
      return json({ stored: false, error: "unsupported_media_type" }, 415, env);
    }

    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json({ stored: false, error: "too_large" }, 413, env);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ stored: false, error: "invalid_json" }, 400, env);
    }
    const record = validateFeedback(body);
    if (!record) return json({ stored: false, error: "invalid_feedback" }, 400, env);

    try {
      await env.DB.prepare("INSERT INTO feedback (tool_id, vote, message, created_at) VALUES (?1, ?2, ?3, ?4)")
        .bind(record.toolId, record.vote, record.message, new Date().toISOString())
        .run();
    } catch (error) {
      console.error("Could not store feedback", error);
      return json({ stored: false, error: "storage_failed" }, 500, env);
    }
    return json({ stored: true }, 201, env);
  }
};
