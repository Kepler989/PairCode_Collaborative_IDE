import { useCallback, useEffect, useRef, useState } from 'react';
import { executeCode, fetchHealth } from './api';
import { LANGUAGE_OPTIONS, pickRandomColor } from './constants';
import { useCollaboration } from './hooks/useCollaboration';
import { LobbyModal } from './components/LobbyModal';
import { TopBar } from './components/TopBar';
import { ActivityBar } from './components/ActivityBar';
import { CollaborativeEditor } from './components/CollaborativeEditor';
import { ExecutionPanel } from './components/ExecutionPanel';
import { StatusBar } from './components/StatusBar';
import type {
  HealthSnapshot,
  SidebarView,
  SplitDirection,
  SupportedLanguage,
  UserProfile,
} from './types';

const PROFILE_STORAGE_KEY = 'paircode.user.profile';

function loadStoredProfile(): UserProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    if (typeof parsed.name === 'string' && parsed.name.trim().length > 0 && typeof parsed.color === 'string') {
      return { name: parsed.name.trim().slice(0, 32), color: parsed.color };
    }
    return null;
  } catch {
    return null;
  }
}

function getRoomIdFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('room');
  if (!raw) return null;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.length >= 3 ? cleaned : null;
}

export function App() {
  const [urlRoomId, setUrlRoomId] = useState<string | null>(() => getRoomIdFromUrl());
  const [profile, setProfile] = useState<UserProfile | null>(() => loadStoredProfile());
  const [activeRoomId, setActiveRoomId] = useState<string | null>(() => {
    const existingRoom = getRoomIdFromUrl();
    const existingProfile = loadStoredProfile();
    return existingRoom && existingProfile ? existingRoom : null;
  });

  const [sidebarView, setSidebarView] = useState<SidebarView>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1280 ? 'collaborators' : null
  );
  const [splitDirection, setSplitDirection] = useState<SplitDirection>('horizontal');
  const [splitRatio, setSplitRatio] = useState(58);
  const [isDraggingSash, setIsDraggingSash] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [execError, setExecError] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState({ lineNumber: 1, column: 1 });
  const [health, setHealth] = useState<HealthSnapshot | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'editor' | 'console'>('editor');
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (ev: MediaQueryListEvent) => setIsDesktop(ev.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const workbenchRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2400);
  }, []);

  const collab = useCollaboration(activeRoomId, profile);

  // Sync browser back/forward navigation with ?room=
  useEffect(() => {
    const onPopState = () => {
      const nextRoom = getRoomIdFromUrl();
      setUrlRoomId(nextRoom);
      if (nextRoom && profile) {
        setActiveRoomId(nextRoom);
      } else {
        setActiveRoomId(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [profile]);

  // Periodically poll /api/health for Sandbox sidebar diagnostics
  useEffect(() => {
    if (!activeRoomId) return;
    let cancelled = false;
    const poll = async () => {
      const data = await fetchHealth();
      if (!cancelled) setHealth(data);
    };
    void poll();
    const interval = window.setInterval(poll, 20_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [activeRoomId]);

  const handleEnterRoom = useCallback((roomId: string, nextProfile: UserProfile) => {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(nextProfile));
    } catch {
      // Ignore storage errors
    }
    setProfile(nextProfile);
    setUrlRoomId(roomId);
    setActiveRoomId(roomId);

    const url = new URL(window.location.href);
    url.searchParams.set('room', roomId);
    window.history.pushState({}, '', url.toString());
  }, []);

  const handleLeaveRoom = useCallback(() => {
    setActiveRoomId(null);
    setUrlRoomId(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.pushState({}, '', url.toString());
  }, []);

  const handleUpdateProfile = useCallback(
    (nextProfile: UserProfile) => {
      setProfile(nextProfile);
      try {
        localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(nextProfile));
      } catch {
        // Ignore
      }
      showToast(`Updated identity to ${nextProfile.name}`);
    },
    [showToast]
  );

  const handleCopyInvite = useCallback(() => {
    if (!activeRoomId) return;
    const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(activeRoomId)}`;
    void navigator.clipboard.writeText(inviteUrl).then(() => {
      showToast('Invite link copied to clipboard');
    });
  }, [activeRoomId, showToast]);

  const handleLanguageChange = useCallback(
    (nextLang: SupportedLanguage) => {
      collab.setLanguage(nextLang, false);
      showToast(`Room language synced to ${LANGUAGE_OPTIONS[nextLang].label}`);
    },
    [collab, showToast]
  );

  const handleResetTemplate = useCallback(() => {
    const spec = LANGUAGE_OPTIONS[collab.language];
    collab.replaceCode(spec.defaultCode, spec.defaultStdin);
    showToast(`Loaded ${spec.label} starter template`);
  }, [collab, showToast]);

  const handleLoadSnippet = useCallback(
    (code: string, stdinValue: string, title: string) => {
      collab.replaceCode(code, stdinValue);
      showToast(`Loaded "${title}" snippet`);
    },
    [collab, showToast]
  );

  const handleCursorChange = useCallback(
    (lineNumber: number, column: number) => {
      setCursorPos({ lineNumber, column });
      collab.updateLocalCursor(lineNumber, column);
    },
    [collab]
  );

  const handleRunCode = useCallback(async () => {
    if (!activeRoomId || !profile || !collab.yText || isExecuting || collab.runningBy) {
      return;
    }

    setExecError(null);
    setIsExecuting(true);
    setMobilePane('console');

    try {
      const code = collab.yText.toString();
      const result = await executeCode({
        roomId: activeRoomId,
        language: collab.language,
        code,
        stdin: collab.stdin,
        triggeredBy: profile,
      });
      // Ensures output renders even if websocket momentarily lagged
      collab.appendFallbackExecution(result);
    } catch (err) {
      setExecError(err instanceof Error ? err.message : 'Code execution failed.');
    } finally {
      setIsExecuting(false);
    }
  }, [activeRoomId, profile, collab, isExecuting]);

  // Global VS Code shortcuts: Ctrl/Cmd+Enter to Run, Ctrl/Cmd+B to toggle Side Bar
  useEffect(() => {
    if (!activeRoomId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        void handleRunCode();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarView((prev) => (prev ? null : 'collaborators'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeRoomId, handleRunCode]);

  // Draggable VS Code split sash handling
  useEffect(() => {
    if (!isDraggingSash) return;

    const handleMove = (e: MouseEvent) => {
      const container = workbenchRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (splitDirection === 'horizontal') {
        const pct = ((e.clientX - rect.left) / rect.width) * 100;
        setSplitRatio(Math.min(78, Math.max(30, pct)));
      } else {
        const pct = ((e.clientY - rect.top) / rect.height) * 100;
        setSplitRatio(Math.min(78, Math.max(28, pct)));
      }
    };

    const handleUp = () => {
      setIsDraggingSash(false);
    };

    document.body.style.cursor =
      splitDirection === 'horizontal' ? 'col-resize' : 'row-resize';
    document.body.style.userSelect = 'none';

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [isDraggingSash, splitDirection]);

  if (!activeRoomId || !profile) {
    return (
      <LobbyModal
        initialRoomId={urlRoomId}
        initialProfile={profile ?? { name: '', color: pickRandomColor() }}
        onEnterRoom={handleEnterRoom}
      />
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#181818] text-[#CCCCCC]">
      <TopBar
        roomId={activeRoomId}
        language={collab.language}
        collaborators={collab.collaborators}
        connectionStatus={collab.connectionStatus}
        isExecuting={isExecuting}
        runningBy={collab.runningBy}
        onLanguageChange={handleLanguageChange}
        onRunCode={() => void handleRunCode()}
        onCopyInvite={handleCopyInvite}
        onLeaveRoom={handleLeaveRoom}
      />

      {/* Mobile View Switcher (< lg) */}
      <div className="flex border-b border-[#2B2B2B] bg-[#181818] lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePane('editor')}
          className={`flex-1 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] ${
            mobilePane === 'editor'
              ? 'border-b-2 border-[#0078D4] bg-[#1F1F1F] text-white'
              : 'text-[#8C8C8C]'
          }`}
        >
          Editor ({LANGUAGE_OPTIONS[collab.language].fileName})
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('console')}
          className={`flex-1 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] ${
            mobilePane === 'console'
              ? 'border-b-2 border-[#0078D4] bg-[#1F1F1F] text-white'
              : 'text-[#8C8C8C]'
          }`}
        >
          Output & STDIN ({collab.executions.length})
        </button>
      </div>

      {/* Main Workbench Area: Activity Bar + Side Bar + Split Editor/Console */}
      <main className="flex min-h-0 flex-1 overflow-hidden">
        <ActivityBar
          activeView={sidebarView}
          onSelectView={setSidebarView}
          language={collab.language}
          collaborators={collab.collaborators}
          profile={profile}
          health={health}
          onUpdateProfile={handleUpdateProfile}
          onLoadSnippet={handleLoadSnippet}
        />

        {/* Unified Single-Instance Workbench (Desktop Resizable Split / Mobile Tabbed) */}
        <div
          ref={workbenchRef}
          className={`flex min-h-0 min-w-0 flex-1 ${
            isDesktop
              ? splitDirection === 'horizontal'
                ? 'flex-row'
                : 'flex-col'
              : 'flex-col'
          }`}
        >
          <div
            className={
              isDesktop
                ? 'min-h-0 min-w-0'
                : mobilePane === 'editor'
                  ? 'flex min-h-0 flex-1 flex-col'
                  : 'hidden'
            }
            style={
              isDesktop
                ? {
                    flexBasis: `${splitRatio}%`,
                    flexGrow: 0,
                    flexShrink: 0,
                  }
                : undefined
            }
          >
            <CollaborativeEditor
              roomId={activeRoomId}
              language={collab.language}
              yText={collab.yText}
              provider={collab.provider}
              synced={collab.synced}
              collaborators={collab.collaborators}
              splitDirection={splitDirection}
              onToggleSplit={setSplitDirection}
              onCursorChange={handleCursorChange}
              onRunCode={() => void handleRunCode()}
              onResetTemplate={handleResetTemplate}
            />
          </div>

          {/* Draggable VS Code Sash (Desktop only) */}
          {isDesktop && (
            <div
              role="separator"
              aria-orientation={splitDirection === 'horizontal' ? 'vertical' : 'horizontal'}
              aria-label="Resize editor and output panes"
              onMouseDown={() => setIsDraggingSash(true)}
              className={`group relative shrink-0 bg-[#2B2B2B] transition-colors hover:bg-[#0078D4] ${
                isDraggingSash ? 'bg-[#0078D4]' : ''
              } ${
                splitDirection === 'horizontal'
                  ? 'w-[3px] cursor-col-resize'
                  : 'h-[3px] cursor-row-resize'
              }`}
            />
          )}

          <div
            className={
              isDesktop
                ? 'min-h-0 min-w-0 flex-1'
                : mobilePane === 'console'
                  ? 'flex min-h-0 flex-1 flex-col'
                  : 'hidden'
            }
          >
            <ExecutionPanel
              stdin={collab.stdin}
              onStdinChange={collab.setStdin}
              executions={collab.executions}
              isExecuting={isExecuting}
              runningBy={collab.runningBy}
              localError={execError}
              onClearHistory={collab.clearExecutions}
              onRunCode={() => void handleRunCode()}
            />
          </div>
        </div>
      </main>

      <StatusBar
        roomId={activeRoomId}
        connectionStatus={collab.connectionStatus}
        collaboratorCount={collab.collaborators.length}
        language={collab.language}
        cursor={cursorPos}
      />

      {/* VS Code Bottom-Right Notification Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-8 right-4 z-40 border border-[#3C3C3C] bg-[#252526] px-3.5 py-2 text-[12px] text-[#E0E0E0] shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
