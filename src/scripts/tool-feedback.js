// Wires up the "Did this tool work for you?" widget.
// Feedback is enabled when either:
//  - PUBLIC_FEEDBACK_ENDPOINT is set at build time (see README), or
//  - a page script defines window.zeftoraFeedbackProvider({ toolId, vote, message }).
// The widget only says "Thanks" after the service confirms the feedback was stored.
import { trackEvent } from "./analytics.js";
import { buildFeedbackPayload, sendFeedbackToEndpoint } from "./feedback.js";

function resolveProvider(section) {
  if (typeof globalThis.zeftoraFeedbackProvider === "function") {
    return async (payload) => {
      const result = await globalThis.zeftoraFeedbackProvider(payload);
      return result === true || result?.stored === true;
    };
  }
  const endpoint = section.dataset.feedbackEndpoint;
  if (endpoint) return (payload) => sendFeedbackToEndpoint(endpoint, payload);
  return null;
}

if (typeof document !== "undefined") {
  for (const section of document.querySelectorAll(".tool-feedback")) {
    const toolId = document.body.dataset.toolId;
    const provider = resolveProvider(section);
    if (!provider || !toolId) continue;

    const status = section.querySelector("[data-feedback-status]");
    const voteButtons = [...section.querySelectorAll("[data-feedback-vote]")];
    const form = section.querySelector("[data-feedback-form]");
    const label = section.querySelector("[data-feedback-label]");
    const message = section.querySelector("[data-feedback-message]");
    const submit = section.querySelector("[data-feedback-submit]");
    let vote = null;
    let sending = false;

    section.hidden = false;
    for (const button of voteButtons) {
      button.disabled = false;
      button.addEventListener("click", () => {
        if (sending) return;
        vote = button.dataset.feedbackVote;
        for (const candidate of voteButtons) candidate.setAttribute("aria-pressed", String(candidate === button));
        label.textContent = vote === "no" ? "What went wrong? (optional)" : "Anything we could improve? (optional)";
        form.hidden = false;
        message.focus();
      });
    }

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (sending || !vote) return;
      sending = true;
      submit.disabled = true;
      for (const button of voteButtons) button.disabled = true;
      status.textContent = "Sending feedback…";
      try {
        const stored = await provider(buildFeedbackPayload({ toolId, vote, message: message.value }));
        if (!stored) throw new Error("Feedback storage was not confirmed.");
        trackEvent("feedback_submitted", { toolId, feedbackVote: vote });
        status.textContent = "Thanks for your feedback.";
        form.hidden = true;
        section.dataset.submitted = "true";
      } catch (error) {
        console.warn("Feedback could not be confirmed as saved.", error);
        status.textContent = "Feedback could not be saved. Please try again later.";
        submit.disabled = false;
        for (const button of voteButtons) button.disabled = false;
      } finally {
        sending = false;
      }
    });
  }
}
