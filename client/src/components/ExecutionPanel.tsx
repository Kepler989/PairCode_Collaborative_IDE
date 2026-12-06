import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  History,
  Play,
  Shield,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import { LANGUAGE_OPTIONS } from '../constants';
import type { ExecutionResult, RunningState } from '../types';

interface ExecutionPanelProps {
  stdin: string;
  onStdinChange: (value: string) => void;
  executions: ExecutionResult[];
  isExecuting: boolean;
  runningBy: RunningState | null;
  localError: string | null;
  onClearHistory: () => void;
  onRunCode: () => void;
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

export const ExecutionPanel: React.FC<ExecutionPanelProps> = ({
  stdin,
  onStdinChange,
  executions,
  isExecuting,
  runningBy,
  localError,
  onClearHistory,
  onRunCode,
}) => {
  const [activeTab, setActiveTab] = useState<'output' | 'history'>('output');
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [stdinOpen, setStdinOpen] = useState(true);
  const [copiedOutput, setCopiedOutput] = useState(false);

  // Auto-focus latest broadcast run whenever a new execution arrives
  const latestRun = executions.length > 0 ? executions[executions.length - 1] : null;
  useEffect(() => {
    if (latestRun) {
      setSelectedRunId(latestRun.id);
      setActiveTab('output');
    } else {
      setSelectedRunId(null);
    }
  }, [latestRun?.id]);

  const activeRun =
    executions.find((item) => item.id === selectedRunId) ?? latestRun ?? null;

  const busy = isExecuting || runningBy !== null;
  const stdinBytes = new TextEncoder().encode(stdin).length;

  const handleCopyOutput = () => {
    if (!activeRun) return;
    const combined = [activeRun.stdout, activeRun.stderr].filter(Boolean).join('\n');
    void navigator.clipboard.writeText(combined).then(() => {
      setCopiedOutput(true);
      window.setTimeout(() => setCopiedOutput(false), 1600);
    });
  };

  return (
    <section
      aria-label="Execution Output and Standard Input"
      className="relative flex h-full min-h-0 min-w-0 flex-col bg-[#181818]"
    >
      {/* Indeterminate VS Code Progress Bar while container executes */}
      <div className="relative h-[2px] w-full shrink-0 overflow-hidden bg-transparent">
        {busy && (
          <div className="vscode-progress-bar absolute inset-y-0 left-0 w-1/2 bg-[#0078D4]" />
        )}
      </div>

      {/* Panel Header Bar (VS Code Panel Tabs) */}
      <div className="flex h-[33px] shrink-0 items-center justify-between border-b border-[#2B2B2B] bg-[#181818] px-3 select-none">
        <div className="flex h-full items-center gap-4">
          <button
            type="button"
            onClick={() => setActiveTab('output')}
            className={`relative flex h-full items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] transition-colors ${
              activeTab === 'output'
                ? 'text-white'
                : 'text-[#8C8C8C] hover:text-[#CCCCCC]'
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            <span>Output</span>
            {activeTab === 'output' && (
              <span className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#0078D4]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`relative flex h-full items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] transition-colors ${
              activeTab === 'history'
                ? 'text-white'
                : 'text-[#8C8C8C] hover:text-[#CCCCCC]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>Room Runs</span>
            <span className="rounded-full bg-[#252526] px-1.5 py-0.2 font-mono text-[10px] text-[#9D9D9D]">
              {executions.length}
            </span>
            {activeTab === 'history' && (
              <span className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#0078D4]" />
            )}
          </button>
        </div>

        {/* Status Summary & Clear */}
        <div className="flex items-center gap-2">
          {activeRun && !busy && (
            <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
              {activeRun.timedOut ? (
                <span className="inline-flex items-center gap-1 rounded-sm bg-[#4A3B12] px-1.5 py-0.5 text-[#D7BA7D]">
                  <AlertOctagon className="h-3 w-3" />
                  TIMED OUT
                </span>
              ) : activeRun.exitCode === 0 ? (
                <span className="inline-flex items-center gap-1 rounded-sm bg-[#16362C] px-1.5 py-0.5 text-[#4EC9B0]">
                  <CheckCircle2 className="h-3 w-3" />
                  EXIT 0
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-sm bg-[#421B1B] px-1.5 py-0.5 text-[#F48771]">
                  <XCircle className="h-3 w-3" />
                  EXIT {activeRun.exitCode ?? '?'}
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-[#8C8C8C]">
                <Clock className="h-3 w-3" />
                {activeRun.executionTimeMs} ms
              </span>
            </div>
          )}

          {activeRun && (activeRun.stdout.length > 0 || activeRun.stderr.length > 0) && (
            <button
              type="button"
              onClick={handleCopyOutput}
              title="Copy stdout/stderr to clipboard"
              aria-label="Copy output to clipboard"
              className="rounded-sm p-1 text-[#8C8C8C] hover:bg-[#2A2D2E] hover:text-white"
            >
              {copiedOutput ? (
                <Check className="h-3.5 w-3.5 text-[#4EC9B0]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          {executions.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              title="Clear shared output history for everyone in room"
              aria-label="Clear output history"
              className="rounded-sm p-1 text-[#8C8C8C] hover:bg-[#2A2D2E] hover:text-white"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Output / History Body */}
      <div className="min-h-0 flex-1 overflow-y-auto bg-[#1B1B1B] p-3">
        {localError && (
          <div
            role="alert"
            className="mb-3 border border-[#5A1D1D] bg-[#361616] px-3 py-2 text-[12px] text-[#F48771]"
          >
            {localError}
          </div>
        )}

        {busy && (
          <div className="mb-3 flex items-center justify-between border border-[#1E3A5F] bg-[#162333] px-3 py-2 text-[12px] text-[#9CDCFE]">
            <div className="flex items-center gap-2">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: runningBy?.color ?? '#0078D4' }}
              />
              <span>
                <strong>{runningBy?.name ?? 'You'}</strong> started an isolated Docker container...
              </span>
            </div>
            <span className="font-mono text-[10px] text-[#6CA6CD]">5.0s hard limit</span>
          </div>
        )}

        {activeTab === 'history' ? (
          executions.length === 0 ? (
            <div className="flex h-full min-h-[140px] flex-col items-center justify-center text-center text-[12px] text-[#8C8C8C]">
              <p>No executions broadcast in this room yet.</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {[...executions].reverse().map((item) => {
                const selected = item.id === activeRun?.id;
                const lang = LANGUAGE_OPTIONS[item.language];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedRunId(item.id);
                      setActiveTab('output');
                    }}
                    className={`flex w-full items-center justify-between border px-3 py-2 text-left transition-colors ${
                      selected
                        ? 'border-[#0078D4] bg-[#252526]'
                        : 'border-[#2B2B2B] bg-[#1F1F1F] hover:bg-[#252526]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: item.triggeredBy.color }}
                      />
                      <span className="truncate text-[12px] font-medium text-[#E0E0E0]">
                        {item.triggeredBy.name}
                      </span>
                      <span className="font-mono text-[10px] text-[#8C8C8C]">
                        {lang.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                      <span
                        className={
                          item.timedOut
                            ? 'text-[#D7BA7D]'
                            : item.exitCode === 0
                              ? 'text-[#4EC9B0]'
                              : 'text-[#F48771]'
                        }
                      >
                        {item.timedOut ? 'TIMEOUT' : `exit ${item.exitCode}`}
                      </span>
                      <span className="text-[#8C8C8C]">{item.executionTimeMs}ms</span>
                      <span className="text-[10px] text-[#6E7681]">
                        {formatTime(item.timestamp)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )
        ) : !activeRun ? (
          <div className="flex h-full min-h-[160px] flex-col items-center justify-center px-4 text-center">
            <Terminal className="mb-2.5 h-7 w-7 text-[#4A4A4A]" strokeWidth={1.5} />
            <p className="text-[13px] font-medium text-[#CCCCCC]">Ready to execute in sandbox</p>
            <p className="mt-1 max-w-[340px] text-[12px] leading-relaxed text-[#8C8C8C]">
              Run code inside an ephemeral container with{' '}
              <code className="font-mono text-[#CCCCCC]">--network none</code>, 128 MB RAM, and a
              5s timeout. Output broadcasts live to every collaborator in this room.
            </p>
            <button
              type="button"
              onClick={onRunCode}
              disabled={busy}
              className="mt-3.5 inline-flex items-center gap-1.5 rounded-sm bg-[#16825D] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#1D9A6F] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Run Code Now
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Shared Run Telemetry Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border border-[#2B2B2B] bg-[#1F1F1F] px-3 py-2 text-[11px]">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: activeRun.triggeredBy.color }}
                />
                <span className="font-medium text-white">{activeRun.triggeredBy.name}</span>
                <span className="text-[#6E7681]">ran</span>
                <span className="font-mono text-[#CCCCCC]">
                  {LANGUAGE_OPTIONS[activeRun.language].fileName}
                </span>
                <span className="text-[#6E7681]">at {formatTime(activeRun.timestamp)}</span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[10px] text-[#8C8C8C]">
                <Shield className="h-3 w-3 text-[#4EC9B0]" />
                <span>
                  --network {activeRun.limits.network} · {activeRun.limits.memory} ·{' '}
                  {activeRun.limits.cpus} CPU · {activeRun.limits.pidsLimit} PIDs
                </span>
              </div>
            </div>

            {activeRun.timedOut && (
              <div className="flex items-center gap-2 border border-[#5C4914] bg-[#2E250E] px-3 py-2 text-[12px] text-[#D7BA7D]">
                <AlertOctagon className="h-4 w-4 shrink-0" />
                <span>
                  Container exceeded the {activeRun.limits.timeoutMs / 1000}s execution limit and
                  was killed and removed immediately.
                </span>
              </div>
            )}

            {/* STDOUT Block */}
            <div>
              <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.07em] text-[#8C8C8C]">
                <span>stdout</span>
                {activeRun.truncated && (
                  <span className="text-[#CCA700]">Truncated at 64 KB</span>
                )}
              </div>
              <pre className="min-h-[60px] overflow-x-auto whitespace-pre-wrap break-words border border-[#2B2B2B] bg-[#141414] p-3 font-mono text-[12.5px] leading-[1.55] text-[#D4D4D4]">
                {activeRun.stdout.length > 0 ? (
                  activeRun.stdout
                ) : (
                  <span className="italic text-[#606060]">(no standard output)</span>
                )}
              </pre>
            </div>

            {/* STDERR Block (shown whenever non-empty) */}
            {activeRun.stderr.length > 0 && (
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.07em] text-[#F48771]">
                  stderr
                </div>
                <pre className="overflow-x-auto whitespace-pre-wrap break-words border border-[#5A1D1D] bg-[#241313] p-3 font-mono text-[12.5px] leading-[1.55] text-[#F48771]">
                  {activeRun.stderr}
                </pre>
              </div>
            )}

            {/* VS Code Terminal Completion Line */}
            <div className="border-t border-[#262626] pt-2 font-mono text-[11px] tabular-nums text-[#6E7681]">
              {activeRun.timedOut
                ? `[Killed] container terminated after ${(activeRun.limits.timeoutMs / 1000).toFixed(1)}s timeout`
                : `[Done] exited with code=${activeRun.exitCode ?? '?'} in ${activeRun.executionTimeMs} ms`}
            </div>
          </div>
        )}
      </div>

      {/* Interactive Collapsible STDIN Drawer (Synced via Yjs across room) */}
      <div
        className={`flex shrink-0 flex-col border-t border-[#2B2B2B] bg-[#181818] ${
          stdinOpen ? 'h-[132px]' : 'h-[29px]'
        }`}
      >
        <div className="flex h-[28px] shrink-0 items-center justify-between border-b border-[#252526] px-3 select-none">
          <button
            type="button"
            onClick={() => setStdinOpen((o) => !o)}
            className="flex items-center gap-1.5 text-left hover:text-white"
            aria-expanded={stdinOpen}
          >
            {stdinOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-[#8C8C8C]" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5 text-[#8C8C8C]" />
            )}
            <span className="text-[10px] font-semibold uppercase tracking-[0.07em] text-[#BBBBBB]">
              Standard Input (stdin)
            </span>
            <span className="hidden text-[10px] text-[#6E7681] sm:inline">synced across room</span>
          </button>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] tabular-nums text-[#6E7681]">
              {stdinBytes} B
            </span>
            {stdin.length > 0 && (
              <button
                type="button"
                onClick={() => onStdinChange('')}
                className="text-[10px] text-[#8C8C8C] hover:text-white"
              >
                Clear
              </button>
            )}
          </div>
        </div>
        {stdinOpen && (
          <textarea
            aria-label="Standard Input (stdin)"
            value={stdin}
            onChange={(e) => onStdinChange(e.target.value)}
            placeholder="Optional stdin piped into the sandbox process..."
            spellCheck={false}
            className="h-full w-full resize-none bg-[#141414] px-3 py-2 font-mono text-[12.5px] leading-[1.45] text-[#D4D4D4] placeholder-[#555555] focus:outline-none focus:ring-1 focus:ring-inset focus:ring-[#007FD4]"
          />
        )}
      </div>
    </section>
  );
};
