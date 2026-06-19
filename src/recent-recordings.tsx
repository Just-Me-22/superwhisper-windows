import { List, ActionPanel, Action, Icon, showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { RecordingRow, RecordingDetail, queryRecordings, getRecordingDetail } from "./utils/recordings";
import { getRecordingDir } from "./utils/paths";
import { openPathInExplorer, openFileWithDefaultApp } from "./utils/shell";
import { formatDuration, formatDate, parseDateTime, truncateString, getRelativeDateGroup } from "./utils/formatters";
import { fileExists } from "./utils/file-operations";
import * as path from "path";
import RecordingDetailView from "./components/recording-detail-view";

const MAX_RECENT = 15;
const REFRESH_INTERVAL_MS = 10000;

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

/**
 * Quick access to the most recent Superwhisper recordings.
 * Like Search Recordings, but focused on the latest items with large,
 * obvious actions: play audio, copy transcript, open folder, copy audio path.
 */
export default function Command() {
  const [recordings, setRecordings] = useState<RecordingRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<RecordingDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const selectedIdRef = useRef<string | null>(null);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const loadRecent = useCallback(async (preserveSelection = false) => {
    setIsLoading(true);
    setError(null);
    try {
      const rows = await queryRecordings();
      const recent = rows.slice(0, MAX_RECENT);
      setRecordings(recent);
      if (!preserveSelection) {
        if (recent.length > 0) setSelectedId(recent[0].id);
      } else if (recent.length > 0) {
        const currentSelected = selectedIdRef.current;
        if (!currentSelected || !recent.some((r) => r.id === currentSelected)) {
          setSelectedId(recent[0].id);
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load recordings");
      setRecordings([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRecent();
  }, [loadRecent]);

  // Poll for new recordings every 10 seconds so the Recent list stays current.
  useEffect(() => {
    const timer = setInterval(() => {
      loadRecent(true);
    }, REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [loadRecent]);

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
      isLoading={isLoading}
      isShowingDetail
      selectedItemId={selectedId ?? undefined}
      onSelectionChange={(id) => setSelectedId(id)}
      searchBarPlaceholder="Filter recent recordings…"
      throttle
    >
      {recordings.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Microphone}
          title="No Recent Recordings"
          description="Record something with Superwhisper to see your latest dictations here."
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
                    { text: rec.modelName || rec.modelKey, tooltip: "Voice model" },
                  ]}
                  detail={
                    <List.Item.Detail
                      isLoading={isActive && detailLoading}
                      markdown={buildDetailMarkdown(selectedRow, detail)}
                    />
                  }
                  actions={
                    <ActionPanel>
                      <Action
                        title="Play Audio"
                        icon={Icon.Play}
                        onAction={() => handlePlayAudio(rec.folderName)}
                        shortcut={{ modifiers: ["cmd"], key: "enter" }}
                      />
                      {recDetail?.result && (
                        <Action.CopyToClipboard
                          title="Copy Transcript"
                          content={recDetail.result}
                          shortcut={{ modifiers: ["cmd"], key: "c" }}
                        />
                      )}
                      <Action.CopyToClipboard
                        title="Copy Audio Path"
                        content={getRecordingWavPath(rec.folderName) || ""}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                      />
                      <Action
                        title="Open Recording Folder"
                        icon={Icon.Folder}
                        onAction={() => handleOpenFolder(rec.folderName)}
                        shortcut={{ modifiers: ["cmd"], key: "o" }}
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

function buildDetailMarkdown(row: RecordingRow | null, detail: RecordingDetail | null): string {
  if (!row) return "Select a recording to see details.";
  const transcript = detail?.result || detail?.rawResult || "_(no transcript available)_";
  const modeLabel = row.modeName || "Recording";

  let md = `## ${modeLabel} — ${formatDuration(row.duration)}\n\n`;
  md += `${transcript}\n\n`;
  if (detail?.llmResult && detail.llmResult.trim() && detail.llmResult !== transcript) {
    md += `### LLM Output\n\n${truncateString(detail.llmResult, 4000)}\n\n`;
  }
  return md;
}
