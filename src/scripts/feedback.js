// Pure helpers for tool feedback (also used by unit tests).

export const MAX_FEEDBACK_MESSAGE_LENGTH = 500;

/** Trims a comment, removes control characters and caps its length. */
export function cleanFeedbackMessage(message) {
  return String(message ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/gu, "")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, MAX_FEEDBACK_MESSAGE_LENGTH);
}

/** The exact payload sent to the feedback service. Nothing else is included. */
export function buildFeedbackPayload({ toolId, vote, message }) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(String(toolId ?? ""))) throw new Error("Unknown tool.");
  if (vote !== "yes" && vote !== "no") throw new Error("Choose Yes or No.");
  const cleaned = cleanFeedbackMessage(message);
  return cleaned ? { toolId, vote, message: cleaned } : { toolId, vote };
}

/**
 * Sends feedback to a JSON endpoint. Resolves to true only when the service
 * confirms that the feedback was stored ({ "stored": true }).
 */
export async function sendFeedbackToEndpoint(endpoint, payload, fetchImpl = globalThis.fetch) {
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    credentials: "omit",
    referrerPolicy: "no-referrer"
  });
  if (!response.ok) throw new Error(`Feedback service responded with ${response.status}.`);
  const result = await response.json().catch(() => ({}));
  return result?.stored === true;
}
