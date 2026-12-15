import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, usePublicClient } from "wagmi";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { Gavel, Hammer, Lock, Plus } from "lucide-react";
import type { Address, Hex } from "viem";
import { veilBooksAbi } from "../config/abi";
import { VEILBOOKS_ADDRESS } from "../config/contracts";
import { formatUnits6, parseUnits6, shortAddress } from "../lib/format";
import type { BidTuple, RfpTuple } from "../lib/types";
import { describeError } from "../lib/errors";
import { formatAmount6, useReveal } from "../hooks/useReveal";
import { useChainAction } from "../hooks/useChainAction";
import { useApp } from "../state/app";
import { DEMO } from "../state/walkthrough";
import { Badge, Btn, EmptyRow, Field, Note, Panel, SectionHeader, Sealed, Stat, TextInput } from "../components/ui";

export function RfpPanel() {
  const { mode } = useApp();
  return mode === "walkthrough" ? <WalkthroughRfp /> : <LiveRfp />;
}

const isAddressLike = (value: string): value is Address => /^0x[0-9a-fA-F]{40}$/.test(value);

function LiveRfp() {
  const { orgId, notify } = useApp();
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const sdk = useZamaSDK();
  const queryClient = useQueryClient();
  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries();
  }, [queryClient]);
  const { send, pending, error } = useChainAction(refresh);
  const reveal = useReveal(VEILBOOKS_ADDRESS);

  const [title, setTitle] = useState("Security audit · Q1");
  const [maxBudget, setMaxBudget] = useState("3500");
  const [bidRfp, setBidRfp] = useState("1");
  const [bidAmount, setBidAmount] = useState("2500");
  const [awardRfp, setAwardRfp] = useState("1");
  const [winner, setWinner] = useState("");

  const rfps = useQuery<{ id: number; row: RfpTuple }[]>({
    queryKey: ["veilbooks", "rfps", orgId],
    enabled: Boolean(publicClient && VEILBOOKS_ADDRESS),
    queryFn: async () => {
      if (!publicClient || !VEILBOOKS_ADDRESS) return [];
      const count = (await publicClient.readContract({
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "rfpCount",
      })) as bigint;
      const rows = await Promise.all(
        Array.from({ length: Number(count) }, (_, index) => index + 1).map(async (id) => {
          return (await publicClient.readContract({
            address: VEILBOOKS_ADDRESS as Address,
            abi: veilBooksAbi,
            functionName: "getRFP",
            args: [BigInt(id)],
          })) as RfpTuple;
        }),
      );
      return rows
        .map((row, index) => ({ id: index + 1, row }))
        .filter((entry) => Number(entry.row[0]) === orgId);
    },
  });

  const myBid = useQuery<BidTuple | null>({
    queryKey: ["veilbooks", "mybid", bidRfp, address],
    enabled: Boolean(publicClient && VEILBOOKS_ADDRESS && address),
    queryFn: async () => {
      if (!publicClient || !VEILBOOKS_ADDRESS || !address) return null;
      return (await publicClient.readContract({
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "getBid",
        args: [BigInt(Number(bidRfp) || 1), address],
      })) as BidTuple;
    },
  });

  const encryptAmount = async (value: bigint) => {
    if (!address || !VEILBOOKS_ADDRESS) throw new Error("Connect a wallet first.");
    const { encryptedValues, inputProof } = await sdk.encrypt({
      values: [{ value, type: "euint64" as const }],
      contractAddress: VEILBOOKS_ADDRESS,
      userAddress: address,
    });
    return { handle: encryptedValues[0] as Hex, proof: inputProof };
  };

  const createRfp = async () => {
    const budget = parseUnits6(maxBudget);
    if (budget === null || budget <= 0n) return;
    try {
      const enc = await encryptAmount(budget);
      const outcome = await send("Create sealed RFP", {
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "createSealedRFP",
        args: [BigInt(orgId), title.trim() || "Sealed RFP", enc.handle, enc.proof],
      });
      if (outcome) notify("RFP opened with an encrypted ceiling. Bids stay sealed to everyone but their author.", "success");
    } catch (caught) {
      notify(describeError(caught), "error");
    }
  };

  const submitBid = async () => {
    const amount = parseUnits6(bidAmount);
    if (amount === null || amount <= 0n) return;
    try {
      const enc = await encryptAmount(amount);
      const outcome = await send("Submit sealed bid", {
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "submitSealedBid",
        args: [BigInt(Number(bidRfp) || 1), enc.handle, enc.proof],
      });
      if (outcome) notify("Bid submitted. The CFO cannot read it before the award.", "success");
    } catch (caught) {
      notify(describeError(caught), "error");
    }
  };

  const award = async () => {
    if (!isAddressLike(winner)) {
      notify("Enter the winning vendor address.", "error");
      return;
    }
    const outcome = await send("Award sealed RFP", {
      address: VEILBOOKS_ADDRESS as Address,
      abi: veilBooksAbi,
      functionName: "awardSealedRFP",
      args: [BigInt(Number(awardRfp) || 1), winner],
    });
    if (outcome) notify("Award evaluated on ciphertext: within budget AND treasury, or escrow 0.", "success");
  };

  const settle = async (rfpId: number) => {
    const outcome = await send("Settle vendor escrow", {
      address: VEILBOOKS_ADDRESS as Address,
      abi: veilBooksAbi,
      functionName: "settleVendorEscrow",
      args: [BigInt(rfpId)],
    });
    if (outcome) notify("Escrow settled to the winning vendor.", "success");
  };

  if (!VEILBOOKS_ADDRESS) {
    return (
      <div className="space-y-4">
        <SectionHeader step="tab 4" title="Sealed-bid vendor RFPs" />
        <Note tone="gold">Configure VITE_VEILBOOKS_ADDRESS, or switch to the walkthrough.</Note>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SectionHeader
        step="tab 4"
        title="Sealed-bid vendor RFPs"
        description="Procurement without a leaked price list: bids are encrypted at submission, compared to the ceiling and the treasury homomorphically, and only the awarded amount is ever reserved."
        aside={<Badge tone="gold">escrow in cUSDCMock</Badge>}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel>
          <div className="mb-2 flex items-center gap-2">
            <Plus size={14} className="text-gold-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">Open an RFP</h3>
          </div>
          <Field label="Title">
            <TextInput value={title} onChange={setTitle} />
          </Field>
          <Field label="Encrypted ceiling" hint="Only the CFO can decrypt this handle." className="mt-2">
            <TextInput value={maxBudget} onChange={setMaxBudget} mono inputMode="decimal" />
          </Field>
          <Btn variant="primary" className="mt-2 w-full" onClick={createRfp} loading={pending === "Create sealed RFP"} disabled={!address}>
            createSealedRFP
          </Btn>
        </Panel>

        <Panel>
          <div className="mb-2 flex items-center gap-2">
            <Lock size={14} className="text-gold-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">Submit a sealed bid</h3>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="RFP id">
              <TextInput value={bidRfp} onChange={setBidRfp} mono inputMode="numeric" />
            </Field>
            <Field label="Bid">
              <TextInput value={bidAmount} onChange={setBidAmount} mono inputMode="decimal" />
            </Field>
          </div>
          <Btn className="mt-2 w-full" onClick={submitBid} loading={pending === "Submit sealed bid"} disabled={!address}>
            submitSealedBid
          </Btn>
          <div className="mt-2 rounded-md border border-ink-700 bg-ink-850 px-2.5 py-2">
            <div className="flex items-center justify-between">
              <span className="font-ledger text-[10px] uppercase tracking-[0.12em] text-slate-veil">my bid</span>
              <Sealed
                handle={myBid.data?.[0]}
                state={reveal.stateFor(myBid.data?.[0])}
                onReveal={() => void reveal.reveal(myBid.data?.[0], formatAmount6)}
                unit="cUSDC"
              />
            </div>
            <Badge tone={myBid.data?.[1] ? "teal" : "muted"}>{myBid.data?.[1] ? "submitted" : "no bid"}</Badge>
          </div>
        </Panel>

        <Panel>
          <div className="mb-2 flex items-center gap-2">
            <Gavel size={14} className="text-gold-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">Award</h3>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="RFP id">
              <TextInput value={awardRfp} onChange={setAwardRfp} mono inputMode="numeric" />
            </Field>
            <Field label="Winner">
              <TextInput value={winner} onChange={setWinner} placeholder="0x…" mono />
            </Field>
          </div>
          <Btn variant="primary" className="mt-2 w-full" onClick={award} loading={pending === "Award sealed RFP"} disabled={!address}>
            awardSealedRFP
          </Btn>
          <Note tone="muted">An over-budget or under-funded award reserves 0 and does not revert.</Note>
        </Panel>
      </div>

      <Panel>
        <div className="mb-3 flex items-center gap-2">
          <Hammer size={14} className="text-gold-400" />
          <h3 className="text-[13px] font-semibold text-slate-100">Your RFPs</h3>
          <Badge tone="muted">{rfps.data?.length ?? 0}</Badge>
        </div>
        {(rfps.data ?? []).length === 0 ? (
          <EmptyRow>No RFP for this organisation yet.</EmptyRow>
        ) : (
          <div className="space-y-1.5">
            {(rfps.data ?? []).map(({ id, row: rfp }) => {
              return (
                <div key={id} className="rounded-lg border border-ink-700 bg-ink-850 px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-ledger text-[11px] text-slate-veil">#{id}</span>
                      <span className="text-[12.5px] text-slate-100">{rfp[1]}</span>
                      <Badge tone={rfp[9] ? "teal" : rfp[8] ? "gold" : "muted"}>
                        {rfp[9] ? "settled" : rfp[8] ? "awarded" : "open"}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-ledger text-[10px] uppercase tracking-[0.12em] text-slate-veil">ceiling</span>
                      <Sealed handle={rfp[2]} state={reveal.stateFor(rfp[2])} onReveal={() => void reveal.reveal(rfp[2], formatAmount6)} unit="cUSDC" />
                    </div>
                  </div>
                  {rfp[8] ? (
                    <div className="mt-2 grid gap-2 md:grid-cols-4">
                      <Stat label="Winner">{rfp[3] === "0x0000000000000000000000000000000000000000" ? "—" : shortAddress(rfp[3])}</Stat>
                      <div className="flex items-center gap-1.5">
                        <span className="font-ledger text-[10px] uppercase text-slate-veil">escrow</span>
                        <Sealed handle={rfp[5]} state={reveal.stateFor(rfp[5])} onReveal={() => void reveal.reveal(rfp[5], formatAmount6)} unit="cUSDC" />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-ledger text-[10px] uppercase text-slate-veil">within</span>
                        <Sealed
                          handle={rfp[6]}
                          state={reveal.stateFor(rfp[6])}
                          onReveal={() => void reveal.reveal(rfp[6], (value) => (value ? "ok" : "failed"), { zeroLabel: "uninitialized" })}
                        />
                      </div>
                      <Btn variant="ghost" onClick={() => settle(id)} loading={pending === "Settle vendor escrow"} disabled={rfp[9]}>
                        settle
                      </Btn>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      {error ? <Note tone="rust">{error}</Note> : null}
    </div>
  );
}

function WalkthroughRfp() {
  const { walk, dispatch } = useApp();
  const [title, setTitle] = useState("Security audit · Q1");
  const [ceiling, setCeiling] = useState("3500");
  const [bidAmount, setBidAmount] = useState("2500");
  const [rfpId, setRfpId] = useState("1");
  const ceilingValue = parseUnits6(ceiling);
  const bidValue = parseUnits6(bidAmount);
  const target = Number(rfpId) || 1;
  const latest = walk.rfps.find((rfp) => rfp.id === target) ?? walk.rfps[walk.rfps.length - 1] ?? null;

  return (
    <div className="space-y-4">
      <SectionHeader
        step="tab 4"
        title="Sealed-bid vendor RFPs (walkthrough)"
        description="Two vendors bid against an encrypted ceiling. Until the award, nobody learns the numbers — including the CFO who owns the RFP."
        aside={<Badge tone="teal">offline</Badge>}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel>
          <h3 className="mb-2 text-[13px] font-semibold text-slate-100">Open an RFP</h3>
          <Field label="Title">
            <TextInput value={title} onChange={setTitle} />
          </Field>
          <Field label="Encrypted ceiling" className="mt-2">
            <TextInput value={ceiling} onChange={setCeiling} mono inputMode="decimal" />
          </Field>
          <Btn
            variant="primary"
            className="mt-2 w-full"
            disabled={!ceilingValue}
            onClick={() => ceilingValue && dispatch({ type: "createRfp", title, maxBudget: ceilingValue })}
          >
            createSealedRFP
          </Btn>
        </Panel>

        <Panel>
          <h3 className="mb-2 text-[13px] font-semibold text-slate-100">Sealed bids</h3>
          <div className="grid grid-cols-2 gap-2">
            <Field label="RFP id">
              <TextInput value={rfpId} onChange={setRfpId} mono inputMode="numeric" />
            </Field>
            <Field label="Bid">
              <TextInput value={bidAmount} onChange={setBidAmount} mono inputMode="decimal" />
            </Field>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <Btn
              disabled={!bidValue}
              onClick={() => bidValue && dispatch({ type: "bid", rfpId: target, vendor: DEMO.orbit, amount: bidValue })}
            >
              bid as Orbit
            </Btn>
            <Btn
              disabled={!bidValue}
              onClick={() => bidValue && dispatch({ type: "bid", rfpId: target, vendor: DEMO.northwind, amount: bidValue })}
            >
              bid as Northwind
            </Btn>
          </div>
          <Note tone="muted">Bid 5,000 against a 3,500 ceiling to watch the award fail closed with escrow 0.</Note>
        </Panel>

        <Panel>
          <h3 className="mb-2 text-[13px] font-semibold text-slate-100">Award & settle</h3>
          <div className="grid grid-cols-2 gap-1.5">
            <Btn
              variant="primary"
              disabled={!latest}
              onClick={() => latest && dispatch({ type: "award", rfpId: latest.id, winner: DEMO.orbit })}
            >
              award Orbit
            </Btn>
            <Btn disabled={!latest} onClick={() => latest && dispatch({ type: "award", rfpId: latest.id, winner: DEMO.northwind })}>
              award Northwind
            </Btn>
          </div>
          <Btn className="mt-1.5 w-full" disabled={!latest} onClick={() => latest && dispatch({ type: "settle", rfpId: latest.id })}>
            settleVendorEscrow
          </Btn>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Stat label="Treasury">{formatUnits6(walk.treasury)}</Stat>
            <Stat label="Escrow">{latest ? formatUnits6(latest.escrow) : "—"}</Stat>
          </div>
        </Panel>
      </div>

      <Panel>
        <h3 className="mb-2 text-[13px] font-semibold text-slate-100">RFPs</h3>
        {walk.rfps.length === 0 ? (
          <EmptyRow>No RFP opened yet.</EmptyRow>
        ) : (
          <div className="space-y-1.5">
            {walk.rfps.map((rfp) => (
              <div key={rfp.id} className="rounded-lg border border-ink-700 bg-ink-850 px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-ledger text-[11px] text-slate-veil">#{rfp.id}</span>
                    <span className="text-[12.5px] text-slate-100">{rfp.title}</span>
                    <Badge tone={rfp.settled ? "teal" : rfp.awarded ? "gold" : "muted"}>
                      {rfp.settled ? "settled" : rfp.awarded ? "awarded" : "open"}
                    </Badge>
                  </div>
                  <Stat label="Ceiling">{formatUnits6(rfp.maxBudget)}</Stat>
                </div>
                <div className="mt-2 grid gap-1.5 md:grid-cols-3">
                  <Stat label="Orbit bid">{formatUnits6(rfp.bids.find((bid) => bid.vendor === DEMO.orbit)?.amount ?? 0n)}</Stat>
                  <Stat label="Northwind bid">{formatUnits6(rfp.bids.find((bid) => bid.vendor === DEMO.northwind)?.amount ?? 0n)}</Stat>
                  <Stat label="Winner">{rfp.winner ? `${shortAddress(rfp.winner)} · ${rfp.awardOk ? "ok" : "failed"}` : "—"}</Stat>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
