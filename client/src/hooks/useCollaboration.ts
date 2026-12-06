import { useCallback, useEffect, useRef, useState } from 'react';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { resolveWsBase } from '../api';
import { isDefaultTemplateCode, LANGUAGE_OPTIONS } from '../constants';
import type {
  Collaborator,
  ConnectionStatus,
  ExecutionResult,
  RunningState,
  SupportedLanguage,
  UserProfile,
} from '../types';

export interface CollaborationState {
  doc: Y.Doc | null;
  provider: WebsocketProvider | null;
  yText: Y.Text | null;
  synced: boolean;
  connectionStatus: ConnectionStatus;
  language: SupportedLanguage;
  stdin: string;
  runningBy: RunningState | null;
  executions: ExecutionResult[];
  collaborators: Collaborator[];
  setLanguage: (lang: SupportedLanguage, forceTemplate?: boolean) => void;
  setStdin: (value: string) => void;
  replaceCode: (code: string, stdinValue?: string) => void;
  updateLocalCursor: (lineNumber: number, column: number) => void;
  clearExecutions: () => void;
  appendFallbackExecution: (result: ExecutionResult) => void;
}

function isLanguage(value: unknown): value is SupportedLanguage {
  return value === 'python' || value === 'javascript' || value === 'cpp';
}

export function useCollaboration(
  roomId: string | null,
  profile: UserProfile | null
): CollaborationState {
  const [doc, setDoc] = useState<Y.Doc | null>(null);
  const [provider, setProvider] = useState<WebsocketProvider | null>(null);
  const [synced, setSynced] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('reconnecting');
  const [language, setLanguageState] = useState<SupportedLanguage>('python');
  const [stdin, setStdinState] = useState<string>('10');
  const [runningBy, setRunningBy] = useState<RunningState | null>(null);
  const [executions, setExecutions] = useState<ExecutionResult[]>([]);
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);

  const profileRef = useRef<UserProfile | null>(profile);
  profileRef.current = profile;

  const docRef = useRef<Y.Doc | null>(null);
  const providerRef = useRef<WebsocketProvider | null>(null);

  useEffect(() => {
    if (!roomId || !profileRef.current) {
      setDoc(null);
      setProvider(null);
      setSynced(false);
      setConnectionStatus('offline');
      setCollaborators([]);
      setExecutions([]);
      setRunningBy(null);
      return;
    }

    const yDoc = new Y.Doc();
    const wsProvider = new WebsocketProvider(resolveWsBase(), roomId, yDoc, {
      connect: true,
      maxBackoffTime: 4000,
    });

    docRef.current = yDoc;
    providerRef.current = wsProvider;
    setDoc(yDoc);
    setProvider(wsProvider);
    setSynced(false);
    setConnectionStatus(navigator.onLine ? 'reconnecting' : 'offline');

    const yMeta = yDoc.getMap<unknown>('meta');
    const yExecutions = yDoc.getArray<ExecutionResult>('executions');

    const syncMetaFromDoc = () => {
      const langVal = yMeta.get('language');
      if (isLanguage(langVal)) {
        setLanguageState(langVal);
      }
      const stdinVal = yMeta.get('stdin');
      if (typeof stdinVal === 'string') {
        setStdinState(stdinVal);
      }
      const runningVal = yMeta.get('runningBy');
      if (runningVal && typeof runningVal === 'object') {
        setRunningBy(runningVal as RunningState);
      } else {
        setRunningBy(null);
      }
    };

    const syncExecutionsFromDoc = () => {
      setExecutions(yExecutions.toArray());
    };

    const syncAwareness = () => {
      const states = wsProvider.awareness.getStates();
      const localId = wsProvider.awareness.clientID;
      const list: Collaborator[] = [];

      states.forEach((state, clientId) => {
        const user = state?.user as { name?: string; color?: string } | undefined;
        if (!user?.name) return;
        const cursor = state?.cursor as { lineNumber?: number; column?: number } | undefined;
        list.push({
          clientId,
          name: user.name,
          color: user.color ?? '#0078D4',
          isLocal: clientId === localId,
          cursor:
            cursor && typeof cursor.lineNumber === 'number' && typeof cursor.column === 'number'
              ? { lineNumber: cursor.lineNumber, column: cursor.column }
              : undefined,
        });
      });

      // Local user first, then alphabetical by display name
      list.sort((a, b) => {
        if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

      setCollaborators(list);
    };

    wsProvider.awareness.setLocalStateField('user', {
      name: profileRef.current.name,
      color: profileRef.current.color,
    });

    yMeta.observe(syncMetaFromDoc);
    yExecutions.observe(syncExecutionsFromDoc);
    wsProvider.awareness.on('change', syncAwareness);

    const handleStatus = ({ status }: { status: 'connected' | 'disconnected' | 'connecting' }) => {
      if (!navigator.onLine) {
        setConnectionStatus('offline');
        return;
      }
      if (status === 'connected') {
        setConnectionStatus('connected');
      } else if (status === 'connecting') {
        setConnectionStatus('reconnecting');
      } else {
        setConnectionStatus('reconnecting');
      }
    };

    const handleSync = (isSynced: boolean) => {
      setSynced(isSynced);
      if (isSynced) {
        syncMetaFromDoc();
        syncExecutionsFromDoc();
        syncAwareness();
      }
    };

    const handleOffline = () => setConnectionStatus('offline');
    const handleOnline = () => {
      setConnectionStatus(wsProvider.wsconnected ? 'connected' : 'reconnecting');
    };

    wsProvider.on('status', handleStatus);
    wsProvider.on('sync', handleSync);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    syncMetaFromDoc();
    syncExecutionsFromDoc();
    syncAwareness();

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      wsProvider.off('status', handleStatus);
      wsProvider.off('sync', handleSync);
      wsProvider.awareness.off('change', syncAwareness);
      yMeta.unobserve(syncMetaFromDoc);
      yExecutions.unobserve(syncExecutionsFromDoc);
      wsProvider.awareness.setLocalState(null);
      wsProvider.destroy();
      yDoc.destroy();
      docRef.current = null;
      providerRef.current = null;
    };
  }, [roomId]);

  // Update local awareness profile live without reconnecting
  useEffect(() => {
    if (!providerRef.current || !profile) return;
    providerRef.current.awareness.setLocalStateField('user', {
      name: profile.name,
      color: profile.color,
    });
  }, [profile]);

  const setLanguage = useCallback((nextLang: SupportedLanguage, forceTemplate = false) => {
    const yDoc = docRef.current;
    if (!yDoc) return;
    const spec = LANGUAGE_OPTIONS[nextLang];
    yDoc.transact(() => {
      const yMeta = yDoc.getMap<unknown>('meta');
      yMeta.set('language', nextLang);

      const yText = yDoc.getText('monaco');
      const currentCode = yText.toString();
      if (forceTemplate || currentCode.trim().length === 0 || isDefaultTemplateCode(currentCode)) {
        yText.delete(0, yText.length);
        yText.insert(0, spec.defaultCode);
      }
    }, 'local-language-switch');
  }, []);

  const setStdin = useCallback((value: string) => {
    const yDoc = docRef.current;
    setStdinState(value);
    if (!yDoc) return;
    yDoc.transact(() => {
      yDoc.getMap<unknown>('meta').set('stdin', value);
    }, 'local-stdin');
  }, []);

  const replaceCode = useCallback((code: string, stdinValue?: string) => {
    const yDoc = docRef.current;
    if (!yDoc) return;
    yDoc.transact(() => {
      const yText = yDoc.getText('monaco');
      yText.delete(0, yText.length);
      yText.insert(0, code);
      if (typeof stdinValue === 'string') {
        yDoc.getMap<unknown>('meta').set('stdin', stdinValue);
      }
    }, 'local-snippet');
  }, []);

  const updateLocalCursor = useCallback((lineNumber: number, column: number) => {
    if (!providerRef.current) return;
    providerRef.current.awareness.setLocalStateField('cursor', {
      lineNumber,
      column,
    });
  }, []);

  const clearExecutions = useCallback(() => {
    const yDoc = docRef.current;
    if (!yDoc) return;
    yDoc.transact(() => {
      const yExecutions = yDoc.getArray<ExecutionResult>('executions');
      if (yExecutions.length > 0) {
        yExecutions.delete(0, yExecutions.length);
      }
    }, 'local-clear-output');
  }, []);

  const appendFallbackExecution = useCallback((result: ExecutionResult) => {
    setExecutions((prev) => {
      if (prev.some((item) => item.id === result.id)) return prev;
      return [...prev, result];
    });
  }, []);

  return {
    doc,
    provider,
    yText: doc ? doc.getText('monaco') : null,
    synced,
    connectionStatus,
    language,
    stdin,
    runningBy,
    executions,
    collaborators,
    setLanguage,
    setStdin,
    replaceCode,
    updateLocalCursor,
    clearExecutions,
    appendFallbackExecution,
  };
}
