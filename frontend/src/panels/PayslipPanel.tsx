import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, usePublicClient } from "wagmi";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { parseEventLogs, type Address, type Hex } from "viem";
import { BadgeDollarSign, HandCoins, ReceiptText, Unlock } from "lucide-react";
import { confidentialTokenAbi, veilBooksAbi } from "../config/abi";
import { CUSDC_ADDRESS, VEILBOOKS_ADDRESS } from "../config/contracts";
import { bpsToPercent, formatUnits6, parseUnits6, shortAddress } from "../lib/format";
import type { EmployeeTuple, OrgTuple, PayslipTuple } from "../lib/types";
import { describeError } from "../lib/errors";
import { formatAmount6, useReveal } from "../hooks/useReveal";
import { useChainAction } from "../hooks/useChainAction";
import { useApp } from "../state/app";
import { DEMO, payslipOf } from "../state/walkthrough";
import { Badge, Btn, EmptyRow, Field, HandleLine, Note, Panel, SectionHeader, Sealed, Stat, TextInput } from "../components/ui";

export function PayslipPanel() {
  const { mode } = useApp();
  return mode === "walkthrough" ? <WalkthroughPayslips /> : <LivePayslips />;
}

interface PayslipRow {
  epoch: number;
  values: PayslipTuple;
}

function LivePayslips() {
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
  const tokenReveal = useReveal(CUSDC_ADDRESS);

  const [claimAmount, setClaimAmount] = useState("500");
  const [unwrapAmount, setUnwrapAmount] = useState("250");
  const [auditor, setAuditor] = useState("");
  const [auditEpoch, setAuditEpoch] = useState("0");
  const [unwrapRequestId, setUnwrapRequestId] = useState<Hex | null>(null);

  const data = useQuery<{ org: OrgTuple; employee: EmployeeTuple; payslips: PayslipRow[] } | null>({
    queryKey: ["veilbooks", "me", orgId, address],
    enabled: Boolean(publicClient && VEILBOOKS_ADDRESS && address),
    queryFn: async () => {
      if (!publicClient || !VEILBOOKS_ADDRESS || !address) return null;
      const contract = VEILBOOKS_ADDRESS;
      const org = (await publicClient.readContract({
        address: contract,
        abi: veilBooksAbi,
        functionName: "getOrg",
        args: [BigInt(orgId)],
      })) as OrgTuple;
      if (!org[6]) return null;
      const employee = (await publicClient.readContract({
        address: contract,
        abi: veilBooksAbi,
        functionName: "getEmployee",
        args: [BigInt(orgId), address],
      })) as EmployeeTuple;
      const epochs = Number(org[5]);
      const payslips = await Promise.all(
        Array.from({ length: epochs }, (_, epoch) => epoch).map(async (epoch) => ({
          epoch,
          values: (await publicClient.readContract({
            address: contract,
            abi: veilBooksAbi,
            functionName: "getPayslip",
            args: [BigInt(orgId), BigInt(epoch), address],
          })) as PayslipTuple,
        })),
      );
      return { org, employee, payslips };
    },
  });

  const confidentialBalance = useQuery<Hex | undefined>({
    queryKey: ["veilbooks", "cbalance", address],
    enabled: Boolean(publicClient && address),
    queryFn: async () => {
      if (!publicClient || !address) return undefined;
      return (await publicClient.readContract({
        address: CUSDC_ADDRESS,
        abi: confidentialTokenAbi,
        functionName: "confidentialBalanceOf",
        args: [address],
      })) as Hex;
    },
  });

  const employee = data.data?.employee ?? null;
  const baseHandle = employee?.[0];
  const bpsHandle = employee?.[1];
  const claimableHandle = employee?.[2];
  const tokenHandle = confidentialBalance.data;
  const epochs = useMemo(() => data.data?.payslips ?? [], [data.data]);

  const encryptAmount = async (value: bigint, contractAddress: Address) => {
    if (!address) throw new Error("Connect a wallet first.");
    const { encryptedValues, inputProof } = await sdk.encrypt({
      values: [{ value, type: "euint64" as const }],
      contractAddress,
      userAddress: address,
    });
    return { handle: encryptedValues[0] as Hex, proof: inputProof };
  };

  const claim = async () => {
    const amount = parseUnits6(claimAmount);
    if (amount === null || amount <= 0n || !VEILBOOKS_ADDRESS) return;
    try {
      const enc = await encryptAmount(amount, VEILBOOKS_ADDRESS);
      const outcome = await send("Claim salary", {
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "claimSalary",
        args: [BigInt(orgId), enc.handle, enc.proof],
      });
      if (outcome) notify("Claim settled. Over-requests move zero and never revert.", "success");
    } catch (caught) {
      notify(describeError(caught), "error");
    }
  };

  const claimAll = async () => {
    if (!VEILBOOKS_ADDRESS) return;
    const outcome = await send("Claim all salary", {
      address: VEILBOOKS_ADDRESS as Address,
      abi: veilBooksAbi,
      functionName: "claimAllSalary",
      args: [BigInt(orgId)],
    });
    if (outcome) notify("Entire claimable balance transferred.", "success");
  };

  const unwrap = async () => {
    const amount = parseUnits6(unwrapAmount);
    if (amount === null || amount <= 0n || !address || !publicClient) return;
    try {
      const enc = await encryptAmount(amount, CUSDC_ADDRESS);
      const outcome = await send("Unwrap cUSDCMock", {
        address: CUSDC_ADDRESS,
        abi: confidentialTokenAbi,
        functionName: "unwrap",
        args: [address, address, enc.handle, enc.proof],
      });
      if (!outcome) return;
      const receipt = await publicClient.getTransactionReceipt({ hash: outcome.hash });
      const [event] = parseEventLogs({ abi: confidentialTokenAbi, eventName: "UnwrapRequested", logs: receipt.logs });
      if (event) {
        setUnwrapRequestId(event.args.unwrapRequestId);
        notify("Unwrap requested. Finalise it with the public decryption proof.", "info");
      }
    } catch (caught) {
      notify(describeError(caught), "error");
    }
  };

  const finalizeUnwrap = async () => {
    if (!unwrapRequestId || !publicClient) return;
    try {
      const handle = (await publicClient.readContract({
        address: CUSDC_ADDRESS,
        abi: confidentialTokenAbi,
        functionName: "unwrapAmount",
        args: [unwrapRequestId],
      })) as Hex;
      const { clearValues, decryptionProof } = await sdk.decryption.decryptPublicValues([handle]);
      const clear = clearValues[handle] ?? clearValues[handle.toLowerCase() as Hex];
      const amount = typeof clear === "boolean" ? 0n : BigInt(String(clear));
      const outcome = await send("Finalise unwrap", {
        address: CUSDC_ADDRESS,
        abi: confidentialTokenAbi,
        functionName: "finalizeUnwrap",
        args: [unwrapRequestId, amount, decryptionProof],
      });
      if (outcome) {
        setUnwrapRequestId(null);
        notify(`Unwrapped ${formatUnits6(amount)} USDCMock back to the public balance.`, "success");
      }
    } catch (caught) {
      notify(describeError(caught), "error");
    }
  };

  const grantPayslipAuditor = async () => {
    if (!VEILBOOKS_ADDRESS || !/^0x[0-9a-fA-F]{40}$/.test(auditor)) {
      notify("Enter a valid auditor address.", "error");
      return;
    }
    const outcome = await send("Grant payslip auditor access", {
      address: VEILBOOKS_ADDRESS as Address,
      abi: veilBooksAbi,
      functionName: "grantPayslipAuditorAccess",
      args: [BigInt(orgId), BigInt(Number(auditEpoch) || 0), auditor],
    });
    if (outcome) notify("Your payslip for that epoch is now readable by the auditor — and only that epoch.", "success");
  };

  if (!VEILBOOKS_ADDRESS) {
    return (
      <div className="space-y-4">
        <SectionHeader step="tab 3" title="Employee payslips & claim" />
        <Note tone="gold">Configure VITE_VEILBOOKS_ADDRESS, or switch to the walkthrough.</Note>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SectionHeader
        step="tab 3"
        title="Employee payslips & claim"
        description="Decrypt your own salary, withholding and per-epoch payslips, claim into the confidential token, and unwrap back to the public stablecoin."
        aside={address ? <Badge tone="muted">{shortAddress(address)}</Badge> : <Badge tone="rust">wallet not connected</Badge>}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel>
          <div className="mb-2 flex items-center gap-2">
            <BadgeDollarSign size={14} className="text-gold-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">My terms</h3>
          </div>
          <div className="space-y-2">
            <Row label="Base salary">
              <Sealed handle={baseHandle} state={reveal.stateFor(baseHandle)} onReveal={() => void reveal.reveal(baseHandle, formatAmount6)} unit="cUSDC" />
            </Row>
            <Row label="Withholding">
              <Sealed
                handle={bpsHandle}
                state={reveal.stateFor(bpsHandle)}
                onReveal={() => void reveal.reveal(bpsHandle, (value) => bpsToPercent(value as bigint))}
              />
            </Row>
            <Row label="Claimable">
              <Sealed handle={claimableHandle} state={reveal.stateFor(claimableHandle)} onReveal={() => void reveal.reveal(claimableHandle, formatAmount6)} unit="cUSDC" />
            </Row>
          </div>
          <div className="mt-2">
            <HandleLine handle={claimableHandle} />
          </div>
          <Note tone="muted">Only this wallet and the CFO hold ACL access to these handles.</Note>
        </Panel>

        <Panel>
          <div className="mb-2 flex items-center gap-2">
            <HandCoins size={14} className="text-gold-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">Claim</h3>
          </div>
          <div className="grid grid-cols-[1fr_auto] items-end gap-2">
            <Field label="Partial amount">
              <TextInput value={claimAmount} onChange={setClaimAmount} mono inputMode="decimal" />
            </Field>
            <Btn variant="primary" onClick={claim} loading={pending === "Claim salary"} disabled={!address}>
              Claim
            </Btn>
          </div>
          <Btn className="mt-2 w-full" onClick={claimAll} loading={pending === "Claim all salary"} disabled={!address}>
            Claim all
          </Btn>
          <div className="mt-3 rounded-md border border-ink-700 bg-ink-850 px-2.5 py-2">
            <div className="flex items-center justify-between">
              <span className="font-ledger text-[10px] uppercase tracking-[0.12em] text-slate-veil">cUSDC balance</span>
              <Sealed handle={tokenHandle} state={tokenReveal.stateFor(tokenHandle)} onReveal={() => void tokenReveal.reveal(tokenHandle, formatAmount6)} unit="cUSDC" />
            </div>
          </div>
        </Panel>

        <Panel>
          <div className="mb-2 flex items-center gap-2">
            <Unlock size={14} className="text-teal-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">Unshield</h3>
          </div>
          <Field label="Unwrap amount" hint="Two steps: request, then finalise with the public KMS proof.">
            <TextInput value={unwrapAmount} onChange={setUnwrapAmount} mono inputMode="decimal" />
          </Field>
          <Btn className="mt-2 w-full" onClick={unwrap} loading={pending === "Unwrap cUSDCMock"} disabled={!address}>
            unwrap
          </Btn>
          {unwrapRequestId ? (
            <div className="mt-2 space-y-1">
              <div className="font-ledger text-[10px] text-slate-veil">request {`${unwrapRequestId.slice(0, 12)}…`}</div>
              <Btn variant="primary" className="w-full" onClick={finalizeUnwrap} loading={pending === "Finalise unwrap"}>
                finalizeUnwrap
              </Btn>
            </div>
          ) : null}
        </Panel>
      </div>

      <Panel>
        <div className="mb-3 flex items-center gap-2">
          <ReceiptText size={14} className="text-gold-400" />
          <h3 className="text-[13px] font-semibold text-slate-100">Epoch payslips</h3>
        </div>
        {epochs.length === 0 ? (
          <EmptyRow>No payroll epochs yet for this organisation.</EmptyRow>
        ) : (
          <div className="space-y-1.5">
            {epochs.map((row) => (
              <div key={row.epoch} className="grid items-center gap-2 rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 md:grid-cols-[0.5fr_1fr_1fr_1fr]">
                <span className="font-ledger text-[11px] text-slate-veil">epoch {row.epoch}</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-ledger text-[10px] uppercase text-slate-veil">gross</span>
                  <Sealed handle={row.values[0]} state={reveal.stateFor(row.values[0])} onReveal={() => void reveal.reveal(row.values[0], formatAmount6)} />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-ledger text-[10px] uppercase text-slate-veil">withheld</span>
                  <Sealed handle={row.values[1]} state={reveal.stateFor(row.values[1])} onReveal={() => void reveal.reveal(row.values[1], formatAmount6)} />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-ledger text-[10px] uppercase text-slate-veil">net</span>
                  <Sealed handle={row.values[2]} state={reveal.stateFor(row.values[2])} onReveal={() => void reveal.reveal(row.values[2], formatAmount6)} />
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-3 grid gap-2 md:grid-cols-[1fr_0.4fr_auto] md:items-end">
          <Field label="Auditor for my payslip">
            <TextInput value={auditor} onChange={setAuditor} placeholder="0x…" mono />
          </Field>
          <Field label="Epoch">
            <TextInput value={auditEpoch} onChange={setAuditEpoch} mono inputMode="numeric" />
          </Field>
          <Btn onClick={grantPayslipAuditor} loading={pending === "Grant payslip auditor access"} disabled={!address}>
            grant payslip ACL
          </Btn>
        </div>
      </Panel>

      {error ? <Note tone="rust">{error}</Note> : null}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="font-ledger text-[10px] uppercase tracking-[0.12em] text-slate-veil">{label}</span>
      {children}
    </div>
  );
}

function WalkthroughPayslips() {
  const { walk, dispatch } = useApp();
  const [claimAmount, setClaimAmount] = useState("500");
  const [auditor, setAuditor] = useState<string>(DEMO.auditor);
  const employee = walk.employees.find((item) => item.address === DEMO.ada) ?? walk.employees[0];
  const claimValue = parseUnits6(claimAmount);
  const latest = walk.batches[walk.batches.length - 1] ?? null;
  const ledger = walk.payslips;

  if (!employee) {
    return <EmptyRow>No demo employee in this walkthrough.</EmptyRow>;
  }

  return (
    <div className="space-y-4">
      <SectionHeader
        step="tab 3"
        title="Employee payslips & claim (walkthrough)"
        description="The employee view: personal salary, per-epoch payslips and claims. Nothing here is visible to the CFO's auditor until the employee grants it."
        aside={<Badge tone="teal">offline</Badge>}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel>
          <h3 className="mb-2 text-[13px] font-semibold text-slate-100">{employee.label}</h3>
          <div className="space-y-2">
            <Stat label="Base salary">{formatUnits6(employee.base)}</Stat>
            <Stat label="Withholding">{bpsToPercent(employee.bps)}</Stat>
            <Stat label="Claimable">{formatUnits6(employee.claimable)}</Stat>
          </div>
        </Panel>

        <Panel>
          <h3 className="mb-2 text-[13px] font-semibold text-slate-100">Claim</h3>
          <Field label="Partial amount">
            <TextInput value={claimAmount} onChange={setClaimAmount} mono inputMode="decimal" />
          </Field>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <Btn variant="primary" disabled={!claimValue} onClick={() => claimValue && dispatch({ type: "claim", address: employee.address, amount: claimValue })}>
              Claim
            </Btn>
            <Btn onClick={() => dispatch({ type: "claim", address: employee.address, amount: "all" })}>Claim all</Btn>
          </div>
          <Note tone="muted">Claim 9,999 to see the over-request path: zero transferred, balance preserved.</Note>
        </Panel>

        <Panel>
          <h3 className="mb-2 text-[13px] font-semibold text-slate-100">Disclose to auditor</h3>
          <Field label="Auditor">
            <TextInput value={auditor} onChange={(value) => setAuditor(value as Hex)} mono />
          </Field>
          <Btn
            className="mt-2 w-full"
            disabled={!latest}
            onClick={() => latest && dispatch({ type: "grantPayslipAuditor", epoch: latest.epoch, employee: employee.address })}
          >
            grant my epoch payslip
          </Btn>
          <Note tone="muted">Batch totals stay sealed: a payslip grant is not a treasury grant.</Note>
        </Panel>
      </div>

      <Panel>
        <h3 className="mb-2 text-[13px] font-semibold text-slate-100">Epoch payslips</h3>
        {walk.batches.length === 0 ? (
          <EmptyRow>No payroll epoch yet. Run payroll in tab 2.</EmptyRow>
        ) : (
          <div className="space-y-1.5">
            {walk.batches.map((batch) => {
              const payslip = payslipOf(walk, batch.epoch, employee.address);
              return (
                <div key={batch.epoch} className="grid items-center gap-2 rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 md:grid-cols-[0.5fr_1fr_1fr_1fr_0.8fr]">
                  <span className="font-ledger text-[11px] text-slate-veil">epoch {batch.epoch}</span>
                  <Stat label="Gross">{payslip ? formatUnits6(payslip.gross) : "—"}</Stat>
                  <Stat label="Withheld">{payslip ? formatUnits6(payslip.withheld) : "—"}</Stat>
                  <Stat label="Net">{payslip ? formatUnits6(payslip.net) : "—"}</Stat>
                  <Badge tone={batch.payslipAuditors.includes(employee.address) ? "teal" : "muted"}>
                    {batch.payslipAuditors.includes(employee.address) ? "auditor sees" : "sealed"}
                  </Badge>
                </div>
              );
            })}
          </div>
        )}
        <div className="mt-2 font-ledger text-[10px] text-slate-veil">{Object.keys(ledger).length} payslip record(s) in the local ledger</div>
      </Panel>
    </div>
  );
}
