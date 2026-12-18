import { useReadContracts } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  Blocks,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Fingerprint,
  KeyRound,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type { Hex } from "viem";
import { veilBooksAbi } from "../config/abi";
import {
  BSCSCAN,
  LIVE_PROOF_TXS,
  SOURCIFY_MATCH_ID,
  SOURCIFY_URL,
  VEILBOOKS_ADDRESS,
  bscscanTx,
} from "../config/contracts";
import type { BatchTuple, OrgTuple, RfpTuple } from "../lib/types";
import { Badge, Btn, CopyButton, Note, Panel, SectionHeader, Stat } from "../components/ui";
import { useApp } from "../state/app";

const KMS_SOLVENT_TRUE_TX_HASH = "0x63377162472207deae2d0ba37df4a8d69feea1f21866db5f4ae778569384c4bb";
const KMS_SOLVENT_FALSE_TX_HASH = "0x5edcf88f002ab702f0e2685db5bc8122edd1115110f506d4b904e48291fedf30";
const VENDOR_SETTLEMENT_TX_HASH = "0x33bb9cd2b4209a19845ce92028e3220cb949caccbe9f9bae298f8ea2a7e6795b";

type ReadEntry<T> = { status: "success"; result: T } | { status: "failure"; error: Error };

function successful<T>(entry: ReadEntry<T> | undefined): T | undefined {
  return entry?.status === "success" ? entry.result : undefined;
}

function displayCount(value: bigint | undefined, pending: boolean, failed: boolean): string {
  if (value !== undefined) return value.toString();
  if (pending) return "reading…";
  return failed ? "unavailable" : "—";
}

function ProofHandle({
  name,
  handle,
  access,
  publicMeaning,
}: {
  name: string;
  handle: Hex | undefined;
  access: string;
  publicMeaning: string;
}) {
  return (
    <div className="rounded-lg border border-ink-700 bg-ink-850/80 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <code className="font-ledger text-[11px] text-slate-100">{name}</code>
        <Badge tone="muted">opaque ciphertext</Badge>
      </div>
      <div className="mt-2 flex items-start gap-2">
        <code className="min-w-0 flex-1 break-all font-ledger text-[10px] leading-relaxed text-slate-veil">
          {handle ?? "Current handle unavailable — RPC read has not completed."}
        </code>
        {handle ? <CopyButton value={handle} label={`${name} ciphertext handle`} /> : null}
      </div>
      <div className="mt-2 grid gap-1.5 text-[11px] leading-relaxed sm:grid-cols-2">
        <p className="text-slate-veil">
          <span className="font-ledger uppercase tracking-[0.1em] text-slate-100">Public view · </span>
          {publicMeaning}
        </p>
        <p className="text-slate-veil">
          <span className="font-ledger uppercase tracking-[0.1em] text-teal-400">EIP-712 decrypt · </span>
          {access}
        </p>
      </div>
    </div>
  );
}

function PublicFact({ label, value, verified = false }: { label: string; value: string; verified?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-ink-700 bg-ink-900/60 px-2.5 py-2">
      <code className="font-ledger text-[10.5px] text-slate-veil">{label}</code>
      <span className={`break-all font-ledger text-[11px] ${verified ? "text-teal-400" : "text-slate-100"}`}>{value}</span>
    </div>
  );
}

function SecurityCard({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-ink-700 bg-ink-850/80 p-3">
      <div className="flex items-center gap-2">
        {icon}
        <h4 className="text-[12px] font-semibold text-slate-100">{title}</h4>
      </div>
      <div className="mt-2 text-[11.5px] leading-relaxed text-slate-veil">{children}</div>
    </div>
  );
}

export function LiveProofPanel({ onNavigate }: { onNavigate: (tab: "faucet" | "treasury") => void }) {
  const { setMode } = useApp();
  const reads = useReadContracts({
    contracts: [
      {
        address: VEILBOOKS_ADDRESS,
        abi: veilBooksAbi,
        functionName: "orgCount",
        chainId: bscTestnet.id,
      },
      {
        address: VEILBOOKS_ADDRESS,
        abi: veilBooksAbi,
        functionName: "rfpCount",
        chainId: bscTestnet.id,
      },
      {
        address: VEILBOOKS_ADDRESS,
        abi: veilBooksAbi,
        functionName: "getOrg",
        args: [1n],
        chainId: bscTestnet.id,
      },
      {
        address: VEILBOOKS_ADDRESS,
        abi: veilBooksAbi,
        functionName: "getBatch",
        args: [1n, 0n],
        chainId: bscTestnet.id,
      },
      {
        address: VEILBOOKS_ADDRESS,
        abi: veilBooksAbi,
        functionName: "getBatch",
        args: [1n, 1n],
        chainId: bscTestnet.id,
      },
      {
        address: VEILBOOKS_ADDRESS,
        abi: veilBooksAbi,
        functionName: "getRFP",
        args: [1n],
        chainId: bscTestnet.id,
      },
      {
        address: VEILBOOKS_ADDRESS,
        abi: veilBooksAbi,
        functionName: "getRFP",
        args: [2n],
        chainId: bscTestnet.id,
      },
    ],
    query: { staleTime: 10_000 },
  });

  const orgCount = successful(reads.data?.[0] as ReadEntry<bigint> | undefined);
  const rfpCount = successful(reads.data?.[1] as ReadEntry<bigint> | undefined);
  const org = successful(reads.data?.[2] as ReadEntry<OrgTuple> | undefined);
  const batch0 = successful(reads.data?.[3] as ReadEntry<BatchTuple> | undefined);
  const batch1 = successful(reads.data?.[4] as ReadEntry<BatchTuple> | undefined);
  const rfp1 = successful(reads.data?.[5] as ReadEntry<RfpTuple> | undefined);
  const rfp2 = successful(reads.data?.[6] as ReadEntry<RfpTuple> | undefined);

  const rpcFailed = reads.isError || (reads.data?.some((entry) => entry.status === "failure") ?? false);
  const epoch0SolventVerified = batch0?.[5] === true && batch0[6] === true;
  const epoch1InsolventVerified = batch1?.[5] === true && batch1[6] === false;
  const rfp1Settled = rfp1?.[8] === true && rfp1[9] === true;
  const rfp2Settled = rfp2?.[8] === true && rfp2[9] === true;
  const refreshedAt = reads.dataUpdatedAt > 0 ? new Date(reads.dataUpdatedAt).toISOString().replace("T", " ").slice(0, 19) + " UTC" : null;

  const openWalkthrough = () => {
    setMode("walkthrough");
    onNavigate("treasury");
  };

  const openTransact = () => {
    setMode("live");
    onNavigate("faucet");
    window.requestAnimationFrame(() => document.getElementById("wallet-connect")?.focus());
  };

  return (
    <div className="space-y-4">
      <SectionHeader
        step="tab 1"
        title="Live BSC proof"
        description="A wallet-free audit trail: immutable receipts from the verified run, a current read-only snapshot from chain 97, and a separately labelled local simulation. No amount is inferred from transaction metadata."
        aside={<Badge tone="teal">read-only · no wallet</Badge>}
      />

      <Panel tone="gold" className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Activity size={14} className="text-gold-400" />
              <h3 className="text-[13px] font-semibold text-slate-100">Live chain telemetry</h3>
              <Badge tone={rpcFailed ? "rust" : reads.isFetching ? "gold" : "teal"}>
                {rpcFailed ? "RPC unavailable" : reads.isFetching ? "reading chain 97" : "current RPC snapshot"}
              </Badge>
            </div>
            <p className="mt-1 text-[11.5px] leading-relaxed text-slate-veil">
              Direct <code className="font-ledger">eth_call</code> reads to <code className="font-ledger">{VEILBOOKS_ADDRESS}</code> through the configured public RPC.
              {refreshedAt && !rpcFailed ? ` Last response ${refreshedAt}.` : ""} A failed read stays unavailable; no cached proof value is presented as live.
            </p>
          </div>
          <Btn onClick={() => void reads.refetch()} loading={reads.isFetching} title="Refresh the five read-only contract calls">
            <RefreshCw size={12} /> Refresh RPC
          </Btn>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-5">
          <Stat label="orgCount() / rfpCount()">
            {displayCount(orgCount, reads.isPending, rpcFailed)} / {displayCount(rfpCount, reads.isPending, rpcFailed)}
          </Stat>
          <div className="rounded-lg border border-ink-700 bg-ink-850/80 px-3 py-2">
            <div className="font-ledger text-[10px] uppercase tracking-[0.14em] text-slate-veil">Batch #0 · epoch 0</div>
            <div className="mt-1">
              {epoch0SolventVerified ? (
                <Badge tone="teal">SOLVENT · KMS VERIFIED</Badge>
              ) : (
                <Badge tone={rpcFailed ? "rust" : "muted"}>{rpcFailed ? "RPC unavailable" : "not attested"}</Badge>
              )}
            </div>
            <div className="mt-1 text-[10px] text-slate-veil/80">solvent=true KMS proof</div>
          </div>
          <div className="rounded-lg border border-ink-700 bg-ink-850/80 px-3 py-2">
            <div className="font-ledger text-[10px] uppercase tracking-[0.14em] text-slate-veil">Batch #1 · epoch 1</div>
            <div className="mt-1">
              {epoch1InsolventVerified ? (
                <Badge tone="gold">INSOLVENT NO-OP · KMS</Badge>
              ) : (
                <Badge tone={rpcFailed ? "rust" : "muted"}>{rpcFailed ? "RPC unavailable" : "not attested"}</Badge>
              )}
            </div>
            <div className="mt-1 text-[10px] text-slate-veil/80">branchless zero-revert proof</div>
          </div>
          <div className="rounded-lg border border-ink-700 bg-ink-850/80 px-3 py-2">
            <div className="font-ledger text-[10px] uppercase tracking-[0.14em] text-slate-veil">RFP #1 · in-budget</div>
            <div className="mt-1">
              {rfp1Settled ? (
                <Badge tone="teal">AWARDED &amp; SETTLED</Badge>
              ) : (
                <Badge tone={rpcFailed ? "rust" : "muted"}>{rpcFailed ? "RPC unavailable" : "pending"}</Badge>
              )}
            </div>
            <div className="mt-1 text-[10px] text-slate-veil/80">confidential escrow paid</div>
          </div>
          <div className="rounded-lg border border-ink-700 bg-ink-850/80 px-3 py-2">
            <div className="font-ledger text-[10px] uppercase tracking-[0.14em] text-slate-veil">RFP #2 · over-budget</div>
            <div className="mt-1">
              {rfp2Settled ? (
                <Badge tone="gold">FAIL-CLOSED · 0 ESCROW</Badge>
              ) : (
                <Badge tone={rpcFailed ? "rust" : "muted"}>{rpcFailed ? "RPC unavailable" : "pending"}</Badge>
              )}
            </div>
            <div className="mt-1 text-[10px] text-slate-veil/80">branchless zero settlement</div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <Btn variant="primary" onClick={openWalkthrough}>
            <KeyRound size={12} /> Try Interactive FHE Walkthrough <ArrowRight size={12} />
          </Btn>
          <Btn onClick={openTransact}>
            Connect Wallet &amp; Transact <ArrowRight size={12} />
          </Btn>
          <span className="self-center text-[10.5px] text-slate-veil">The walkthrough is a simulation; the RPC strip above remains a separate live read.</span>
        </div>
      </Panel>

      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <LockKeyhole size={14} className="text-gold-400" />
              <h3 className="text-[13px] font-semibold text-slate-100">Public settlement vs private books</h3>
            </div>
            <p className="mt-1 max-w-3xl text-[11.5px] leading-relaxed text-slate-veil">
              Values below are the actual <code className="font-ledger">bytes32</code> handles returned by <code className="font-ledger">getOrg(1)</code>,
              <code className="font-ledger"> getBatch(1,0)</code>, <code className="font-ledger">getBatch(1,1)</code>, <code className="font-ledger">getRFP(1)</code> and <code className="font-ledger">getRFP(2)</code>.
              Explorers see ciphertext and public metadata; an EIP-712 permit only releases plaintext to an account already in the FHEVM ACL.
            </p>
          </div>
          <Badge tone="gold">Live handles from chain 97</Badge>
        </div>

        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <div className="space-y-2">
            <h4 className="font-ledger text-[10px] uppercase tracking-[0.14em] text-slate-veil">Organisation + payroll ciphertexts</h4>
            <ProofHandle
              name="org.treasury"
              handle={org?.[3]}
              publicMeaning="32-byte ciphertext; no cUSDC amount."
              access="CFO only; batch auditors are never granted treasury."
            />
            <ProofHandle
              name="org.withheldReserve"
              handle={org?.[4]}
              publicMeaning="32-byte ciphertext; reserve movement stays opaque."
              access="CFO only."
            />
            <ProofHandle
              name="batch[0].totalGross (solvent)"
              handle={batch0?.[0]}
              publicMeaning="32-byte aggregate payroll handle for Epoch 0."
              access="CFO + explicitly granted epoch auditor."
            />
            <ProofHandle
              name="batch[0].isSolvent (KMS: true)"
              handle={batch0?.[2]}
              publicMeaning="Encrypted boolean; attested true on chain via Zama KMS."
              access="CFO + granted auditor; publicly attested true."
            />
            <ProofHandle
              name="batch[1].isSolvent (KMS: false)"
              handle={batch1?.[2]}
              publicMeaning="Insolvent over-treasury batch executed branchlessly with zero revert; attested false via Zama KMS."
              access="CFO; publicly attested false (branchless no-op)."
            />
          </div>

          <div className="space-y-2">
            <h4 className="font-ledger text-[10px] uppercase tracking-[0.14em] text-slate-veil">Sealed RFP ciphertexts + dual public attestations</h4>
            <ProofHandle
              name="rfp[1].maxBudget (in-budget)"
              handle={rfp1?.[2]}
              publicMeaning="Encrypted 5,000 cUSDC ceiling; settled confidentially to winner."
              access="CFO only."
            />
            <ProofHandle
              name="rfp[2].escrow (over-budget fail-closed)"
              handle={rfp2?.[5]}
              publicMeaning="Encrypted 0 residual after over-budget bid (2,500 > 1,000) failed closed without reverting."
              access="CFO + winning vendor."
            />
            <div className="space-y-1.5 rounded-lg border border-ink-700 bg-ink-850/80 p-3">
              <h4 className="font-ledger text-[10px] uppercase tracking-[0.14em] text-teal-400">Readable public facts (dual KMS + dual RFP)</h4>
              <PublicFact label="batch[0].solvencyAttested / attestedSolvent" value={batch0 ? `${String(batch0[5])} / ${String(batch0[6])}` : "unavailable"} verified={epoch0SolventVerified} />
              <PublicFact label="batch[1].solvencyAttested / attestedSolvent" value={batch1 ? `${String(batch1[5])} / ${String(batch1[6])}` : "unavailable"} verified={epoch1InsolventVerified} />
              <PublicFact label="rfp[1]" value={rfp1?.[7] ? `${rfp1[1]} · awarded=${String(rfp1[8])} settled=${String(rfp1[9])}` : "unavailable"} verified={rfp1Settled} />
              <PublicFact label="rfp[2]" value={rfp2?.[7] ? `${rfp2[1]} · awarded=${String(rfp2[8])} settled=${String(rfp2[9])}` : "unavailable"} verified={rfp2Settled} />
              <p className="pt-1 text-[10.5px] leading-relaxed text-slate-veil">
                Both solvent (true) and insolvent branchless no-op (false) payroll epochs are verified live by Zama KMS on BSC Testnet without exposing any salary, bonus, treasury or bid amount.
              </p>
            </div>
          </div>
        </div>
      </Panel>

      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Blocks size={14} className="text-gold-400" />
              <h3 className="text-[13px] font-semibold text-slate-100">Verified BSC Testnet execution ledger</h3>
            </div>
            <p className="mt-1 max-w-3xl text-[11.5px] leading-relaxed text-slate-veil">
              Eighteen verified receipts across two live BSC Testnet runs covering solvent &amp; insolvent branchless payroll with dual Zama KMS proofs, real ERC-7984 salary/tax transfers, auditor ACL grant/revocation, and in-budget vs over-budget fail-closed RFPs.
            </p>
          </div>
          <Badge tone="gold">18 live transactions</Badge>
        </div>

        <div className="mt-3 overflow-x-auto rounded-lg border border-ink-700" tabIndex={0} role="region" aria-label="Verified BSC Testnet transaction ledger">
          <table className="w-full min-w-[840px] border-collapse text-left">
            <caption className="sr-only">Eighteen verified VeilBooks transactions on BSC Testnet chain 97</caption>
            <thead>
              <tr className="border-b border-ink-700 bg-ink-900/80 font-ledger text-[9.5px] uppercase tracking-[0.12em] text-slate-veil">
                <th scope="col" className="px-3 py-2 font-medium">Stage</th>
                <th scope="col" className="px-3 py-2 font-medium">Function</th>
                <th scope="col" className="px-3 py-2 font-medium">Block</th>
                <th scope="col" className="px-3 py-2 font-medium">Gas</th>
                <th scope="col" className="px-3 py-2 font-medium">Receipt</th>
                <th scope="col" className="px-3 py-2 font-medium">Privacy significance</th>
              </tr>
            </thead>
            <tbody>
              {LIVE_PROOF_TXS.map((tx) => (
                <tr key={tx.hash} className="border-b border-ink-800 align-top last:border-b-0">
                  <td className="px-3 py-2.5">
                    <Badge tone={tx.category === "solvency" ? "teal" : tx.category === "deploy" ? "gold" : "muted"}>{tx.category}</Badge>
                  </td>
                  <td className="px-3 py-2.5 font-ledger text-[10.5px] text-slate-100">{tx.label}</td>
                  <td className="px-3 py-2.5 font-ledger text-[10.5px] text-slate-veil">{tx.block.toLocaleString("en-US")}</td>
                  <td className="px-3 py-2.5 font-ledger text-[10.5px] text-slate-veil">{tx.gasUsed.toLocaleString("en-US")}</td>
                  <td className="px-3 py-2.5">
                    <a
                      href={bscscanTx(tx.hash)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-ledger text-[10.5px] text-gold-400 underline decoration-gold-400/30 underline-offset-2 hover:decoration-gold-400"
                      title={tx.hash}
                    >
                      {tx.hash.slice(0, 10)}…{tx.hash.slice(-6)} <ExternalLink size={9} />
                    </a>
                  </td>
                  <td className="max-w-[280px] px-3 py-2.5 text-[10.5px] leading-relaxed text-slate-veil">{tx.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-ledger text-[10px]">
          <a href={bscscanTx(KMS_SOLVENT_TRUE_TX_HASH)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-teal-400 hover:underline">
            KMS solvent=true receipt (Epoch 0) <ExternalLink size={9} />
          </a>
          <a href={bscscanTx(KMS_SOLVENT_FALSE_TX_HASH)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-gold-400 hover:underline">
            KMS solvent=false receipt (Epoch 1) <ExternalLink size={9} />
          </a>
          <a href={bscscanTx(VENDOR_SETTLEMENT_TX_HASH)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-teal-400 hover:underline">
            Vendor settlement receipt (RFP #1) <ExternalLink size={9} />
          </a>
        </div>
      </Panel>

      <Panel>
        <div className="flex items-center gap-2">
          <ShieldCheck size={14} className="text-teal-400" />
          <h3 className="text-[13px] font-semibold text-slate-100">Protocol security &amp; HCU verification</h3>
        </div>
        <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-4">
          <SecurityCard icon={<BadgeCheck size={14} className="text-teal-400" />} title="ERC-7984 real custody">
            <code className="font-ledger text-slate-100">fundTreasury</code> credits only the actualTransferred handle returned by
            <code className="font-ledger text-slate-100"> confidentialTransferFrom</code>. Requested amounts and failed transfers cannot mint book credit.
          </SecurityCard>
          <SecurityCard icon={<LockKeyhole size={14} className="text-gold-400" />} title="Branchless FHE.select">
            Insufficient treasury selects encrypted zero for the epoch instead of reverting. Solvency cannot be probed through a revert side-channel.
          </SecurityCard>
          <SecurityCard icon={<Activity size={14} className="text-gold-400" />} title="15.8M / 20M HCU ceiling">
            MAX_BATCH_SIZE=5 measured <span className="font-ledger text-slate-100">15,798,640</span> transaction HCU and
            <span className="font-ledger text-slate-100"> 2,864,000</span> handle depth, below 20,000,000 and 5,000,000 caps.
          </SecurityCard>
          <SecurityCard icon={<FileCheck2 size={14} className="text-teal-400" />} title="20/20 + Sourcify">
            All 20 Foundry FHEVM tests pass (including multi-org custody conservation fuzzing and 1–5 employee HCU matrix). Bytecode has Sourcify verified match
            <a href={SOURCIFY_URL} target="_blank" rel="noreferrer" className="ml-1 text-teal-400 underline underline-offset-2">
              #{SOURCIFY_MATCH_ID}
            </a>.
          </SecurityCard>
        </div>
      </Panel>

      <Panel tone="muted">
        <div className="flex items-center gap-2">
          <Fingerprint size={14} className="text-gold-400" />
          <h3 className="text-[13px] font-semibold text-slate-100">Verifier trust boundaries &amp; mainnet readiness</h3>
        </div>
        <div className="mt-2 grid gap-3 text-[11.5px] leading-relaxed text-slate-veil md:grid-cols-3">
          <div>
            <h4 className="font-ledger text-[10px] uppercase tracking-[0.12em] text-slate-100">Cryptographic trust</h4>
            <p className="mt-1">
              The Zama KMS, coprocessor and input verifier are trusted for ciphertext integrity and decryption proofs. The contract verifies the KMS
              signature with FHE.checkSignatures; this UI does not independently verify that signature in your browser.
            </p>
          </div>
          <div>
            <h4 className="font-ledger text-[10px] uppercase tracking-[0.12em] text-slate-100">Read + receipt trust</h4>
            <p className="mt-1">
              Current values trust the configured public RPC until cross-checked against your own node or another provider. BscScan receipts show historical
              inclusion, not current balances. Sourcify binds the source to deployed bytecode, not to economic solvency.
            </p>
          </div>
          <div>
            <h4 className="font-ledger text-[10px] uppercase tracking-[0.12em] text-slate-100">Testnet, not mainnet</h4>
            <p className="mt-1">
              This is a live BSC Testnet proof. Mainnet deployment, production custody, monitoring and incident response are not claimed. KMS rotation,
              RPC redundancy, independent audits and operational key management remain launch requirements.
            </p>
          </div>
        </div>
        <Note tone="muted">
          Public solvency is deliberately narrow: verified booleans per payroll epoch (Epoch 0 attested true, Epoch 1 branchless no-op attested false). They reveal no salary, treasury, budget or bid amount and are not a proof of reserves beyond the contract&apos;s encrypted accounting rules.
        </Note>
      </Panel>

      <div className="flex flex-wrap items-center gap-3 font-ledger text-[10px] text-slate-veil/80">
        <span className="inline-flex items-center gap-1"><CheckCircle2 size={11} className="text-teal-400" /> Read-only calls only</span>
        <span>No wallet connection, signature, transaction or relayer call is used by this panel.</span>
        <a href={`${BSCSCAN}/address/${VEILBOOKS_ADDRESS}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-gold-400 hover:underline">
          Contract on BscScan <ExternalLink size={9} />
        </a>
      </div>
    </div>
  );
}