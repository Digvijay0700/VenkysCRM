/*
  Visual-only helpers for the theme (src/theme.css). Nothing in the app imports
  or depends on this file, and it never changes data or app state:
  - dims the page behind the form dialogs, and closes them via Esc, the backdrop
    or the close pill by clicking the page's own Cancel/Close button;
  - shows window.alert() messages as toasts instead of a blocking browser box.
*/

const DIALOG_SELECTOR = [
  ".customer-form-panel",
  ".enquiry-form-panel",
  "form.followup-form",
  "form.negotiation-form",
  "form.quotation-form",
].join(",");

const CLOSE_LABELS = new Set(["cancel", "close", "close form", "×", "x", "✕"]);

function findCloseButton(dialog: Element | null): HTMLButtonElement | null {
  const scopes: ParentNode[] = dialog ? [dialog, document] : [document];
  for (const scope of scopes) {
    const buttons = Array.from(scope.querySelectorAll("button"));
    const hit = buttons.find((b) =>
      CLOSE_LABELS.has((b.textContent ?? "").trim().toLowerCase()) &&
      !b.classList.contains("ui-backdrop-close"),
    );
    if (hit) return hit as HTMLButtonElement;
  }
  return null;
}

function closeActiveDialog() {
  const dialog = document.querySelector(DIALOG_SELECTOR);
  if (!dialog) return;
  findCloseButton(dialog)?.click();
}

let backdrop: HTMLDivElement | null = null;

function syncBackdrop() {
  const open = document.querySelector(DIALOG_SELECTOR) !== null;
  if (open && !backdrop) {
    backdrop = document.createElement("div");
    backdrop.className = "ui-backdrop";
    backdrop.innerHTML =
      '<button type="button" class="ui-backdrop-close" aria-label="Close dialog">Close <kbd>Esc</kbd></button>';
    backdrop.addEventListener("click", closeActiveDialog);
    document.body.appendChild(backdrop);
    document.body.classList.add("ui-modal-open");
  } else if (!open && backdrop) {
    backdrop.remove();
    backdrop = null;
    document.body.classList.remove("ui-modal-open");
  }
}

function toast(message: string) {
  let stack = document.querySelector(".ui-toast-stack");
  if (!stack) {
    stack = document.createElement("div");
    stack.className = "ui-toast-stack";
    stack.setAttribute("role", "status");
    document.body.appendChild(stack);
  }
  const el = document.createElement("div");
  el.className = "ui-toast";
  el.textContent = message;
  stack.appendChild(el);
  window.setTimeout(() => {
    el.classList.add("leaving");
    window.setTimeout(() => el.remove(), 260);
  }, 4500);
}

if (typeof window !== "undefined") {
  new MutationObserver(syncBackdrop).observe(document.body, { childList: true, subtree: true });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeActiveDialog();
  });
  window.alert = (message?: unknown) => toast(String(message ?? ""));
  syncBackdrop();
}

export {};
