import { useMemo } from "react";
import { marked } from "marked";
import DOMPurify from "dompurify";
export function MarkdownPreview({
  text,
  allowLinks = true,
  hardBreaks = false,
}: {
  text: string;
  allowLinks?: boolean;
  hardBreaks?: boolean;
}) {
  const html = useMemo(
    () =>
      DOMPurify.sanitize(
        marked.parse(text, { async: false, breaks: hardBreaks }) as string,
        {
          FORBID_TAGS: allowLinks ? [] : ["a"],
        },
      ),
    [text, allowLinks, hardBreaks],
  );
  return (
    <div
      className="document-preview"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
