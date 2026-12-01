import { useEffect, useRef, useState } from "react";
import { useResource } from "@/lib/useResource";
import { errorMessage, post } from "@/lib/api";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlassButton } from "@/components/ui/GlassButton";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { SingleLineInput } from "@/components/ui/inputs/SingleLineInput";
import { StatusMessage } from "@/components/ui/StatusMessage";
export function BalanceCard() {
  const { data, error, reload } = useResource<{ balance: number | string }>(
    "/dashboard/api/balance/",
  );
  const [open, setOpen] = useState(false),
    [amount, setAmount] = useState(""),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState("");
  const lock = useRef(false);
  useEffect(() => {
    if (new URLSearchParams(location.search).get("funds") !== "success") return;
    const first = setTimeout(() => void reload(), 1500),
      second = setTimeout(() => void reload(), 3000);
    return () => {
      clearTimeout(first);
      clearTimeout(second);
    };
  }, [reload]);
  return (
    <>
      <GlassCard
        variant="container_compact_4xl"
        material="green-glass"
        className="dashboard-card balance-card"
        heading={<h2>Your balance</h2>}
        footer={
          <GlassButton onPress={() => setOpen(true)}>Add funds</GlassButton>
        }
      >
        <span className="balance-decoration" aria-hidden="true" />
        <p className="balance-value">
          {data
            ? Number(data.balance).toLocaleString("en-US", {
                style: "currency",
                currency: "USD",
              })
            : error
              ? "Unavailable"
              : "…"}
        </p>
        {error && (
          <GlassButton onPress={() => void reload()}>Retry</GlassButton>
        )}
      </GlassCard>
      <Dialog
        isOpen={open}
        onClose={() => {
          if (!busy) setOpen(false);
        }}
        title="Add funds"
        footer={
          <GlassButton
            type="submit"
            form="top-up"
            color="primary"
            isDisabled={busy}
          >
            {busy ? "Redirecting…" : "Continue to payment"}
          </GlassButton>
        }
      >
        <form
          id="top-up"
          onSubmit={async (e) => {
            e.preventDefault();
            if (lock.current) return;
            lock.current = true;
            setBusy(true);
            setFailure("");
            try {
              const result = await post<{ checkout_url: string }>(
                "/dashboard/api/stripe/checkout/",
                { amount },
              );
              if (!result.checkout_url)
                throw new Error("Checkout is unavailable.");
              window.location.assign(result.checkout_url);
            } catch (error) {
              setFailure(errorMessage(error));
              setBusy(false);
              lock.current = false;
            }
          }}
        >
          <Field label="Amount (USD)">
            <SingleLineInput
              type="number"
              min="1"
              max="10000"
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              disabled={busy}
            />
          </Field>
          {failure && <StatusMessage error>{failure}</StatusMessage>}
        </form>
      </Dialog>
    </>
  );
}
