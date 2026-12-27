import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Editor, type Target } from "./add-client";

export function useClientEditor() {
  const [active, setActive] = useState<{
    trigger: HTMLButtonElement;
    target: Target | undefined;
  }>();
  const [saving, setSaving] = useState(false);
  const close = () => setActive(undefined);
  return {
    open: (trigger: HTMLButtonElement, target?: Target) => setActive({ trigger, target }),
    dialog: active && (
      <Dialog
        open
        onOpenChange={(next) => {
          if (!next && !saving) close();
        }}
      >
        <Editor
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
