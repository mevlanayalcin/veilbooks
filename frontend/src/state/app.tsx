import { createContext, useCallback, useContext, useMemo, useReducer, useState, type ReactNode } from "react";
import { initialWalkthrough, walkthroughReducer, type Tone, type WalkthroughAction, type WalkthroughState } from "./walkthrough";

export type Mode = "live" | "walkthrough";

interface Toast {
  id: number;
  text: string;
  tone: Tone;
}

interface AppContextValue {
  mode: Mode;
  setMode: (mode: Mode) => void;
  orgId: number;
  setOrgId: (orgId: number) => void;
  walk: WalkthroughState;
  dispatch: (action: WalkthroughAction) => void;
  toasts: Toast[];
  notify: (text: string, tone?: Tone) => void;
  dismiss: (id: number) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>("live");
  const [orgId, setOrgId] = useState(1);
  const [walk, dispatch] = useReducer(walkthroughReducer, initialWalkthrough);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const notify = useCallback((text: string, tone: Tone = "info") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((current) => [...current.slice(-2), { id, text, tone }]);
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({ mode, setMode, orgId, setOrgId, walk, dispatch, toasts, notify, dismiss }),
    [mode, orgId, walk, toasts, notify, dismiss],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used inside AppProvider");
  return context;
}
