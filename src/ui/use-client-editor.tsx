import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Editor, type Assignment, type Target } from "./add-client";

export function useClientEditor() {
  const [active, setActive] = useState<{
    assignment?: Assignment;
    trigger: HTMLButtonElement;
    target: Target | undefined;
  }>();
  const [saving, setSaving] = useState(false);
  const close = () => setActive(undefined);
  return {
    open: (trigger: HTMLButtonElement, target?: Target) => setActive({ trigger, target }),
    assign: (trigger: HTMLButtonElement, assignment: Assignment) =>
      setActive({ trigger, assignment, target: undefined }),
    dialog: active && (
      <Dialog
        open
        onOpenChange={(next) => {
          if (!next && !saving) close();
        }}
      >
        <Editor
          assignment={active.assignment}
          target={active.target}
          trigger={active.trigger}
          saving={saving}
          setSaving={setSaving}
          close={close}
        />
      </Dialog>
    ),
  };
}
