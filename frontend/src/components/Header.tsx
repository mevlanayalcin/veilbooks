import { useAccount, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { ExternalLink, FlaskConical, Radio, Wallet } from "lucide-react";
import {
  bscscanAddress,
  CUSDC_ADDRESS,
  SOURCIFY_MATCH_ID,
  SOURCIFY_URL,
  VEILBOOKS_ADDRESS,
} from "../config/contracts";
import { shortAddress } from "../lib/format";
import { describeError } from "../lib/errors";
import { Badge, Btn } from "./ui";
import { useApp } from "../state/app";

function ContractLink({ label, address }: { label: string; address: string }) {
  return (
    <a
      href={bscscanAddress(address)}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 rounded border border-ink-600/70 px-1.5 py-0.5 font-ledger text-[10px] text-slate-veil transition-colors hover:border-gold-400/40 hover:text-gold-400"
      title={address}
    >
      {label}
      <span className="text-slate-veil/70">{shortAddress(address, 3)}</span>
      <ExternalLink size={9} />
    </a>
  );
}

export function Header() {
  const { mode, setMode, notify } = useApp();
  const { address, isConnected, chainId } = useAccount();
  const { connect, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();
  const injectedConnector = connectors[0];
  const wrongChain = isConnected && chainId !== bscTestnet.id;

  const handleConnect = () => {
    if (!injectedConnector) {
      notify("No injected wallet detected. Install a browser wallet such as MetaMask to connect.", "error");
      return;
    }
    connect(
      { connector: injectedConnector },
      { onError: (error) => notify(describeError(error), "error") },
    );
  };

  return (
    <header className="border-b border-ink-700/80 bg-ink-900/70 backdrop-blur">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-3 px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-lg border border-gold-400/40 bg-gold-400/10">
              <span className="font-ledger text-[15px] font-semibold text-gold-400">V</span>
            </div>
            <div>
              <h1 className="text-[15px] font-semibold leading-none tracking-tight text-slate-100">
                VeilBooks
              </h1>
              <p className="mt-1 font-ledger text-[10px] uppercase tracking-[0.18em] text-slate-veil">
                Public Settlement, Private Books
              </p>
            </div>
            <span className="ml-1 hidden items-center gap-1.5 rounded border border-ink-600/70 px-2 py-1 sm:inline-flex">
              <Radio size={10} className="text-teal-400" />
              <span className="font-ledger text-[10px] text-slate-veil">BSC Testnet · 97</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-md border border-ink-600/80 bg-ink-850 p-0.5">
              <button
                type="button"
                onClick={() => setMode("live")}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-[12px] transition-colors ${
                  mode === "live" ? "bg-gold-400 text-ink-950" : "text-slate-veil hover:text-slate-100"
                }`}
              >
                <Radio size={11} /> Live BSC Testnet
              </button>
              <button
                type="button"
                onClick={() => setMode("walkthrough")}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-[12px] transition-colors ${
                  mode === "walkthrough" ? "bg-teal-400 text-ink-950" : "text-slate-veil hover:text-slate-100"
                }`}
              >
                <FlaskConical size={11} /> Interactive FHE Walkthrough
              </button>
            </div>

            {isConnected && address ? (
              <div className="flex items-center gap-1.5">
                <span className="rounded border border-teal-400/40 bg-teal-400/10 px-2 py-1 font-ledger text-[11px] text-teal-400">
                  {shortAddress(address, 4)}
                </span>
                <Btn variant="ghost" onClick={() => disconnect()}>
                  Disconnect
                </Btn>
              </div>
            ) : (
              <Btn
                variant="primary"
                loading={isPending}
                onClick={handleConnect}
                id="wallet-connect"
                title={injectedConnector ? "Connect an injected wallet" : "No injected wallet detected"}
              >
                <Wallet size={12} /> Connect wallet
              </Btn>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ContractLink label="cUSDCMock" address={CUSDC_ADDRESS} />
          <ContractLink label="VeilBooks" address={VEILBOOKS_ADDRESS} />
          <a
            href={SOURCIFY_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded border border-teal-400/40 bg-teal-400/10 px-1.5 py-0.5 font-ledger text-[10px] text-teal-400 transition-colors hover:border-teal-400/70"
            title="Sourcify verified source: creation and runtime bytecode both match"
          >
            Sourcify Full Match #{SOURCIFY_MATCH_ID}
            <ExternalLink size={9} />
          </a>
          {wrongChain ? (
            <button
              type="button"
              onClick={() => switchChain({ chainId: bscTestnet.id })}
              className="inline-flex items-center gap-1 rounded border border-rust-400/50 bg-rust-400/10 px-1.5 py-0.5 font-ledger text-[10px] text-rust-400"
            >
              Wrong network — switch to BSC Testnet 97
            </button>
          ) : null}
          {mode === "walkthrough" ? (
            <Badge tone="teal">Offline preview · no wallet, no chain, nothing broadcast</Badge>
          ) : null}
        </div>
      </div>
    </header>
  );
}
