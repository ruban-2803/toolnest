// Shared "maximum file size" field: preset buttons, the number input and ?kb= links.

/**
 * Wires [data-target-kb] and [data-target-preset] buttons inside `root`.
 * Returns { reset } to restore the initial value.
 */
export function installTargetSizeField(root, { minKB, maxKB }) {
  const input = root.querySelector("[data-target-kb]");
  const buttons = [...root.querySelectorAll("[data-target-preset]")];
  if (!input) return { reset() {} };
  const initial = input.value;
  const sync = () => {
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.targetPreset === input.value));
  };
  for (const button of buttons) {
    button.addEventListener("click", () => {
      input.value = button.dataset.targetPreset;
      sync();
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
  input.addEventListener("input", sync);
  // Links such as ?kb=200 preselect a size.
  const requested = Number(new URLSearchParams(location.search).get("kb"));
  if (requested >= minKB && requested <= maxKB) input.value = String(Math.round(requested));
  sync();
  return {
    reset() {
      input.value = initial;
      sync();
    }
  };
}
