import { trackEvent } from "./analytics.js";

if (typeof document !== "undefined") {
  for (const section of document.querySelectorAll(".tool-feedback")) {
    const status = section.querySelector("[data-feedback-status]");
    const buttons = [...section.querySelectorAll("[data-feedback-vote]")];
    const toolId = document.body.dataset.toolId;
    const provider = globalThis.zeftoraFeedbackProvider;
    if (typeof provider !== "function" || !toolId) continue;
    section.hidden = false;

    for (const button of buttons) {
      button.disabled = false;
      button.addEventListener("click", async () => {
        if (buttons.some((candidate) => candidate.disabled)) return;
        for (const candidate of buttons) candidate.disabled = true;
        status.textContent = "Sending feedback…";
        const vote = button.dataset.feedbackVote;
        try {
          const result = await provider({ toolId, vote });
          if (result !== true && result?.stored !== true) {
            throw new Error("Feedback storage was not confirmed.");
          }
          trackEvent("feedback_submitted", { toolId, feedbackVote: vote });
          status.textContent = "Thanks for your feedback.";
          section.dataset.submitted = "true";
        } catch (error) {
          console.warn("Feedback provider did not confirm storage.", error);
          status.textContent = "Feedback could not be confirmed as saved. Please try again later.";
          for (const candidate of buttons) candidate.disabled = false;
        }
      });
    }
  }
}
