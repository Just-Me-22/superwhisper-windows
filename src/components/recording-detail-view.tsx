import { Detail } from "@raycast/api";
import { RecordingRow, RecordingDetail } from "../utils/recordings";
import { formatDuration, formatAbsoluteDate, parseDateTime, truncateString } from "../utils/formatters";

interface RecordingDetailViewProps {
  row: RecordingRow;
  detail: RecordingDetail | null;
}

/**
 * Full-screen, scrollable detail view for a recording.
 * Use via Action.Push from the recordings list when the user wants to read
 * a long transcript or many segments without the list-detail panel cutting
 * content off.
 */
export default function RecordingDetailView({ row, detail }: RecordingDetailViewProps): JSX.Element {
  const dt = parseDateTime(row.datetime);
  const transcript = detail?.result || detail?.rawResult || "_(no transcript available)_";
  const llm = detail?.llmResult;

  let md = `## ${row.modeName || "Recording"} — ${formatDuration(row.duration)}\n\n`;
  md += `**Date:** ${dt ? formatAbsoluteDate(dt) : row.datetime}  \n`;
  md += `**Voice Model:** ${row.modelName || row.modelKey || "—"}  \n`;
  md += `**Language Model:** ${row.languageModelName || row.languageModelKey || "—"}  \n\n`;

  md += `## Transcript\n\n${transcript}\n\n`;

  if (llm && llm.trim() && llm !== transcript) {
    md += `## LLM Output\n\n${truncateString(llm, 8000)}\n\n`;
  }

  if (detail?.segments && detail.segments.length > 0) {
    md += `## Segments\n\n`;
    md += detail.segments
      .map((s) => {
        const start = typeof s.start === "number" ? formatDuration(Math.round(s.start * 1000)) : "?";
        const speaker = s.speaker ? `**${s.speaker}:** ` : "";
        return `- \`[${start}]\` ${speaker}${truncateString(String(s.text || "").trim(), 300)}`;
      })
      .join("\n");
    md += "\n\n";
  }

  return <Detail markdown={md} />;
}
