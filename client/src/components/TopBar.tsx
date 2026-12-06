import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  Code2,
  Copy,
  Loader2,
  LogOut,
  Play,
  Wifi,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import { LANGUAGE_LIST, LANGUAGE_OPTIONS } from '../constants';
import type {
  Collaborator,
  ConnectionStatus,
  RunningState,
  SupportedLanguage,
} from '../types';

interface TopBarProps {
  roomId: string;
  language: SupportedLanguage;
  collaborators: Collaborator[];
  connectionStatus: ConnectionStatus;
  isExecuting: boolean;
  runningBy: RunningState | null;
  onLanguageChange: (lang: SupportedLanguage) => void;
  onRunCode: () => void;
  onCopyInvite: () => void;
  onLeaveRoom: () => void;
}

const isMac =
  typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/i.test(navigator.platform);

export const TopBar: React.FC<TopBarProps> = ({
  roomId,
  language,
  collaborators,
  connectionStatus,
  isExecuting,
  runningBy,
  onLanguageChange,
  onRunCode,
  onCopyInvite,
  onLeaveRoom,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    onCopyInvite();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const currentLang = LANGUAGE_OPTIONS[language];
  const busy = isExecuting || runningBy !== null;
  const visibleUsers = collaborators.slice(0, 5);
  const overflowCount = Math.max(0, collaborators.length - visibleUsers.length);

  return (
    <header className="flex h-10 shrink-0 items-center justify-between gap-1.5 border-b border-[#2B2B2B] bg-[#181818] px-2 select-none sm:gap-2 sm:px-2.5">
      {/* Left: Brand + Room ID + Copy Invite Link */}
      <div className="flex min-w-0 shrink items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onLeaveRoom}
          title="Switch or create room"
          className="flex shrink-0 items-center gap-1.5 rounded-sm px-1 py-1 text-[#CCCCCC] hover:bg-[#2A2D2E] hover:text-white sm:px-1.5"
        >
          <Code2 className="h-4 w-4 text-[#0078D4]" />
          <span className="hidden text-[12px] font-semibold tracking-tight text-white sm:inline">
            PairCode
          </span>
        </button>

        <span className="hidden h-4 w-px bg-[#2B2B2B] sm:inline-block" aria-hidden="true" />

        <div className="flex min-w-0 items-center border border-[#2B2B2B] bg-[#1F1F1F]">
          <span className="hidden px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.06em] text-[#8C8C8C] md:inline">
            Room
          </span>
          <span className="max-w-[74px] truncate px-1.5 py-0.5 font-mono text-[11px] text-[#E0E0E0] sm:max-w-none sm:px-2 sm:text-[12px]">
            {roomId}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap border-l border-[#2B2B2B] bg-[#252526] px-1.5 py-1 text-[11px] font-medium text-[#CCCCCC] transition-colors hover:bg-[#2A2D2E] hover:text-white sm:px-2.5"
            title="Copy shareable invite link"
            aria-label="Copy shareable invite link"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#4EC9B0]" />
                <span className="hidden text-[#4EC9B0] sm:inline">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Copy Invite Link</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Center: Synced Language Selector */}
      <div className="flex shrink-0 items-center gap-2">
        <label htmlFor="paircode-lang-select" className="sr-only">
          Programming Language
        </label>
        <div className="relative flex items-center border border-[#3C3C3C] bg-[#252526] transition-colors hover:border-[#555555]">
          <span
            className="ml-1.5 inline-flex h-4 min-w-[22px] items-center justify-center rounded-sm px-1 font-mono text-[9px] font-bold text-white"
            style={{ backgroundColor: currentLang.badgeColor }}
          >
            {currentLang.shortLabel}
          </span>
          <select
            id="paircode-lang-select"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value as SupportedLanguage)}
            className="w-[74px] cursor-pointer appearance-none bg-transparent py-1 pl-1.5 pr-5 text-[11px] font-medium text-[#E0E0E0] focus:outline-none sm:w-auto sm:pr-7 sm:text-[12px]"
          >
            {LANGUAGE_LIST.map((opt) => (
              <option key={opt.id} value={opt.id} className="bg-[#252526] text-[#CCCCCC]">
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-1.5 h-3.5 w-3.5 text-[#8C8C8C] sm:right-2"
            aria-hidden="true"
          />
        </div>
      </div>

      {/* Right: Active Users + Connection Status + Run Code */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {/* Active User Chips */}
        <div
          className="hidden items-center gap-1 lg:flex"
          aria-label={`${collaborators.length} active collaborators`}
        >
          {visibleUsers.map((user) => {
            const initials = user.name
              .split(/\s+/)
              .map((p) => p[0])
              .join('')
              .slice(0, 2)
              .toUpperCase();
            return (
              <div
                key={user.clientId}
                title={
                  `${user.name}${user.isLocal ? ' (You)' : ''}` +
                  (user.cursor
                    ? ` — Ln ${user.cursor.lineNumber}, Col ${user.cursor.column}`
                    : '')
                }
                className="flex items-center gap-1.5 border border-[#2B2B2B] bg-[#1F1F1F] px-2 py-0.5 text-[11px]"
              >
                <span
                  className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-[#111111]"
                  style={{ backgroundColor: user.color }}
                >
                  {initials}
                </span>
                <span className="max-w-[128px] truncate text-[#D4D4D4]">
                  {user.name}
                  {user.isLocal ? ' (you)' : ''}
                </span>
              </div>
            );
          })}
          {overflowCount > 0 && (
            <span className="border border-[#2B2B2B] bg-[#252526] px-1.5 py-0.5 font-mono text-[11px] text-[#9D9D9D]">
              +{overflowCount}
            </span>
          )}
        </div>

        {/* Connection Pill (always visible, compact icon on xs, full label on sm+) */}
        <div
          className={`flex items-center gap-1.5 border px-2 py-0.5 text-[11px] font-medium ${
            connectionStatus === 'connected'
              ? 'border-[#25443C] bg-[#192B27] text-[#4EC9B0]'
              : connectionStatus === 'reconnecting'
                ? 'border-[#4D3F14] bg-[#2D2612] text-[#CCA700]'
                : 'border-[#5A1D1D] bg-[#361616] text-[#F48771]'
          }`}
          title={`WebSocket CRDT status: ${connectionStatus}`}
          aria-label={`Connection status: ${connectionStatus}`}
        >
          {connectionStatus === 'connected' && <Wifi className="h-3 w-3 shrink-0" />}
          {connectionStatus === 'reconnecting' && <RefreshCw className="h-3 w-3 shrink-0 animate-spin" />}
          {connectionStatus === 'offline' && <WifiOff className="h-3 w-3 shrink-0" />}
          <span className="hidden capitalize sm:inline">{connectionStatus}</span>
        </div>

        {/* Prominent Run Code Trigger */}
        <button
          type="button"
          onClick={onRunCode}
          disabled={busy || connectionStatus === 'offline'}
          className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm bg-[#16825D] px-2.5 py-1 text-[12px] font-semibold text-white transition-colors hover:bg-[#1D9A6F] disabled:cursor-not-allowed disabled:opacity-60 sm:px-3"
          title={`Run code in isolated Docker container (${isMac ? 'Cmd+Enter' : 'Ctrl+Enter'})`}
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5 fill-current" />
          )}
          <span className="sm:hidden">{busy ? 'Run...' : 'Run'}</span>
          <span className="hidden sm:inline">{busy ? 'Running...' : 'Run Code'}</span>
          <kbd className="ml-0.5 hidden rounded-sm bg-black/25 px-1 py-0.5 font-mono text-[10px] font-normal text-white/85 md:inline">
            {isMac ? '⌘↵' : 'Ctrl↵'}
          </kbd>
        </button>

        <button
          type="button"
          onClick={onLeaveRoom}
          title="Leave room"
          aria-label="Leave room"
          className="rounded-sm p-1 text-[#8C8C8C] hover:bg-[#2A2D2E] hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
};
