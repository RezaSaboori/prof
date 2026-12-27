import { Tab } from "@heroui/react";
import { TabRail } from "@/components/ui/TabRail";
import { useState } from "react";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlassButton } from "@/components/ui/GlassButton";
import { StatefulGlassButton } from "@/components/ui/StatefulGlassButton";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { SingleLineInput } from "@/components/ui/inputs/SingleLineInput";
import { SelectInput } from "@/components/ui/inputs/SelectInput";
import { GlassSwitch } from "@/components/ui/inputs/GlassSwitch";
import { useToast } from "@/components/ui/motion/useToast";
export default function Showcase() {
  const [open, setOpen] = useState(false),
    [value, setValue] = useState(""),
    [phase, setPhase] = useState("ready");
  const toast = useToast();
  return (
    <div className="page-content ui-stack">
      <h1>Prof component showcase</h1>
      <GlassCard heading={<h2>Standard 6xl</h2>}>
        <GlassCard variant="container_standard_xl" heading={<h3>Nested xl</h3>}>
          <p>52px outer radius − 32px inset = 20px child radius.</p>
        </GlassCard>
      </GlassCard>
      <GlassCard variant="container_compact_4xl" heading={<h2>Controls</h2>}>
        <Field
          label="Email"
          hint="Long labels wrap without shrinking the touch target."
        >
          <SingleLineInput type="email" placeholder="you@example.com" />
        </Field>
        <Field label="Options">
          <SelectInput
            value={value}
            onChange={setValue}
            options={[
              { value: "one", label: "First option" },
              {
                value: "two",
                label: "A longer second option for narrow screens",
              },
            ]}
          />
        </Field>
        <GlassSwitch label="Enable notifications" />
        <div className="ui-button-row">
          <GlassButton color="primary" onPress={() => setOpen(true)}>
            Open dialog
          </GlassButton>
          <GlassButton
            onPress={() =>
              toast({ tone: "success", message: "A confirmed outcome." })
            }
          >
            Toast
          </GlassButton>
          <GlassButton color="black">Black glass</GlassButton>
          <GlassButton color="blackTransparent">
            Transparent black glass
          </GlassButton>
          <StatefulGlassButton
            state={phase}
            color={phase === "saved" ? "success" : "primary"}
            label={phase === "saved" ? "Saved" : "Change state"}
            onPress={() => setPhase(phase === "saved" ? "ready" : "saved")}
          />
        </div>
      </GlassCard>
      <GlassCard heading={<h2>General tab rail</h2>}>
        <TabRail aria-label="General tabs">
          <Tab key="first" title="First">
            <p>First panel</p>
          </Tab>
          <Tab key="second" title="Second">
            <p>Second panel</p>
          </Tab>
        </TabRail>
      </GlassCard>
      <Dialog
        isOpen={open}
        onClose={() => setOpen(false)}
        title="Shared dialog"
      >
        <Field label="Dialog field">
          <SingleLineInput />
        </Field>
        <p>Escape returns focus to the trigger.</p>
      </Dialog>
    </div>
  );
}
