import React, { useState } from 'react';
import { ArrowRight, Code2, Plus, Shield, Terminal, Users } from 'lucide-react';
import { CURSOR_COLORS, LANGUAGE_LIST } from '../constants';
import { createRoom } from '../api';
import type { SupportedLanguage, UserProfile } from '../types';

interface LobbyModalProps {
  initialRoomId: string | null;
  initialProfile: UserProfile;
  onEnterRoom: (roomId: string, profile: UserProfile) => void;
}

function extractRoomId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.includes('://') || trimmed.includes('room=')) {
      const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://local/?${trimmed}`);
      const fromQuery = parsed.searchParams.get('room');
      if (fromQuery) return fromQuery.trim();
    }
  } catch {
    // Fall back to direct string parsing
  }
  return trimmed.replace(/[^a-zA-Z0-9_-]/g, '');
}

export const LobbyModal: React.FC<LobbyModalProps> = ({
  initialRoomId,
  initialProfile,
  onEnterRoom,
}) => {
  const [mode, setMode] = useState<'create' | 'join'>(initialRoomId ? 'join' : 'create');
  const [displayName, setDisplayName] = useState(initialProfile.name);
  const [color, setColor] = useState(initialProfile.color);
  const [language, setLanguage] = useState<SupportedLanguage>('python');
  const [roomInput, setRoomInput] = useState(initialRoomId ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) {
      setError('Enter a display name so collaborators can identify your cursor.');
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const profile: UserProfile = { name: cleanName.slice(0, 32), color };
      if (mode === 'join') {
        const targetRoom = extractRoomId(roomInput);
        if (targetRoom.length < 3) {
          setError('Enter a valid room ID or paste a full invite link.');
          setSubmitting(false);
          return;
        }
        onEnterRoom(targetRoom, profile);
      } else {
        const created = await createRoom(language);
        onEnterRoom(created.roomId, profile);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach PairCode server.');
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#181818] p-4">
      {/* Subtle VS Code workbench grid background */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
          backgroundSize: '32px 32px',
        }}
      />

      <div className="relative w-full max-w-[540px] border border-[#2B2B2B] bg-[#1F1F1F] shadow-2xl">
        {/* VS Code Window Title Strip */}
        <div className="flex h-9 items-center justify-between border-b border-[#2B2B2B] bg-[#181818] px-3">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-[#0078D4]" />
            <span className="text-[12px] font-semibold tracking-tight text-white">PairCode</span>
            <span className="text-[11px] text-[#8C8C8C]">— Collaborative Workbench</span>
          </div>
          <span className="font-mono text-[10px] text-[#8C8C8C]">CRDT · DOCKER SANDBOX</span>
        </div>

        <form onSubmit={handleSubmit} className="p-5">
          {/* Header */}
          <div className="mb-5">
            <h1 className="text-[17px] font-semibold tracking-tight text-white">
              {initialRoomId
                ? `Join coding room ${initialRoomId}`
                : 'Open a collaborative coding room'}
            </h1>
            <p className="mt-1 text-[12px] leading-relaxed text-[#9D9D9D]">
              Conflict-free Yjs editing with live remote cursors and ephemeral Docker containers
              (Python 3, Node.js, C++).
            </p>
          </div>

          {/* Mode Tabs */}
          <div className="mb-4 grid grid-cols-2 border border-[#2B2B2B] bg-[#181818] p-0.5">
            <button
              type="button"
              onClick={() => {
                setMode('create');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-1.5 text-[12px] font-medium transition-colors ${
                mode === 'create'
                  ? 'bg-[#252526] text-white border-t-2 border-t-[#0078D4]'
                  : 'text-[#8C8C8C] hover:text-[#CCCCCC]'
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              Create New Room
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('join');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-1.5 text-[12px] font-medium transition-colors ${
                mode === 'join'
                  ? 'bg-[#252526] text-white border-t-2 border-t-[#0078D4]'
                  : 'text-[#8C8C8C] hover:text-[#CCCCCC]'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Join Existing Room
            </button>
          </div>

          {/* Identity Section */}
          <div className="space-y-3.5">
            <div>
              <label
                htmlFor="paircode-display-name"
                className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.06em] text-[#9D9D9D]"
              >
                Display Name
              </label>
              <input
                id="paircode-display-name"
                type="text"
                autoFocus
                maxLength={32}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Ada Lovelace"
                className="w-full border border-[#3C3C3C] bg-[#181818] px-3 py-2 text-[13px] text-white placeholder-[#6A6A6A] focus:border-[#007FD4]"
              />
            </div>

            {/* Cursor Color + Live Monaco Cursor Flag Preview */}
            <div>
              <div className="mb-2 flex items-end justify-between gap-2">
                <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#9D9D9D]">
                  Cursor Color
                </span>
                <div className="flex items-center gap-2 pt-3 font-mono text-[11px] text-[#9D9D9D]">
                  <span>Preview:</span>
                  <span className="inline-flex items-center border border-[#2B2B2B] bg-[#141414] px-2 py-0.5">
                    <span className="text-[#569CD6]">def</span>
                    <span className="ml-1 text-[#DCDCAA]">solve</span>
                    <span
                      className="relative mx-0.5 inline-block h-3.5 w-[2px] align-middle"
                      style={{ backgroundColor: color }}
                    >
                      <span
                        className="absolute -top-4 left-0 whitespace-nowrap rounded-sm px-1 text-[9px] font-sans font-semibold leading-[13px] text-[#111111]"
                        style={{ backgroundColor: color }}
                      >
                        {displayName.trim() || 'You'}
                      </span>
                    </span>
                    <span className="text-[#CCCCCC]">():</span>
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {CURSOR_COLORS.map((swatch) => {
                  const selected = swatch.hex === color;
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      title={swatch.name}
                      aria-label={`Select ${swatch.name} cursor color`}
                      onClick={() => setColor(swatch.hex)}
                      className={`h-6 w-6 rounded-sm border transition-transform ${
                        selected
                          ? 'scale-110 border-white ring-1 ring-white/60'
                          : 'border-[#3C3C3C] hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Mode-Specific Field */}
            {mode === 'create' ? (
              <div>
                <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.06em] text-[#9D9D9D]">
                  Initial Runtime
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {LANGUAGE_LIST.map((opt) => {
                    const active = opt.id === language;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLanguage(opt.id)}
                        className={`flex items-center gap-2 border px-2.5 py-2 text-left text-[12px] transition-colors ${
                          active
                            ? 'border-[#0078D4] bg-[#252526] text-white'
                            : 'border-[#2B2B2B] bg-[#181818] text-[#9D9D9D] hover:border-[#3C3C3C] hover:text-[#CCCCCC]'
                        }`}
                      >
                        <span
                          className="inline-flex h-5 w-6 shrink-0 items-center justify-center rounded-sm font-mono text-[10px] font-bold text-white"
                          style={{ backgroundColor: opt.badgeColor }}
                        >
                          {opt.shortLabel}
                        </span>
                        <span className="truncate font-medium">{opt.label.split(' ')[0]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div>
                <label
                  htmlFor="paircode-room-id"
                  className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.06em] text-[#9D9D9D]"
                >
                  Room ID or Invite Link
                </label>
                <input
                  id="paircode-room-id"
                  type="text"
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value)}
                  placeholder="e.g. a8f3-k2m9 or paste full invite URL"
                  className="w-full border border-[#3C3C3C] bg-[#181818] px-3 py-2 font-mono text-[13px] text-white placeholder-[#6A6A6A] focus:border-[#007FD4]"
                />
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="border border-[#5A1D1D] bg-[#3A1616] px-3 py-2 text-[12px] text-[#F48771]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 flex w-full items-center justify-center gap-2 bg-[#0078D4] px-4 py-2.5 text-[13px] font-medium text-white transition-colors hover:bg-[#026EC1] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>
                {submitting
                  ? mode === 'create'
                    ? 'Creating Room...'
                    : 'Joining Room...'
                  : mode === 'create'
                    ? 'Create Room & Open IDE'
                    : 'Enter Collaborative Workspace'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {/* Sandbox Capabilities Footer Strip */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#2B2B2B] pt-3 text-[11px] text-[#8C8C8C]">
            <span className="inline-flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 text-[#4EC9B0]" />
              <code>--network none</code> · 128MB · 0.5 CPU · 64 PIDs
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Terminal className="h-3.5 w-3.5 text-[#569CD6]" />
              5s hard timeout
            </span>
          </div>
        </form>
      </div>
    </div>
  );
};
