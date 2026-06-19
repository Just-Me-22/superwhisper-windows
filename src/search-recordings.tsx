import { List, ActionPanel, Action, Icon, showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { RecordingRow, RecordingDetail, queryRecordings, getRecordingDetail } from "./utils/recordings";
import { getRecordingDir } from "./utils/paths";
import { openPathInExplorer, openFileWithDefaultApp } from "./utils/shell";
import { formatDuration, formatDate, parseDateTime, truncateString, getRelativeDateGroup } from "./utils/formatters";
import { fileExists } from "./utils/file-operations";
import * as path from "path";
import RecordingDetailView from "./components/recording-detail-view";

const SEARCH_THROTTLE_MS = 350;
const REFRESH_INTERVAL_MS = 15000;

/**
 * Browse and search past Superwhisper recordings.
 * Lists recordings from the SQLite database (most recent first) and loads the
 * full transcript from meta.json when a recording is selected in the detail panel.
 * Full-text search runs against the transcript (recording_fts) when a query is entered.
 */
export default function Command() {
  const [recordings, setRecordings] = useState<RecordingRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<RecordingDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedIdRef = useRef<string | null>(null);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const loadAll = useCallback(async (preserveSelection = false) => {
    setIsLoading(true);
    setError(null);
    try {
      const rows = await queryRecordings();
      setRecordings(rows);
      if (!preserveSelection) {
        if (rows.length > 0) setSelectedId(rows[0].id);
      } else if (rows.length > 0) {
        const currentSelected = selectedIdRef.current;
        if (!currentSelected || !rows.some((r) => r.id === currentSelected)) {
          setSelectedId(rows[0].id);
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load recordings");
      setRecordings([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const runSearch = useCallback(async (query: string, preserveSelection = false) => {
    setIsSearching(true);
    setError(null);
    try {
      const rows = await queryRecordings(query.trim() || undefined);
      setRecordings(rows);
      if (!preserveSelection) {
        if (rows.length > 0) setSelectedId(rows[0].id);
      } else {
        const currentSelected = selectedIdRef.current;
        if (rows.length > 0 && (!currentSelected || !rows.some((r) => r.id === currentSelected))) {
          setSelectedId(rows[0].id);
        } else if (rows.length === 0) {
          setSelectedId(null);
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Search failed");
      setRecordings([]);
    } finally {
      setIsSearching(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Debounced search-as-you-type
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!searchText.trim()) {
      // Empty search reloads all
      if (!isLoading) runSearch("");
      return;
    }
    searchTimer.current = setTimeout(() => {
      runSearch(searchText);
    }, SEARCH_THROTTLE_MS);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [searchText, runSearch]);

  // Poll for new recordings every 15 seconds so recent dictations appear live.
  // Selection is preserved so the UI doesn't jump around on refresh.
  useEffect(() => {
    const timer = setInterval(() => {
      if (searchText.trim()) {
        runSearch(searchText, true);
      } else {
        loadAll(true);
      }
    }, REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [searchText, runSearch, loadAll]);

  // Load detail when selection changes
  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    const row = recordings.find((r) => r.id === selectedId);
    if (!row) {
      setDetail(null);
      return;
    }

    let cancelled = false;
    setDetailLoading(true);
    getRecordingDetail(row.folderName)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, recordings]);

  function getRecordingWavPath(folderName: string): string | null {
    const dir = getRecordingDir(folderName);
    return dir ? path.join(dir, "Output.wav") : null;
  }

  function handleOpenFolder(folderName: string) {
    const dir = getRecordingDir(folderName);
    if (!dir) return;
    if (fileExists(dir)) {
      openPathInExplorer(dir);
    } else {
      showToast({ style: Toast.Style.Failure, title: "Recording folder not found" });
    }
  }

  function handlePlayAudio(folderName: string) {
    const wav = getRecordingWavPath(folderName);
    if (!wav) return;
    if (fileExists(wav)) {
      openFileWithDefaultApp(wav);
    } else {
      showToast({ style: Toast.Style.Failure, title: "Audio file not found" });
    }
  }

  function buildRecordingSummary(row: RecordingRow, detail: RecordingDetail | null): string {
    const lines = [
      `Mode: ${row.modeName || "—"}`,
      `Date: ${parseDateTime(row.datetime)?.toLocaleString() || row.datetime}`,
      `Duration: ${formatDuration(row.duration)}`,
      `Voice Model: ${row.modelName || row.modelKey || "—"}`,
      `Language Model: ${row.languageModelName || row.languageModelKey || "—"}`,
    ];
    const transcript = detail?.result || detail?.rawResult;
    if (transcript) {
      lines.push("", "Transcript:", transcript);
    }
    return lines.join("\n");
  }

  const selectedRow = recordings.find((r) => r.id === selectedId) ?? null;

  if (error && recordings.length === 0) {
    return (
      <List>
        <List.EmptyView icon={Icon.Warning} title="Error Loading Recordings" description={error} />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading || isSearching}
      isShowingDetail
      selectedItemId={selectedId ?? undefined}
      onSelectionChange={(id) => setSelectedId(id)}
      searchBarPlaceholder="Search recordings by transcript, mode, or model…"
      onSearchTextChange={setSearchText}
      searchText={searchText}
      throttle={false}
    >
      {recordings.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Microphone}
          title={searchText ? "No Recordings Match" : "No Recordings Found"}
          description={
            searchText ? "Try a different search term" : "Recordings will appear here once you dictate something."
          }
        />
      ) : (
        groupRecordingsByDate(recordings).map(([group, items]) => (
          <List.Section
            key={group}
            title={group}
            subtitle={`${items.length} recording${items.length === 1 ? "" : "s"}`}
          >
            {items.map((rec) => {
              const dt = parseDateTime(rec.datetime);
              const dateLabel = dt ? formatDate(dt) : rec.datetime;
              const isActive = rec.id === selectedId;
              const recDetail = isActive ? detail : null;
              return (
                <List.Item
                  key={rec.id}
                  id={rec.id}
                  title={rec.modeName || "Unknown Mode"}
                  subtitle={formatDuration(rec.duration)}
                  icon={Icon.Waveform}
                  accessories={[
                    { text: dateLabel, tooltip: dt ? dt.toLocaleString() : undefined },
                    { text: rec.modelName || rec.modelKey, tooltip: "Model" },
                    ...(rec.rawWordCount ? [{ text: `${rec.rawWordCount}w`, tooltip: "Word count" }] : []),
                  ]}
                  detail={
                    <List.Item.Detail
                      isLoading={isActive && detailLoading}
                      markdown={buildDetailMarkdown(selectedRow, detail)}
                      metadata={buildDetailMetadata(selectedRow, detail)}
                    />
                  }
                  actions={
                    <ActionPanel>
                      <Action title="Play Audio" icon={Icon.Play} onAction={() => handlePlayAudio(rec.folderName)} />
                      {recDetail?.result && (
                        <Action.CopyToClipboard title="Copy Transcript" content={recDetail.result} />
                      )}
                      <Action.CopyToClipboard
                        title="Copy Recording Info"
                        content={buildRecordingSummary(rec, recDetail)}
                      />
                      <Action.CopyToClipboard
                        title="Copy Audio Path"
                        content={getRecordingWavPath(rec.folderName) || ""}
                      />
                      <Action
                        title="Open Recording Folder"
                        icon={Icon.Folder}
                        onAction={() => handleOpenFolder(rec.folderName)}
                      />
                      <Action.Push
                        title="View Full Transcript"
                        icon={Icon.Text}
                        target={<RecordingDetailView row={rec} detail={recDetail} />}
                      />
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        ))
      )}
    </List>
  );
}

const GROUP_ORDER = ["Today", "Yesterday", "This Week", "Last Week", "This Month", "Last Month", "Older"];

function groupRecordingsByDate(recordings: RecordingRow[]): [string, RecordingRow[]][] {
  const groups = new Map<string, RecordingRow[]>();
  for (const rec of recordings) {
    const dt = parseDateTime(rec.datetime);
    const group = dt ? getRelativeDateGroup(dt) : "Unknown";
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(rec);
  }
  return GROUP_ORDER.filter((g) => groups.has(g)).map((g) => [g, groups.get(g)!]);
}

function buildDetailMarkdown(row: RecordingRow | null, detail: RecordingDetail | null): string {
  if (!row) return "Select a recording to see details.";
  const transcript = detail?.result || detail?.rawResult || "_(no transcript available)_";
  const llm = detail?.llmResult;
  const modeLabel = row.modeName || row.modelName || "Recording";

  let md = `## ${modeLabel}\n\n`;
  md += `${transcript}\n\n`;
  if (llm && llm.trim() && llm !== transcript) {
    md += `### LLM Output\n\n${truncateString(llm, 4000)}\n\n`;
  }
  if (detail?.segments && detail.segments.length > 0) {
    md += `### Segments\n\n`;
    md += detail.segments
      .slice(0, 30)
      .map((s) => {
        const start = typeof s.start === "number" ? formatDuration(Math.round(s.start * 1000)) : "?";
        return `- \`[${start}]\` ${truncateString(String(s.text || "").trim(), 200)}`;
      })
      .join("\n");
    if (detail.segments.length > 30) {
      md += `\n- _…and ${detail.segments.length - 30} more_`;
    }
  }
  return md;
}

function buildDetailMetadata(row: RecordingRow | null, detail: RecordingDetail | null): React.ReactElement | undefined {
  if (!row) return undefined;
  const dt = parseDateTime(row.datetime) ?? parseDateTime(detail?.datetime);
  return (
    <List.Item.Detail.Metadata>
      <List.Item.Detail.Metadata.Label title="Mode" text={row.modeName || detail?.modeName || "—"} />
      <List.Item.Detail.Metadata.Label title="Date" text={dt ? dt.toLocaleString() : row.datetime} />
      <List.Item.Detail.Metadata.Label title="Duration" text={formatDuration(row.duration)} />
      <List.Item.Detail.Metadata.Separator />
      <List.Item.Detail.Metadata.Label title="Voice Model" text={row.modelName || row.modelKey} />
      <List.Item.Detail.Metadata.Label
        title="Language Model"
        text={row.languageModelName || row.languageModelKey || "—"}
      />
      <List.Item.Detail.Metadata.Label title="Language" text={detail?.languageSelected || "—"} />
      <List.Item.Detail.Metadata.Separator />
      <List.Item.Detail.Metadata.Label title="Words" text={`${row.rawWordCount} raw / ${row.llmWordCount} llm`} />
      <List.Item.Detail.Metadata.Label
        title="Processing Time"
        text={row.processingTime ? `${(row.processingTime / 1000).toFixed(1)}s` : "—"}
      />
      <List.Item.Detail.Metadata.Label title="Recording Device" text={row.recordingDevice || "—"} />
      <List.Item.Detail.Metadata.Label title="App Version" text={row.appVersion || "—"} />
      <List.Item.Detail.Metadata.Separator />
      <List.Item.Detail.Metadata.Label title="Folder" text={row.folderName} icon={Icon.Folder} />
    </List.Item.Detail.Metadata>
  );
}
