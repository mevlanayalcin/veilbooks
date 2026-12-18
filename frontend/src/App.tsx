import { useState, type KeyboardEvent } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { ZamaProvider } from "@zama-fhe/react-sdk";
import { BookOpen, Building2, Gavel, ReceiptText, ScanEye, ShieldCheck, X } from "lucide-react";
import { wagmiConfig, zamaConfig } from "./config/chain";
import { AppProvider, useApp } from "./state/app";
import { Header } from "./components/Header";
import { FaucetPanel } from "./panels/FaucetPanel";
import { TreasuryPanel } from "./panels/TreasuryPanel";
import { PayslipPanel } from "./panels/PayslipPanel";
import { RfpPanel } from "./panels/RfpPanel";
import { AuditorPanel } from "./panels/AuditorPanel";
import { LiveProofPanel } from "./panels/LiveProofPanel";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 4_000 },
  },
});

type TabId = "proof" | "faucet" | "treasury" | "payslips" | "rfp" | "auditor";

const TABS: { id: TabId; label: string; hint: string; icon: typeof BookOpen }[] = [
  { id: "proof", label: "Live BSC Proof", hint: "on-chain · kms · rfp", icon: ShieldCheck },
  { id: "faucet", label: "Faucet & Shield", hint: "mint · approve · wrap", icon: BookOpen },
  { id: "treasury", label: "CFO Treasury & Payroll", hint: "fund · salaries · batch", icon: Building2 },
  { id: "payslips", label: "Employee Payslips", hint: "decrypt · claim · unwrap", icon: ReceiptText },
  { id: "rfp", label: "Sealed-Bid RFPs", hint: "bids · award · escrow", icon: Gavel },
  { id: "auditor", label: "Auditor Inspector", hint: "selective disclosure", icon: ScanEye },
];

function LedgerLog() {
  const { walk } = useApp();
  const toneClass: Record<string, string> = {
    info: "text-slate-veil",
    success: "text-teal-400",
    warn: "text-gold-400",
    error: "text-rust-400",
  };
  return (
    <section className="rounded-xl border border-ink-700 bg-ink-900/60">
      <div className="flex items-center justify-between border-b border-ink-700 px-4 py-2">
        <h2 className="font-ledger text-[10px] uppercase tracking-[0.16em] text-slate-veil">Walkthrough ledger</h2>
        <span className="font-ledger text-[10px] text-slate-veil/70">{walk.log.length} entries</span>
      </div>
      <ul className="max-h-44 overflow-auto px-4 py-2">
        {walk.log.map((entry) => (
          <li key={entry.id} className="flex gap-2 py-0.5 font-ledger text-[11px] leading-relaxed">
            <span className="text-slate-veil/60">{entry.at}</span>
            <span className={toneClass[entry.tone]}>{entry.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Toasts() {
  const { toasts, dismiss } = useApp();
  const toneClass: Record<string, string> = {
    info: "border-ink-600 bg-ink-800 text-slate-200",
    success: "border-teal-400/40 bg-teal-400/10 text-teal-400",
    warn: "border-gold-400/40 bg-gold-400/10 text-gold-400",
    error: "border-rust-400/40 bg-rust-400/10 text-rust-400",
  };
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(420px,90vw)] flex-col gap-2">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-[12px] shadow-lg ${toneClass[toast.tone]}`}
        >
          <span className="leading-snug">{toast.text}</span>
          <button type="button" onClick={() => dismiss(toast.id)} className="mt-0.5 opacity-60 hover:opacity-100">
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}

function Shell() {
  const { mode } = useApp();
  const [tab, setTab] = useState<TabId>("proof");

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % TABS.length;
    if (event.key === "ArrowLeft") nextIndex = (index - 1 + TABS.length) % TABS.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = TABS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = TABS[nextIndex].id;
    setTab(nextTab);
    document.getElementById(`tab-${nextTab}`)?.focus();
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <div className="border-b border-ink-700/80 bg-ink-900/40">
        <nav
          className="mx-auto flex max-w-[1280px] gap-1 overflow-x-auto px-5"
          role="tablist"
          aria-label="VeilBooks workspaces"
        >
          {TABS.map((item, index) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                id={`tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`panel-${item.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setTab(item.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={`group relative flex shrink-0 items-center gap-2 px-3 py-2.5 text-[12.5px] transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-gold-400 ${
                  active ? "text-gold-400" : "text-slate-veil hover:text-slate-100"
                }`}
              >
                <Icon size={13} />
                <span className="font-medium">{item.label}</span>
                <span className="hidden font-ledger text-[9.5px] uppercase tracking-[0.12em] text-slate-veil/60 md:inline">
                  {item.hint}
                </span>
                {active ? <span className="absolute inset-x-2 -bottom-px h-px bg-gold-400" /> : null}
              </button>
            );
          })}
        </nav>
      </div>

      <main
        id={`panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`tab-${tab}`}
        className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-5 sm:px-5"
      >
        {tab === "proof" ? <LiveProofPanel onNavigate={setTab} /> : null}
        {tab === "faucet" ? <FaucetPanel /> : null}
        {tab === "treasury" ? <TreasuryPanel /> : null}
        {tab === "payslips" ? <PayslipPanel /> : null}
        {tab === "rfp" ? <RfpPanel /> : null}
        {tab === "auditor" ? <AuditorPanel /> : null}

        {mode === "walkthrough" ? (
          <div className="mt-4">
            <LedgerLog />
          </div>
        ) : null}
      </main>

      <footer className="border-t border-ink-700/80 px-5 py-3">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 font-ledger text-[10px] text-slate-veil/70">
          <span>VeilBooks · Mevlana Yalcin · BNB Smart Chain Testnet 97 · Zama FHEVM 0.14.9 / SDK 3.9.2</span>
          <span>Public settlement, private books. Amounts live on chain as ciphertexts, never as numbers.</span>
        </div>
      </footer>
      <Toasts />
    </div>
  );
}

export function App() {
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <ZamaProvider config={zamaConfig}>
          <AppProvider>
            <Shell />
          </AppProvider>
        </ZamaProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
