import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { GlassButton } from "@/components/ui/GlassButton";
import { SingleLineInput } from "@/components/ui/inputs/SingleLineInput";
import { bootstrap } from "@/lib/bootstrap";
import "./auth.css";

function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export function SignInDialog({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [remember, setRemember] = useState(true);

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      className="prof-sign-in-dialog"
      surface="glass-transparent"
      title="Welcome"
    >
      <div className="prof-sign-in-body">
        <p>Sign in or create your account with Google</p>
        <form
          method="get"
          action={bootstrap.urls.google}
          target="_blank"
          rel="noopener noreferrer"
          className="prof-sign-in-form"
        >
          <input type="hidden" name="remember" value={remember ? "1" : "0"} />
          <GlassButton type="submit" color="primary" startContent={<GoogleMark />}>
            Continue with Google
          </GlassButton>
          <label className="prof-auth-remember">
            <input
              type="checkbox"
              checked={remember}
              onChange={(event) => setRemember(event.currentTarget.checked)}
            />
            Keep me signed in.
          </label>
        </form>
      </div>
    </Dialog>
  );
}

export function PinDialog() {
  const [pin, setPin] = useState("");
  const [error, setError] = useState(bootstrap.pin.error ?? undefined);

  return (
    <Dialog
      isOpen
      isDismissable={false}
      isKeyboardDismissDisabled
      closeButton={false}
      size="sm"
      title="Enter Pin"
    >
      <form
        method="post"
        action={bootstrap.urls.pin}
        autoComplete="off"
        className="ui-stack"
      >
        <input
          type="hidden"
          name="csrfmiddlewaretoken"
          value={bootstrap.csrfToken}
        />
        <input type="hidden" name="next" value={bootstrap.pin.next} />
        <Field label="Pin code" error={error}>
          <SingleLineInput
            name="pin"
            type="password"
            inputMode="numeric"
            maxLength={20}
            placeholder="Enter pin"
            required
            autoFocus
            value={pin}
            onChange={(event) => {
              setPin(event.currentTarget.value.replace(/\D/g, "").slice(0, 20));
              setError(undefined);
            }}
          />
        </Field>
        <GlassButton type="submit" color="primary">
          Continue
        </GlassButton>
      </form>
    </Dialog>
  );
}
