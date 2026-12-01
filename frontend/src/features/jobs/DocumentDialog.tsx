import { useState } from "react";
import { useUnsavedChanges } from "@/lib/useUnsavedChanges";
import { GlassButton } from "@/components/ui/GlassButton";
import { StatefulGlassButton } from "@/components/ui/StatefulGlassButton";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { MessageInput } from "@/components/ui/inputs/MessageInput";
import { SelectInput } from "@/components/ui/inputs/SelectInput";
import { StatusMessage } from "@/components/ui/StatusMessage";
import { Skeleton } from "@/components/ui/Skeleton";
import type { DocumentField, Job } from "./types";
import { useDocument } from "./useDocument";
import { MarkdownPreview } from "./MarkdownPreview";
export function DocumentDialog({
  job,
  field,
  onClose,
  onSaved,
}: {
  job: Job;
  field: DocumentField;
  onClose: () => void;
  onSaved: () => void;
}) {
  const doc = useDocument(job, field),
    [editing, setEditing] = useState(false),
    [instruction, setInstruction] = useState(""),
    [confirm, setConfirm] = useState(false),
    [message, setMessage] = useState("");
  const blocker = useUnsavedChanges(
      doc.dirty || Boolean(doc.state?.processing),
    ),
    pending = doc.busy || Boolean(doc.state?.processing);
  const askClose = () => {
    if (doc.busy) return;
    if (doc.dirty || doc.state?.processing) setConfirm(true);
    else onClose();
  };
  const closeAfter = async (save: boolean) => {
    const success = save
      ? await doc.save()
      : doc.state?.processing
        ? await doc.mutate("revision/cleanup")
        : doc.dirty
          ? await doc.mutate("revision/dismiss")
          : true;
    if (!success) return;
    if (save) onSaved();
    if (blocker.state === "blocked") blocker.proceed();
    else onClose();
  };
  return (
    <>
      <Dialog
        isOpen
        onClose={askClose}
        title={field === "resume" ? "Resume" : "Cover Letter"}
        size="4xl"
        animateSize
        contentPending={!doc.state}
        bodyKey={field}
        footer={
          <div className="ui-stack document-footer">
            <div className="ui-button-row">
              <GlassButton
                isDisabled={pending || !doc.state}
                onPress={() => setEditing(!editing)}
              >
                {editing ? "Preview" : "Edit"}
              </GlassButton>
              <GlassButton
                isDisabled={pending || doc.draft.index === 0}
                onPress={() => doc.history(-1)}
              >
                Undo
              </GlassButton>
              <GlassButton
                isDisabled={
                  pending || doc.draft.index >= doc.draft.history.length - 1
                }
                onPress={() => doc.history(1)}
              >
                Redo
              </GlassButton>
              <GlassButton
                onPress={async () => {
                  try {
                    await navigator.clipboard.writeText(doc.draft.value);
                    setMessage("Copied to clipboard.");
                  } catch {
                    setMessage(
                      "Copy is unavailable. Select the text and copy it manually.",
                    );
                  }
                }}
              >
                Copy
              </GlassButton>
              <StatefulGlassButton
                state={doc.busy ? "pending" : doc.dirty ? "ready" : "saved"}
                label={doc.busy ? "Saving…" : "Save Changes"}
                color="primary"
                busy={doc.busy}
                disabled={!doc.dirty || pending}
                onPress={async () => {
                  if (await doc.save()) {
                    onSaved();
                    setMessage("Document saved.");
                  }
                }}
              />
            </div>
            <form
              className="ui-inline"
              onSubmit={async (e) => {
                e.preventDefault();
                if (
                  !pending &&
                  instruction.trim() &&
                  (await doc.revise(instruction.trim()))
                )
                  setInstruction("");
              }}
            >
              <MessageInput
                rows={1}
                aria-label="Revision instruction"
                value={instruction}
                disabled={pending || !doc.state}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="Tell Prof how to revise this document…"
              />
              <GlassButton
                type="submit"
                color="primary"
                isDisabled={pending || !instruction.trim()}
              >
                {pending ? "Working…" : "Revise"}
              </GlassButton>
            </form>
          </div>
        }
      >
        {!doc.state ? (
          <Skeleton label="Loading document" />
        ) : (
          <>
            {doc.state.revisions.length > 0 && (
              <Field label="Document version">
                <SelectInput
                  value={doc.draft.revisionId}
                  disabled={pending}
                  onChange={doc.select}
                  options={doc.state.revisions
                    .filter((r) => r.metadata?.status !== "processing")
                    .map((r) => ({
                      value: String(r.id),
                      label: `Version ${r.version}${String(r.id) === String(doc.state?.saved_revision_id) ? " · Saved" : ""}`,
                    }))}
                />
              </Field>
            )}
            {doc.state.processing && (
              <StatusMessage>
                Prof is revising your document. You can return later; progress
                is saved on the server.
              </StatusMessage>
            )}
            {doc.state.revision_error && (
              <StatusMessage error>
                The revision could not be completed. Your saved document remains
                available.{" "}
                <GlassButton
                  isDisabled={doc.busy}
                  onPress={() =>
                    void doc.mutate("revision/notice/ack", {
                      revision_id: doc.state?.revision_error_revision_id,
                    })
                  }
                >
                  Dismiss notice
                </GlassButton>
              </StatusMessage>
            )}
            {editing ? (
              <MessageInput
                className="document-editor"
                aria-label="Document content"
                value={doc.draft.value}
                disabled={pending}
                onChange={(e) => doc.edit(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
                    e.preventDefault();
                    doc.history(e.shiftKey ? 1 : -1);
                  }
                }}
              />
            ) : (
              <MarkdownPreview text={doc.draft.value} />
            )}
          </>
        )}
        {doc.error && (
          <>
            <StatusMessage error>{doc.error}</StatusMessage>
            <GlassButton onPress={() => void doc.refresh()}>
              Reload document
            </GlassButton>
          </>
        )}
        {message && <StatusMessage>{message}</StatusMessage>}
      </Dialog>
      <Dialog
        isOpen={confirm || blocker.state === "blocked"}
        onClose={() => {
          setConfirm(false);
          if (blocker.state === "blocked") blocker.reset();
        }}
        title={
          doc.state?.processing
            ? "Revision is processing"
            : "Save your changes?"
        }
        footer={
          <>
            <GlassButton
              isDisabled={doc.busy}
              onPress={() => {
                setConfirm(false);
                if (blocker.state === "blocked") blocker.reset();
              }}
            >
              Keep editing
            </GlassButton>
            <GlassButton
              color="danger"
              isDisabled={doc.busy}
              onPress={() => void closeAfter(false)}
            >
              Discard
            </GlassButton>
            {!doc.state?.processing && (
              <GlassButton
                color="primary"
                isDisabled={doc.busy}
                onPress={() => void closeAfter(true)}
              >
                Save and leave
              </GlassButton>
            )}
          </>
        }
      >
        <p>
          {doc.state?.processing
            ? "Closing normally preserves progress. Discard cancels the pending revision on this site."
            : "Save your edits or discard them before leaving."}
        </p>
        {doc.state?.processing && (
          <GlassButton
            onPress={() => {
              if (blocker.state === "blocked") blocker.proceed();
              else onClose();
            }}
          >
            Close and keep processing
          </GlassButton>
        )}
      </Dialog>
    </>
  );
}
