import { useRef, useState } from "react";
import { GlassButton } from "./GlassButton";
import { StatusMessage } from "./StatusMessage";
export function FileUpload({
  disabled,
  onFile,
}: {
  disabled?: boolean;
  onFile: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null),
    [error, setError] = useState("");
  const choose = (file?: File) => {
    if (!file || disabled) return;
    if (
      !file.name.toLowerCase().endsWith(".pdf") ||
      file.size > 10 * 1024 * 1024
    ) {
      setError("Choose a PDF no larger than 10 MB.");
      return;
    }
    setError("");
    onFile(file);
  };
  return (
    <div
      className="ui-upload"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        choose(e.dataTransfer.files[0]);
      }}
    >
      <input
        ref={input}
        type="file"
        accept=".pdf,application/pdf"
        aria-label="Resume PDF"
        disabled={disabled}
        onChange={(e) => {
          choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <p>Drag & drop your resume here</p>
      <GlassButton isDisabled={disabled} onPress={() => input.current?.click()}>
        Choose PDF
      </GlassButton>
      <small>PDF, up to 10 MB</small>
      {error && <StatusMessage error>{error}</StatusMessage>}
    </div>
  );
}
