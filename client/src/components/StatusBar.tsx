import React from 'react';
import { Radio, ShieldCheck, Users } from 'lucide-react';
import { LANGUAGE_OPTIONS } from '../constants';
import type { ConnectionStatus, SupportedLanguage } from '../types';

interface StatusBarProps {
  roomId: string;
  connectionStatus: ConnectionStatus;
  collaboratorCount: number;
  language: SupportedLanguage;
  cursor: { lineNumber: number; column: number };
}

export const StatusBar: React.FC<StatusBarProps> = ({
  roomId,
  connectionStatus,
  collaboratorCount,
  language,
  cursor,
}) => {
  const langSpec = LANGUAGE_OPTIONS[language];

  const badgeStyles =
    connectionStatus === 'connected'
      ? 'bg-[#0078D4] text-white'
      : connectionStatus === 'reconnecting'
        ? 'bg-[#9E7C00] text-white'
        : 'bg-[#A1260D] text-white';

  const statusText =
    connectionStatus === 'connected'
      ? 'Connected'
      : connectionStatus === 'reconnecting'
        ? 'Reconnecting'
        : 'Offline';

  return (
    <footer className="flex h-[24px] shrink-0 items-center justify-between border-t border-[#2B2B2B] bg-[#181818] text-[11px] text-[#CCCCCC] select-none">
      {/* Left: VS Code Remote-style Connection Indicator + Room + Peers */}
      <div className="flex h-full items-center">
        <div
          className={`flex h-full items-center gap-1.5 px-2.5 font-medium ${badgeStyles}`}
          title={`WebSocket CRDT connection: ${statusText}`}
        >
          <Radio className="h-3 w-3" />
          <span>{statusText}</span>
        </div>

        <div className="flex h-full items-center gap-3 px-3 text-[#9D9D9D]">
          <span className="hidden font-mono sm:inline">room:{roomId}</span>
          <span className="inline-flex items-center gap-1">
            <Users className="h-3 w-3" />
            <span className="tabular-nums">{collaboratorCount}</span>
          </span>
        </div>
      </div>

      {/* Right: Cursor Ln/Col, Indentation, Encoding, Language, Sandbox Limits */}
      <div className="flex h-full items-center gap-3.5 px-3 text-[#9D9D9D]">
        <span className="font-mono tabular-nums text-[#CCCCCC]">
          Ln {cursor.lineNumber}, Col {cursor.column}
        </span>
        <span className="hidden sm:inline">Spaces: 4</span>
        <span className="hidden md:inline">UTF-8</span>
        <span className="font-medium text-[#CCCCCC]">{langSpec.label}</span>
        <span
          className="hidden items-center gap-1 text-[#4EC9B0] lg:inline-flex"
          title="Hardened Docker sandbox limits enforced on every run"
        >
          <ShieldCheck className="h-3 w-3" />
          <span className="font-mono text-[10px]">--network none · 128m · 5s</span>
        </span>
      </div>
    </footer>
  );
};
