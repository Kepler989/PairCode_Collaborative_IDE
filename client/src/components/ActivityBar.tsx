import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  FileCode2,
  Files,
  ShieldCheck,
  Users,
  AlertTriangle,
  Pencil,
  Check,
  Terminal,
  X,
} from 'lucide-react';
import { CURSOR_COLORS, LANGUAGE_OPTIONS, SNIPPET_PRESETS } from '../constants';
import type {
  Collaborator,
  HealthSnapshot,
  SidebarView,
  SupportedLanguage,
  UserProfile,
} from '../types';

interface ActivityBarProps {
  activeView: SidebarView;
  onSelectView: (view: SidebarView) => void;
  language: SupportedLanguage;
  collaborators: Collaborator[];
  profile: UserProfile;
  health: HealthSnapshot | null;
  onUpdateProfile: (next: UserProfile) => void;
  onLoadSnippet: (code: string, stdin: string, title: string) => void;
}

export const ActivityBar: React.FC<ActivityBarProps> = ({
  activeView,
  onSelectView,
  language,
  collaborators,
  profile,
  health,
  onUpdateProfile,
  onLoadSnippet,
}) => {
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftName, setDraftName] = useState(profile.name);
  const [draftColor, setDraftColor] = useState(profile.color);

  const toggleView = (view: Exclude<SidebarView, null>) => {
    onSelectView(activeView === view ? null : view);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftName.trim();
    if (cleaned) {
      onUpdateProfile({ name: cleaned.slice(0, 32), color: draftColor });
    }
    setEditingProfile(false);
  };

  const currentLang = LANGUAGE_OPTIONS[language];

  return (
    <div className="relative flex h-full shrink-0 select-none">
      {/* VS Code 46px Activity Bar */}
      <nav
        aria-label="Workbench navigation"
        className="z-20 flex w-[46px] flex-col items-center border-r border-[#2B2B2B] bg-[#181818] py-1"
      >
        <button
          type="button"
          onClick={() => toggleView('explorer')}
          title="Explorer & Starter Snippets (Ctrl+B)"
          aria-label="Explorer & Starter Snippets"
          aria-pressed={activeView === 'explorer'}
          className={`relative flex h-11 w-full items-center justify-center transition-colors ${
            activeView === 'explorer'
              ? 'text-white'
              : 'text-[#858585] hover:text-[#CCCCCC]'
          }`}
        >
          {activeView === 'explorer' && (
            <span className="absolute left-0 top-1 bottom-1 w-[2px] bg-[#0078D4]" />
          )}
          <Files className="h-5 w-5" strokeWidth={1.6} />
        </button>

        <button
          type="button"
          onClick={() => toggleView('collaborators')}
          title={`Collaborators (${collaborators.length} online)`}
          aria-label={`Collaborators (${collaborators.length} online)`}
          aria-pressed={activeView === 'collaborators'}
          className={`relative flex h-11 w-full items-center justify-center transition-colors ${
            activeView === 'collaborators'
              ? 'text-white'
              : 'text-[#858585] hover:text-[#CCCCCC]'
          }`}
        >
          {activeView === 'collaborators' && (
            <span className="absolute left-0 top-1 bottom-1 w-[2px] bg-[#0078D4]" />
          )}
          <Users className="h-5 w-5" strokeWidth={1.6} />
          <span className="absolute right-1.5 top-2 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#0078D4] px-1 font-mono text-[9px] font-bold text-white">
            {collaborators.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => toggleView('sandbox')}
          title="Docker Sandbox Security & Limits"
          aria-label="Docker Sandbox Security & Limits"
          aria-pressed={activeView === 'sandbox'}
          className={`relative flex h-11 w-full items-center justify-center transition-colors ${
            activeView === 'sandbox'
              ? 'text-white'
              : 'text-[#858585] hover:text-[#CCCCCC]'
          }`}
        >
          {activeView === 'sandbox' && (
            <span className="absolute left-0 top-1 bottom-1 w-[2px] bg-[#0078D4]" />
          )}
          <ShieldCheck className="h-5 w-5" strokeWidth={1.6} />
        </button>
      </nav>

      {/* Mobile overlay backdrop when drawer is open (< md) */}
      {activeView && (
        <div
          className="fixed inset-0 z-20 bg-black/50 md:hidden"
          onClick={() => onSelectView(null)}
          aria-hidden="true"
        />
      )}

      {/* Collapsible Side Bar Drawer (Inline on md+, Overlay Drawer on < md) */}
      {activeView && (
        <aside className="fixed bottom-[24px] left-[46px] top-[40px] z-30 flex w-[244px] flex-col border-r border-[#2B2B2B] bg-[#181818] shadow-2xl md:static md:h-full md:w-[240px] md:shadow-none">
          {activeView === 'explorer' && (
            <div className="flex h-full flex-col overflow-y-auto">
              <div className="flex h-9 items-center justify-between px-3 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#BBBBBB]">
                <span>Explorer</span>
                <button
                  type="button"
                  onClick={() => onSelectView(null)}
                  aria-label="Close sidebar"
                  className="rounded-sm p-0.5 text-[#8C8C8C] hover:bg-[#2A2D2E] hover:text-white md:hidden"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="border-t border-[#2B2B2B] px-2 py-2">
                <div className="flex items-center gap-1 px-1 pb-1 text-[10px] font-semibold uppercase tracking-[0.07em] text-[#8C8C8C]">
                  <ChevronDown className="h-3 w-3" />
                  <span>PAIRCODE-WORKSPACE</span>
                </div>
                <div className="flex items-center gap-2 rounded-sm bg-[#2A2D2E] px-2 py-1.5 text-[12px] text-white">
                  <FileCode2 className="h-3.5 w-3.5" style={{ color: currentLang.badgeColor }} />
                  <span className="font-mono">{currentLang.fileName}</span>
                  <span className="ml-auto font-mono text-[10px] text-[#4EC9B0]">CRDT</span>
                </div>
              </div>

              <div className="border-t border-[#2B2B2B] px-2 py-2">
                <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.07em] text-[#8C8C8C]">
                  Load Diagnostic Snippet
                </div>
                <div className="space-y-1">
                  {SNIPPET_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        onLoadSnippet(preset.code[language], preset.stdin, preset.title)
                      }
                      className="group flex w-full flex-col rounded-sm px-2 py-1.5 text-left transition-colors hover:bg-[#2A2D2E]"
                    >
                      <span className="flex items-center gap-1.5 text-[12px] font-medium text-[#CCCCCC] group-hover:text-white">
                        <Terminal className="h-3 w-3 text-[#8C8C8C] group-hover:text-[#0078D4]" />
                        {preset.title}
                      </span>
                      <span className="mt-0.5 pl-4 text-[11px] text-[#8C8C8C]">
                        {preset.description}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeView === 'collaborators' && (
            <div className="flex h-full flex-col overflow-y-auto">
              <div className="flex h-9 items-center justify-between px-3">
                <span className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#BBBBBB]">
                  Collaborators
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-[#4EC9B0]">
                    {collaborators.length} online
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectView(null)}
                    aria-label="Close sidebar"
                    className="rounded-sm p-0.5 text-[#8C8C8C] hover:bg-[#2A2D2E] hover:text-white md:hidden"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="border-t border-[#2B2B2B] p-2">
                {editingProfile ? (
                  <form
                    onSubmit={handleSaveProfile}
                    className="space-y-2 border border-[#3C3C3C] bg-[#1F1F1F] p-2.5"
                  >
                    <input
                      type="text"
                      value={draftName}
                      maxLength={32}
                      onChange={(e) => setDraftName(e.target.value)}
                      className="w-full border border-[#3C3C3C] bg-[#181818] px-2 py-1 text-[12px] text-white"
                      autoFocus
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {CURSOR_COLORS.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => setDraftColor(c.hex)}
                          className={`h-4 w-4 rounded-sm ${
                            draftColor === c.hex ? 'ring-1 ring-white' : ''
                          }`}
                          style={{ backgroundColor: c.hex }}
                        />
                      ))}
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingProfile(false)}
                        className="px-2 py-0.5 text-[11px] text-[#8C8C8C] hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="flex items-center gap-1 bg-[#0078D4] px-2 py-0.5 text-[11px] text-white hover:bg-[#026EC1]"
                      >
                        <Check className="h-3 w-3" />
                        Save
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-1">
                    {collaborators.map((peer) => (
                      <div
                        key={peer.clientId}
                        className="flex items-center justify-between rounded-sm px-2 py-1.5 hover:bg-[#2A2D2E]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: peer.color }}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-[12px] font-medium text-[#E0E0E0]">
                              {peer.name}
                              {peer.isLocal && (
                                <span className="ml-1 text-[10px] text-[#8C8C8C]">(you)</span>
                              )}
                            </div>
                            <div className="font-mono text-[10px] tabular-nums text-[#8C8C8C]">
                              {peer.cursor
                                ? `Ln ${peer.cursor.lineNumber}, Col ${peer.cursor.column}`
                                : 'Viewing editor'}
                            </div>
                          </div>
                        </div>

                        {peer.isLocal && (
                          <button
                            type="button"
                            onClick={() => {
                              setDraftName(profile.name);
                              setDraftColor(profile.color);
                              setEditingProfile(true);
                            }}
                            title="Edit display name & cursor color"
                            className="rounded-sm p-1 text-[#8C8C8C] hover:bg-[#37373D] hover:text-white"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeView === 'sandbox' && (
            <div className="flex h-full flex-col overflow-y-auto">
              <div className="flex h-9 items-center justify-between px-3 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#BBBBBB]">
                <span>Sandbox Isolation</span>
                <button
                  type="button"
                  onClick={() => onSelectView(null)}
                  aria-label="Close sidebar"
                  className="rounded-sm p-0.5 text-[#8C8C8C] hover:bg-[#2A2D2E] hover:text-white md:hidden"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-3 border-t border-[#2B2B2B] p-3 text-[11px]">
                <div className="border border-[#2B2B2B] bg-[#1F1F1F] p-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-semibold text-[#D4D4D4]">
                      {health?.docker.executionBackend === 'local'
                        ? 'Process Sandbox'
                        : 'Docker Engine'}
                    </span>
                    {health?.docker.dockerReachable ||
                    health?.docker.executionBackend === 'local' ? (
                      <span className="inline-flex items-center gap-1 text-[#4EC9B0]">
                        <CheckCircle2 className="h-3 w-3" />
                        {health?.docker.executionBackend === 'local' ? 'Local Ready' : 'Ready'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#CCA700]">
                        <AlertTriangle className="h-3 w-3" />
                        {health ? 'Unavailable' : 'Checking'}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1 font-mono text-[10px] text-[#9D9D9D]">
                    <div className="flex justify-between">
                      <span>Snapshot store</span>
                      <span className="text-[#CCCCCC]">{health?.persistence ?? 'sqlite'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Python runtime</span>
                      <span className={health?.docker.images.python ? 'text-[#4EC9B0]' : 'text-[#F48771]'}>
                        {health?.docker.images.python ? 'ready' : 'missing'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Node.js runtime</span>
                      <span className={health?.docker.images.javascript ? 'text-[#4EC9B0]' : 'text-[#F48771]'}>
                        {health?.docker.images.javascript ? 'ready' : 'missing'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>C++ runtime</span>
                      <span className={health?.docker.images.cpp ? 'text-[#4EC9B0]' : 'text-[#F48771]'}>
                        {health?.docker.images.cpp ? 'ready' : 'missing'}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.07em] text-[#8C8C8C]">
                    Enforced Container Policy
                  </div>
                  <dl className="space-y-1.5 font-mono text-[11px]">
                    {[
                      ['Network', '--network none'],
                      ['Memory', '128m (swap 128m)'],
                      ['CPU Quota', '--cpus 0.5'],
                      ['Fork Guard', '--pids-limit 64'],
                      ['Root FS', '--read-only'],
                      ['Scratch', 'tmpfs /tmp (16m)'],
                      ['Capabilities', '--cap-drop ALL'],
                      ['Hard Kill', '5,000 ms timeout'],
                    ].map(([label, value]) => (
                      <div
                        key={label}
                        className="flex items-center justify-between border-b border-[#242424] pb-1"
                      >
                        <dt className="font-sans text-[#8C8C8C]">{label}</dt>
                        <dd className="text-[#CCCCCC]">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            </div>
          )}
        </aside>
      )}
    </div>
  );
};
