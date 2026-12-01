import { bootstrap } from "@/lib/bootstrap";
import { Surface } from "@/components/ui/Surface";
import { SingleLineInput } from "@/components/ui/inputs/SingleLineInput";
import { Field } from "@/components/ui/Field";
import { GlassButton } from "@/components/ui/GlassButton";
import { StatusMessage } from "@/components/ui/StatusMessage";
export function AuthPage({ pin = false }: { pin?: boolean }) {
  return (
    <div className="prof-auth page-content">
      <Surface>
        <h1>{pin ? "Welcome to Prof" : "Your next chapter starts here"}</h1>
        <p>
          {pin
            ? "Enter the access PIN to continue."
            : "Sign in to your autonomous career agent."}
        </p>
        {pin ? (
          <form method="post" action={bootstrap.urls.pin} className="ui-stack">
            <input
              type="hidden"
              name="csrfmiddlewaretoken"
              value={bootstrap.csrfToken}
            />
            <input type="hidden" name="next" value={bootstrap.pin.next} />
            <Field label="Access PIN">
              <SingleLineInput
                name="pin"
                type="password"
                required
                autoComplete="off"
                autoFocus
              />
            </Field>
            {bootstrap.pin.error && (
              <StatusMessage error>{bootstrap.pin.error}</StatusMessage>
            )}
            <GlassButton type="submit" color="primary">
              Continue
            </GlassButton>
          </form>
        ) : (
          <a className="ui-glass-button blue-glass" href={bootstrap.urls.login}>
            Continue with Google
          </a>
        )}
      </Surface>
    </div>
  );
}
