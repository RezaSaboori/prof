import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useUnsavedChanges } from "@/lib/useUnsavedChanges";
import { GlassButton } from "@/components/ui/GlassButton";
import { StatefulGlassButton } from "@/components/ui/StatefulGlassButton";
import { ExpandableInput } from "@/components/ui/inputs/ExpandableInput";
import { StatusMessage } from "@/components/ui/StatusMessage";
import { Skeleton } from "@/components/ui/Skeleton";
import type { DocumentField, Job } from "./types";
import { useDocument } from "./useDocument";
import { JobDialog } from "./JobDialog";
import { JobIcon } from "./JobIcon";
import { MarkdownPreview } from "./MarkdownPreview";
import { copyDocumentText } from "./copyDocumentText";

export function DocumentDialog({
  job,
  field,
  open,
  onClose,
  onSaved,
}: {
  job: Job;
  field: DocumentField;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const doc = useDocument(job, field, open);
  const [editing, setEditing] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [confirmation, setConfirmation] = useState<"dialog" | "editor">();
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<"copied" | "error">();
  const editBase = useRef(doc.draft.value);
  const saveButton = useRef<HTMLButtonElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const restoreSelection = useRef(false);
  const preview = useRef<HTMLDivElement>(null);
  const closeAfterSave = useRef(false);
  const [editorHeight, setEditorHeight] = useState<number>();
  const processing = doc.busy === "revision" || Boolean(doc.state?.processing);
  const saving = doc.busy === "save";
  const pending = Boolean(doc.busy) || processing;
  const blocker = useUnsavedChanges(open && doc.dirty && !processing);
  const confirming = Boolean(confirmation) || blocker.state === "blocked";
  const showHistory = editing || doc.hasRevisions;
  const canUndo = editing ? doc.draft.index > 0 : doc.canUndoRevision;
  const canRedo = editing
    ? doc.draft.index < doc.draft.history.length - 1
    : doc.canRedoRevision;
  const action = saving
    ? "saving"
    : savedFeedback && !doc.dirty
      ? "feedback"
      : doc.dirty
        ? "save"
        : editing
          ? "saved"
          : "edit";

  useEffect(() => {
    if (!savedFeedback) return;
    const timeout = window.setTimeout(() => setSavedFeedback(false), 1200);
    return () => window.clearTimeout(timeout);
  }, [savedFeedback]);
  useEffect(() => {
    if (!copyFeedback) return;
    const timeout = window.setTimeout(() => setCopyFeedback(undefined), 1200);
    return () => window.clearTimeout(timeout);
  }, [copyFeedback]);
  const draftSelection = doc.draft.selections[doc.draft.index];
  useLayoutEffect(() => {
    if (!restoreSelection.current || !editing) return;
    restoreSelection.current = false;
    editor.current?.setSelectionRange(...draftSelection);
  }, [draftSelection, editing]);

  const askClose = () => {
    if (saving) closeAfterSave.current = true;
    else if (processing) onClose();
    else if (!pending && doc.dirty) setConfirmation("dialog");
    else if (!pending) onClose();
  };

  const returnToPreview = () => {
    if (pending || !editing) return;
    if (doc.draft.value !== editBase.current) setConfirmation("editor");
    else setEditing(false);
  };

  const save = async () => {
    closeAfterSave.current = false;
    const ok = await doc.save();
    const close = closeAfterSave.current;
    closeAfterSave.current = false;
    if (!ok) return false;
    editBase.current = doc.draft.value;
    onSaved();
    if (close && !confirming) onClose();
    else setSavedFeedback(true);
    return true;
  };

  const finish = async (keep: boolean) => {
    const exitEditor = confirmation === "editor" && blocker.state !== "blocked";
    if (keep && !(await save())) return;
    if (!keep && exitEditor) doc.restore(editBase.current);
    if (!keep && !exitEditor && doc.dirty && !(await doc.dismiss())) return;
    setConfirmation(undefined);
    if (exitEditor) setEditing(false);
    else if (blocker.state === "blocked") blocker.proceed();
    else onClose();
  };

  const cancelConfirmation = () => {
    if (pending) return;
    setConfirmation(undefined);
    if (blocker.state === "blocked") blocker.reset();
  };

  const activateAction = () => {
    if (action === "edit") {
      editBase.current = doc.draft.value;
      setEditorHeight(preview.current?.getBoundingClientRect().height);
      doc.restore(doc.draft.value);
      setEditing(true);
    } else if (action === "save") {
      void save();
    } else if (action === "saved") {
      setSavedFeedback(true);
    }
  };

  const move = (delta: number) => {
    if (pending || confirming || (delta < 0 ? !canUndo : !canRedo)) return;
    setSavedFeedback(false);
    if (editing) {
      restoreSelection.current = true;
      doc.moveEdit(delta);
      editor.current?.focus({ preventScroll: true });
    } else {
      doc.selectRelative(delta);
      saveButton.current?.focus({ preventScroll: true });
    }
  };

  return (
    <>
      <JobDialog
        bodyKey={
          processing
            ? "processing"
            : !doc.state
              ? "loading"
              : editing
                ? "editor"
                : "preview"
        }
        contentPending={processing || (!doc.state && !doc.error)}
        isOpen={open}
        onClose={askClose}
        title={field === "resume" ? "Resume" : "Cover Letter"}
        className="job-document-dialog"
        animateSize
        onContentClick={(event) => {
          if (
            event.target instanceof Element &&
            !event.target.closest("button, a, textarea, .document-footer")
          ) {
            returnToPreview();
          }
        }}
        onContentKeyDown={(event) => {
          const key = event.key.toLowerCase();
          if (
            !(event.ctrlKey || event.metaKey) ||
            event.altKey ||
            !["z", "y"].includes(key)
          )
            return;
          if (
            event.target instanceof Element &&
            event.target.closest(".document-footer")
          )
            return;
          event.preventDefault();
          move(key === "y" || event.shiftKey ? 1 : -1);
        }}
        headerActions={
          <>
            <StatefulGlassButton
              buttonRef={saveButton}
              title={
                action === "edit"
                  ? "Edit"
                  : action === "save"
                    ? "Save"
                    : action === "saving"
                      ? "Saving…"
                      : "Saved"
              }
              className={`job-document-action${action === "saving" || action === "feedback" ? " job-document-action--expanded" : ""}`}
              state={action}
              label={
                action === "saving"
                  ? "Saving…"
                  : action === "feedback"
                    ? "Saved"
                    : ""
              }
              accessibleLabel={
                action === "edit"
                  ? "Edit document"
                  : action === "save"
                    ? "Save document"
                    : action === "saving"
                      ? "Saving…"
                      : "Saved"
              }
              icon={<JobIcon name={action === "edit" ? "edit" : "save"} />}
              color={
                action === "edit"
                  ? "neutralTransparent"
                  : action === "saving"
                    ? "pending"
                    : action === "save"
                      ? "primary"
                      : "success"
              }
              busy={saving}
              disabled={!doc.state || pending || action === "feedback"}
              onPress={activateAction}
            />
            {showHistory && (
              <>
                <GlassButton
                  className="job-document-icon"
                  color="neutralTransparent"
                  isIconOnly
                  aria-label="Undo"
                  title="Undo"
                  isDisabled={pending || !canUndo}
                  onPress={() => move(-1)}
                >
                  <JobIcon name="undo" />
                </GlassButton>
                <GlassButton
                  className="job-document-icon"
                  color="neutralTransparent"
                  isIconOnly
                  aria-label="Redo"
                  title="Redo"
                  isDisabled={pending || !canRedo}
                  onPress={() => move(1)}
                >
                  <JobIcon name="redo" />
                </GlassButton>
              </>
            )}
            <GlassButton
              className={`job-document-icon${copyFeedback ? ` job-document-copy--${copyFeedback}` : ""}`}
              color="neutralTransparent"
              isIconOnly
              aria-label="Copy all text"
              title="Copy all text"
              isDisabled={processing || !doc.state}
              onPress={async () => {
                try {
                  await copyDocumentText(doc.draft.value);
                  setCopyFeedback("copied");
                } catch {
                  setCopyFeedback("error");
                }
              }}
            >
              <JobIcon name="copy" />
            </GlassButton>
          </>
        }
        footer={
          <div className="document-footer">
            <ExpandableInput
              aria-label="Revision instruction"
              inputName="revision input"
              submitLabel="Revise"
              value={instruction}
              disabled={pending || !doc.state}
              busy={processing}
              onChange={(event) => setInstruction(event.target.value)}
              placeholder="Ask any modifications needed ..."
              onSubmitValue={() => {
                if (pending || !instruction.trim()) return;
                setEditing(false);
                setSavedFeedback(false);
                setInstruction("");
                void doc.revise(instruction.trim());
              }}
            />
          </div>
        }
      >
        {processing ? (
          <Skeleton label="Prof is revising your document" lines={6} />
        ) : !doc.state && !doc.error ? (
          <Skeleton label="Loading document" />
        ) : editing ? (
          <textarea
            ref={editor}
            className="job-document-editor custom-scrollbar"
            aria-label="Document content"
            autoFocus
            style={{ blockSize: editorHeight }}
            value={doc.draft.value}
            readOnly={pending}
            onChange={(event) => {
              setSavedFeedback(false);
              const { value, selectionStart, selectionEnd } =
                event.currentTarget;
              doc.edit(value, [selectionStart, selectionEnd]);
            }}
          />
        ) : (
          <div ref={preview}>
            <MarkdownPreview text={doc.draft.value} hardBreaks />
          </div>
        )}
        {doc.state?.revision_error && (
          <StatusMessage error>
            {doc.state.revision_error === "revision_timeout"
              ? "This revision could not be completed within 20 minutes."
              : "We encountered a problem while revising this document."}{" "}
            Please try again later or contact{" "}
            <a href="mailto:support@proflab.us">support@proflab.us</a>.{" "}
            <GlassButton
              isDisabled={pending}
              onPress={() => void doc.acknowledgeNotice()}
            >
              Dismiss notice
            </GlassButton>
          </StatusMessage>
        )}
        {doc.error && (
          <StatusMessage error>
            {doc.error}{" "}
            {!doc.state && (
              <GlassButton onPress={() => void doc.refresh()}>
                Reload document
              </GlassButton>
            )}
          </StatusMessage>
        )}
        {copyFeedback && (
          <span className="sr-only" role="status">
            {copyFeedback === "copied"
              ? "Copied to clipboard."
              : "Could not copy the text to your clipboard."}
          </span>
        )}
      </JobDialog>
      <JobDialog
        isOpen={open && confirming}
        onClose={cancelConfirmation}
        closeButton={false}
        surface="glass"
        className="job-save-confirmation"
        title="Save your changes?"
        footer={
          <>
            <GlassButton isDisabled={pending} onPress={cancelConfirmation}>
              Keep editing
            </GlassButton>
            <GlassButton
              className="job-save-discard"
              color="neutral"
              isDisabled={pending}
              onPress={() => void finish(false)}
            >
              Discard
            </GlassButton>
            <GlassButton
              color="primary"
              autoFocus
              isDisabled={pending}
              onPress={() => void finish(true)}
            >
              Save changes
            </GlassButton>
          </>
        }
      >
        <p>
          You have unsaved changes. Would you like to save them before closing?
        </p>
        {doc.error && <StatusMessage error>{doc.error}</StatusMessage>}
      </JobDialog>
    </>
  );
}
