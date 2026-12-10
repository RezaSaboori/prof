import { AnimatePresence, motion } from "framer-motion";
import { Tooltip } from "@heroui/react";
import { AnimatedAmount } from "@/components/ui/AnimatedAmount";
import { useReducedMotionPreference } from "@/components/ui/motion/useReducedMotionPreference";
import { useMotionVariants } from "@/components/ui/motion/useMotionVariants";
import { useDashboardSearch } from "./DashboardSearchContext";
import lockIcon from "@/assets/wallet-lock.svg";
import { useEffect, useId, useRef, useState } from "react";
import { useResource } from "@/lib/useResource";
import { errorMessage, post } from "@/lib/api";
import { GridCard } from "@/components/ui/GridCard";
import { GlassButton } from "@/components/ui/GlassButton";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { SingleLineInput } from "@/components/ui/inputs/SingleLineInput";
import { StatusMessage } from "@/components/ui/StatusMessage";
export function BalanceCard({ previewCents = 0 }: { previewCents?: number }) {
  const { run, active } = useDashboardSearch();
  const reducedMotion = useReducedMotionPreference();
  const reservedMotion = useMotionVariants("surface");
  const tooltipId = useId();
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const { data, setData, error, pending, reload } = useResource<{
    balance: number | string;
    held_cents?: number;
  }>("/dashboard/api/balance/", 0, {
    attempts: 3,
    timeoutMs: 10000,
    minimumRecoveryMs: 30000,
  });
  const [open, setOpen] = useState(false),
    [amount, setAmount] = useState(""),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState("");
  const lock = useRef(false);
  useEffect(() => {
    const openFunds = () => setOpen(true);
    const update = () => void reload();
    const reserve = (event: Event) => {
      const cents = (event as CustomEvent<number>).detail;
      if (Number.isFinite(cents) && cents > 0)
        setData((current) =>
          current
            ? {
                ...current,
                balance: Math.max(0, Number(current.balance) - cents / 100),
                held_cents: (current.held_cents ?? 0) + cents,
              }
            : current,
        );
    };
    window.addEventListener("prof:wallet-reserve", reserve);
    window.addEventListener("prof:add-funds", openFunds);
    window.addEventListener("prof:wallet-changed", update);
    return () => {
      window.removeEventListener("prof:wallet-reserve", reserve);
      window.removeEventListener("prof:add-funds", openFunds);
      window.removeEventListener("prof:wallet-changed", update);
    };
  }, [reload, setData]);
  useEffect(() => {
    if (new URLSearchParams(location.search).get("funds") !== "success") return;
    const first = setTimeout(() => void reload(), 1500),
      second = setTimeout(() => void reload(), 3000);
    return () => {
      clearTimeout(first);
      clearTimeout(second);
    };
  }, [reload]);
  const held =
    data?.held_cents ??
    (active && run.settlement_state !== "settled"
      ? (run.reserved_cents ?? 0)
      : 0);
  // Preview and actual holds are mutually exclusive: submission hands this same
  // painted amount to the optimistic hold without adding the estimate twice.
  const previewing = held === 0 && previewCents > 0;
  const displayedCents = held || previewCents;
  const currentHeld =
    !run.id || run.settlement_state === "settled"
      ? 0
      : Math.min(held, run.reserved_cents ?? held);
  return (
    <>
      <GridCard
        size={1}
        mobileSize={1}
        material="green-glass"
        className="dashboard-balance"
        heading={<h2>Wallet</h2>}
        decoration={<span className="balance-decoration" aria-hidden="true" />}
        footer={
          error ? (
            <GlassButton onPress={() => void reload()} isDisabled={pending}>
              {pending ? "Refreshing…" : "Refresh"}
            </GlassButton>
          ) : (
            <GlassButton onPress={() => setOpen(true)}>Add funds</GlassButton>
          )
        }
      >
        <div className="balance-amounts">
          <p
            className={
              data
                ? `balance-value${error ? " balance-value--stale" : ""}`
                : "balance-status"
            }
            role="status"
          >
            {data ? (
              <AnimatedAmount value={Number(data.balance)} />
            ) : error && !pending ? (
              "Unavailable"
            ) : (
              "…"
            )}
          </p>
          <AnimatePresence initial={false}>
            {displayedCents > 0 && (
              <motion.div
                key="reserved"
                className="balance-reserved"
                variants={reservedMotion}
                initial="exit"
                animate="enter"
                exit="exit"
              >
                <Tooltip
                  id={tooltipId}
                  disableAnimation={reducedMotion}
                  isOpen={tooltipOpen}
                  onOpenChange={setTooltipOpen}
                  content={
                    <div className="balance-reserved-tooltip">
                      <strong>
                        {previewing
                          ? "Reservation when you start"
                          : "Reserved for work in progress"}
                      </strong>
                      <ul>
                        {previewing && (
                          <li>
                            Find Jobs:{" "}
                            {(previewCents / 100).toLocaleString("en-US", {
                              style: "currency",
                              currency: "USD",
                            })}
                          </li>
                        )}
                        {currentHeld > 0 && (
                          <li>
                            {run.mode === "custom" ? "Take a Job" : "Find Jobs"}
                            :{" "}
                            {(currentHeld / 100).toLocaleString("en-US", {
                              style: "currency",
                              currency: "USD",
                            })}
                          </li>
                        )}
                        {held > currentHeld && (
                          <li>
                            Other active requests:{" "}
                            {((held - currentHeld) / 100).toLocaleString(
                              "en-US",
                              { style: "currency", currency: "USD" },
                            )}
                          </li>
                        )}
                      </ul>
                      <p>
                        {previewing
                          ? "Your balance changes after you hit Start. You pay only for completed jobs."
                          : "Unused credit returns after settlement."}
                      </p>
                    </div>
                  }
                >
                  <button
                    type="button"
                    className="balance-reserved-trigger"
                    onMouseEnter={() => setTooltipOpen(true)}
                    onMouseLeave={(event) => {
                      if (document.activeElement !== event.currentTarget)
                        setTooltipOpen(false);
                    }}
                    onFocus={() => setTooltipOpen(true)}
                    onBlur={() => setTooltipOpen(false)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") setTooltipOpen(false);
                    }}
                    aria-label={`${previewing ? "Reservation estimate" : "Reserved balance"}: $${(displayedCents / 100).toFixed(2)}`}
                  >
                    <img src={lockIcon} alt="" />
                    <AnimatedAmount value={displayedCents / 100} />
                  </button>
                </Tooltip>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {data && error && !pending && <small>Last known balance</small>}
      </GridCard>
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
