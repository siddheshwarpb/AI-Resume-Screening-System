import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

import { MotionButton } from "../ui/MotionButton";
import { Dialog } from "../ui/Overlays";

export function BlindToggle({
  blind,
  onChange,
  disabled = false,
}: {
  blind: boolean;
  onChange: (nextBlind: boolean) => void;
  disabled?: boolean;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleToggle = () => {
    if (blind) {
      setConfirmOpen(true);
    } else {
      onChange(true);
    }
  };

  return (
    <>
      <div className="inline-flex items-center gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-1 text-xs font-medium ${
            blind
              ? "border-tier-strong/35 bg-tier-strong/10 text-tier-strong"
              : "border-tier-potential/40 bg-tier-potential/10 text-tier-potential"
          }`}
        >
          {blind ? (
            <>
              <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Blind ON</span>
            </>
          ) : (
            <>
              <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Identities shown</span>
            </>
          )}
        </span>
        <MotionButton
          type="button"
          variant="app-secondary"
          size="sm"
          disabled={disabled}
          onClick={handleToggle}
          hover="none"
        >
          {blind ? "Reveal names" : "Enable Blind Mode"}
        </MotionButton>
      </div>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Turn off Blind Screening?"
        description="Names and contact details will be shown. Use only for the final review."
      >
        <div className="flex justify-end gap-2">
          <MotionButton
            type="button"
            variant="app-secondary"
            size="sm"
            onClick={() => setConfirmOpen(false)}
          >
            Keep Blind ON
          </MotionButton>
          <MotionButton
            type="button"
            variant="app-primary"
            size="sm"
            onClick={() => {
              setConfirmOpen(false);
              onChange(false);
            }}
          >
            Show identities
          </MotionButton>
        </div>
      </Dialog>
    </>
  );
}
