import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, usePublicClient } from "wagmi";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { BadgeCheck, Banknote, Building2, FileSignature, Landmark, Users } from "lucide-react";
import type { Address, Hex } from "viem";
import { veilBooksAbi } from "../config/abi";
import { VEILBOOKS_ADDRESS } from "../config/contracts";
import { bpsToPercent, formatTimestamp, formatUnits6, parseUnits6, shortAddress } from "../lib/format";
import { MAX_BATCH_SIZE, MAX_WITHHOLDING_BPS, type BatchTuple, type EmployeeTuple, type OrgTuple } from "../lib/types";
import { describeError } from "../lib/errors";
import { formatAmount6, useReveal } from "../hooks/useReveal";
import { useChainAction } from "../hooks/useChainAction";
import { useApp } from "../state/app";
import { clampWithholding, DEMO } from "../state/walkthrough";
import {
  Badge,
  Btn,
  Divider,
  EmptyRow,
  Field,
  HandleLine,
  Note,
  Panel,
  SectionHeader,
  Sealed,
  Stat,
  TextInput,
} from "../components/ui";

interface EmployeeRow {
  address: Address;
  meta: EmployeeTuple;
}

interface OrgSnapshot {
  org: OrgTuple;
  employees: EmployeeRow[];
}

const isAddressLike = (value: string): value is Address => /^0x[0-9a-fA-F]{40}$/.test(value);

const DEFAULT_AUDITOR = DEMO.auditor;

export function TreasuryPanel() {
  const { mode } = useApp();
  return mode === "walkthrough" ? <WalkthroughTreasury /> : <LiveTreasury />;
}

function LiveTreasury() {
  const { orgId, setOrgId, notify } = useApp();
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const sdk = useZamaSDK();
  const queryClient = useQueryClient();
  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries();
  }, [queryClient]);
  const { send, pending, error } = useChainAction(refresh);
  const reveal = useReveal(VEILBOOKS_ADDRESS);

  const [orgName, setOrgName] = useState("VeilBooks Treasury");
  const [defaultAuditor, setDefaultAuditor] = useState("");
  const [fundAmount, setFundAmount] = useState("10000");
  const [withdrawAmount, setWithdrawAmount] = useState("1000");
  const [newEmployee, setNewEmployee] = useState("");
  const [newSalary, setNewSalary] = useState("4200");
  const [newBps, setNewBps] = useState("1800");
  const [bonuses, setBonuses] = useState<Record<string, string>>({});
  const [excluded, setExcluded] = useState<Record<string, boolean>>({});
  const [auditor, setAuditor] = useState("");
  const [auditDays, setAuditDays] = useState("7");
  const [taxVault, setTaxVault] = useState("");
  const [epochOverride, setEpochOverride] = useState<string>("");

  const orgQuery = useQuery<OrgSnapshot | null>({
    queryKey: ["veilbooks", "org", orgId],
    enabled: Boolean(publicClient && VEILBOOKS_ADDRESS),
    queryFn: async () => {
      if (!publicClient || !VEILBOOKS_ADDRESS) return null;
      const contract = VEILBOOKS_ADDRESS;
      const org = (await publicClient.readContract({
        address: contract,
        abi: veilBooksAbi,
        functionName: "getOrg",
        args: [BigInt(orgId)],
      })) as OrgTuple;
      if (!org[6]) return null;
      const list = (await publicClient.readContract({
        address: contract,
        abi: veilBooksAbi,
        functionName: "getEmployeeList",
        args: [BigInt(orgId)],
      })) as readonly Address[];
      const employees = await Promise.all(
        list.map(async (employee) => {
          const meta = (await publicClient.readContract({
            address: contract,
            abi: veilBooksAbi,
            functionName: "getEmployee",
            args: [BigInt(orgId), employee],
          })) as EmployeeTuple;
          return { address: employee, meta };
        }),
      );
      return { org, employees };
    },
  });

  const snapshot = orgQuery.data ?? null;
  const epochCount = snapshot ? Number(snapshot.org[5]) : 0;
  const latestEpoch = epochCount > 0 ? epochCount - 1 : 0;
  const selectedEpoch = epochOverride === "" ? latestEpoch : Number(epochOverride);
  const epochValid = epochCount > 0 && selectedEpoch >= 0 && selectedEpoch < epochCount;

  const batchQuery = useQuery<BatchTuple | null>({
    queryKey: ["veilbooks", "batch", orgId, selectedEpoch, epochCount],
    enabled: Boolean(publicClient && VEILBOOKS_ADDRESS && epochValid),
    queryFn: async () => {
      if (!publicClient || !VEILBOOKS_ADDRESS) return null;
      return (await publicClient.readContract({
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "getBatch",
        args: [BigInt(orgId), BigInt(selectedEpoch)],
      })) as BatchTuple;
    },
  });

  const auditorAddress = isAddressLike(auditor) ? auditor : isAddressLike(defaultAuditor) ? defaultAuditor : null;
  const auditQuery = useQuery<readonly [boolean, boolean, bigint] | null>({
    queryKey: ["veilbooks", "batch-auditor", orgId, selectedEpoch, auditorAddress],
    enabled: Boolean(publicClient && VEILBOOKS_ADDRESS && auditorAddress && epochValid),
    queryFn: async () => {
      if (!publicClient || !VEILBOOKS_ADDRESS || !auditorAddress) return null;
      return (await publicClient.readContract({
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "getBatchAuditorPermission",
        args: [BigInt(orgId), BigInt(selectedEpoch), auditorAddress],
      })) as readonly [boolean, boolean, bigint];
    },
  });

  const treasuryHandle = snapshot?.org[3];
  const reserveHandle = snapshot?.org[4];
  const batch = batchQuery.data ?? null;
  const payrollTargets = useMemo(
    () => (snapshot?.employees ?? []).filter((row) => row.meta[3] && !excluded[row.address]),
    [snapshot, excluded],
  );

  const createOrg = async () => {
    const auditorToUse = isAddressLike(defaultAuditor) ? defaultAuditor : "0x0000000000000000000000000000000000000000";
    const outcome = await send("Create organisation", {
      address: VEILBOOKS_ADDRESS as Address,
      abi: veilBooksAbi,
      functionName: "createOrg",
      args: [orgName.trim() || "VeilBooks Treasury", auditorToUse],
    });
    if (!outcome || !publicClient || !VEILBOOKS_ADDRESS) return;
    const count = (await publicClient.readContract({
      address: VEILBOOKS_ADDRESS as Address,
      abi: veilBooksAbi,
      functionName: "orgCount",
    })) as bigint;
    setOrgId(Number(count));
    notify(`Organisation #${count.toString()} created. You are the CFO.`, "success");
  };

  const encryptUint64 = async (value: bigint) => {
    if (!address || !VEILBOOKS_ADDRESS) throw new Error("Connect a wallet first.");
    const { encryptedValues, inputProof } = await sdk.encrypt({
      values: [{ value, type: "euint64" as const }],
      contractAddress: VEILBOOKS_ADDRESS,
      userAddress: address,
    });
    return { handle: encryptedValues[0] as Hex, proof: inputProof };
  };

  const encryptUint16 = async (value: number) => {
    if (!address || !VEILBOOKS_ADDRESS) throw new Error("Connect a wallet first.");
    const { encryptedValues, inputProof } = await sdk.encrypt({
      values: [{ value: BigInt(value), type: "euint16" as const }],
      contractAddress: VEILBOOKS_ADDRESS,
      userAddress: address,
    });
    return { handle: encryptedValues[0] as Hex, proof: inputProof };
  };

  const fund = async () => {
    const amount = parseUnits6(fundAmount);
    if (amount === null || amount <= 0n || !VEILBOOKS_ADDRESS) return;
    try {
      const enc = await encryptUint64(amount);
      const outcome = await send("Fund treasury", {
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "fundTreasury",
        args: [BigInt(orgId), enc.handle, enc.proof],
      });
      if (outcome) notify("Treasury funded with the amount the token actually transferred.", "success");
    } catch (caught) {
      notify(describeError(caught), "error");
    }
  };

  const withdraw = async () => {
    const amount = parseUnits6(withdrawAmount);
    if (amount === null || amount <= 0n || !VEILBOOKS_ADDRESS) return;
    try {
      const enc = await encryptUint64(amount);
      const outcome = await send("Withdraw from treasury", {
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "withdrawTreasury",
        args: [BigInt(orgId), enc.handle, enc.proof],
      });
      if (outcome) notify("Withdrawal settled. Over-requests move zero instead of reverting.", "success");
    } catch (caught) {
      notify(describeError(caught), "error");
    }
  };

  const upsertEmployee = async () => {
    if (!VEILBOOKS_ADDRESS || !isAddressLike(newEmployee)) {
      notify("Enter a valid employee address.", "error");
      return;
    }
    const salary = parseUnits6(newSalary);
    const bps = Number(newBps);
    if (salary === null || !Number.isFinite(bps) || bps < 0) {
      notify("Salary and withholding must be numeric.", "error");
      return;
    }
    try {
      const salaryEnc = await encryptUint64(salary);
      const bpsEnc = await encryptUint16(bps);
      const outcome = await send("Upsert employee", {
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "upsertEmployee",
        args: [BigInt(orgId), newEmployee, salaryEnc.handle, salaryEnc.proof, bpsEnc.handle, bpsEnc.proof],
      });
      if (outcome) {
        notify(
          bps > MAX_WITHHOLDING_BPS
            ? "Employee saved. Withholding above 50% is clamped on ciphertext."
            : "Employee saved with an encrypted salary.",
          "success",
        );
        setNewEmployee("");
      }
    } catch (caught) {
      notify(describeError(caught), "error");
    }
  };

  const deactivate = async (employee: Address) => {
    if (!VEILBOOKS_ADDRESS) return;
    const outcome = await send("Deactivate employee", {
      address: VEILBOOKS_ADDRESS as Address,
      abi: veilBooksAbi,
      functionName: "deactivateEmployee",
      args: [BigInt(orgId), employee],
    });
    if (outcome) notify("Employee deactivated. Claimable balances stay intact.", "info");
  };

  const runPayroll = async () => {
    if (!VEILBOOKS_ADDRESS || payrollTargets.length === 0 || payrollTargets.length > MAX_BATCH_SIZE) return;
    try {
      const values = payrollTargets.map((row) => {
        const parsed = parseUnits6(bonuses[row.address] ?? "0");
        return { value: parsed ?? 0n, type: "euint64" as const };
      });
      const { encryptedValues, inputProof } = await sdk.encrypt({
        values,
        contractAddress: VEILBOOKS_ADDRESS,
        userAddress: address as Address,
      });
      const outcome = await send("Execute payroll batch", {
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "executePayrollBatch",
        args: [BigInt(orgId), payrollTargets.map((row) => row.address), encryptedValues as Hex[], inputProof],
      });
      if (outcome) {
        setEpochOverride("");
        notify("Payroll batch settled. Totals, payslips and solvency are ciphertexts.", "success");
      }
    } catch (caught) {
      notify(describeError(caught), "error");
    }
  };

  const grantAuditor = async () => {
    if (!VEILBOOKS_ADDRESS || !isAddressLike(auditor)) {
      notify("Enter the auditor address to grant.", "error");
      return;
    }
    const validUntil = BigInt(Math.floor(Date.now() / 1000) + Math.max(1, Number(auditDays) || 7) * 86_400);
    const outcome = await send("Grant epoch auditor access", {
      address: VEILBOOKS_ADDRESS as Address,
      abi: veilBooksAbi,
      functionName: "grantBatchAuditorAccess",
      args: [BigInt(orgId), BigInt(selectedEpoch), auditor, validUntil],
    });
    if (outcome) notify("Auditor added to the epoch ACL for totals and the solvency flag only.", "success");
  };

  const revokeAuditor = async () => {
    if (!VEILBOOKS_ADDRESS || !isAddressLike(auditor)) {
      notify("Enter the auditor address to revoke.", "error");
      return;
    }
    const outcome = await send("Revoke epoch auditor access", {
      address: VEILBOOKS_ADDRESS as Address,
      abi: veilBooksAbi,
      functionName: "revokeBatchAuditorAccess",
      args: [BigInt(orgId), BigInt(selectedEpoch), auditor],
    });
    if (outcome) notify("Revocation recorded. Existing handle grants persist until the next epoch.", "warn");
  };

  const requestAttestation = async () => {
    if (!VEILBOOKS_ADDRESS) return;
    const outcome = await send("Request public solvency attestation", {
      address: VEILBOOKS_ADDRESS as Address,
      abi: veilBooksAbi,
      functionName: "requestPublicSolvencyAttestation",
      args: [BigInt(orgId), BigInt(selectedEpoch)],
    });
    if (outcome) notify("Only the boolean solvency flag became publicly decryptable.", "success");
  };

  const verifyAttestation = async () => {
    if (!VEILBOOKS_ADDRESS || !batch) return;
    try {
      const isSolventHandle = batch[2];
      const { clearValues, decryptionProof } = await sdk.decryption.decryptPublicValues([isSolventHandle]);
      const clear = clearValues[isSolventHandle] ?? clearValues[isSolventHandle.toLowerCase() as Hex];
      const flag = typeof clear === "boolean" ? clear : Boolean(clear);
      const outcome = await send("Verify KMS solvency attestation", {
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "verifyPublicSolvencyAttestation",
        args: [BigInt(orgId), BigInt(selectedEpoch), flag, decryptionProof],
      });
      if (outcome) notify(`Attested solvent=${flag} with the KMS signature checked on chain.`, "success");
    } catch (caught) {
      notify(describeError(caught), "error");
    }
  };

  const releaseReserve = async () => {
    if (!VEILBOOKS_ADDRESS || !isAddressLike(taxVault)) {
      notify("Enter the tax vault address.", "error");
      return;
    }
    const outcome = await send("Release withheld reserve", {
      address: VEILBOOKS_ADDRESS as Address,
      abi: veilBooksAbi,
      functionName: "releaseWithheldReserve",
      args: [BigInt(orgId), taxVault],
    });
    if (outcome) notify("Withheld reserve settled to the tax vault and reset to encrypted zero.", "success");
  };

  if (!VEILBOOKS_ADDRESS) {
    return (
      <div className="space-y-4">
        <SectionHeader step="tab 2" title="CFO treasury & payroll" />
        <Note tone="gold">
          This build has no VeilBooks address. Deploy with <span className="font-ledger">forge script script/DeployVeilBooks.s.sol {"--account <keystore>"} --rpc-url $BSC_TESTNET_RPC --broadcast</span> and
          rebuild with <span className="font-ledger">VITE_VEILBOOKS_ADDRESS=0x…</span>, or switch to the Interactive FHE Walkthrough in the header.
        </Note>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SectionHeader
        step="tab 2"
        title="CFO treasury & payroll"
        description="Treasury custody, encrypted salaries, homomorphic batch payroll with branchless solvency gating, and the selective-disclosure controls an auditor needs."
        aside={
          <div className="flex items-center gap-2">
            <Field label="Org id">
              <TextInput value={String(orgId)} onChange={(value) => setOrgId(Math.max(1, Number(value) || 1))} mono />
            </Field>
            <Badge tone={snapshot ? "teal" : "muted"}>{snapshot ? "loaded" : "not found"}</Badge>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel>
          <div className="mb-3 flex items-center gap-2">
            <Building2 size={14} className="text-gold-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">Organisation</h3>
          </div>
          <Field label="Legal name">
            <TextInput value={orgName} onChange={setOrgName} placeholder="VeilBooks Treasury" />
          </Field>
          <Field label="Default auditor" hint="Optional. Grants are still per epoch and per handle." className="mt-2">
            <TextInput value={defaultAuditor} onChange={setDefaultAuditor} placeholder="0x…" mono />
          </Field>
          <Btn variant="primary" className="mt-3 w-full" onClick={createOrg} loading={pending === "Create organisation"}>
            createOrg
          </Btn>
          {snapshot ? (
            <div className="mt-3 space-y-1 text-[11.5px] text-slate-veil">
              <div className="flex justify-between gap-2">
                <span>CFO</span>
                <span className="font-ledger text-slate-100">{shortAddress(snapshot.org[0])}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Epochs</span>
                <span className="font-ledger text-slate-100">{epochCount}</span>
              </div>
            </div>
          ) : null}
        </Panel>

        <Panel>
          <div className="mb-3 flex items-center gap-2">
            <Landmark size={14} className="text-gold-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">Encrypted treasury</h3>
          </div>
          <div className="rounded-lg border border-ink-700 bg-ink-850 px-3 py-2">
            <div className="flex items-center justify-between">
              <span className="font-ledger text-[10px] uppercase tracking-[0.14em] text-slate-veil">Treasury</span>
              <Sealed
                handle={treasuryHandle}
                state={reveal.stateFor(treasuryHandle)}
                onReveal={() => void reveal.reveal(treasuryHandle, formatAmount6)}
                unit="cUSDC"
              />
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="font-ledger text-[10px] uppercase tracking-[0.14em] text-slate-veil">Withheld reserve</span>
              <Sealed
                handle={reserveHandle}
                state={reveal.stateFor(reserveHandle)}
                onReveal={() => void reveal.reveal(reserveHandle, formatAmount6)}
                unit="cUSDC"
              />
            </div>
            <div className="mt-2">
              <HandleLine handle={treasuryHandle} />
            </div>
          </div>
          <div className="mt-3 grid grid-cols-[1fr_auto] items-end gap-2">
            <Field label="Fund (cUSDC)">
              <TextInput value={fundAmount} onChange={setFundAmount} mono inputMode="decimal" />
            </Field>
            <Btn variant="primary" onClick={fund} loading={pending === "Fund treasury"} disabled={!address}>
              Fund
            </Btn>
          </div>
          <div className="mt-2 grid grid-cols-[1fr_auto] items-end gap-2">
            <Field label="Withdraw (cUSDC)">
              <TextInput value={withdrawAmount} onChange={setWithdrawAmount} mono inputMode="decimal" />
            </Field>
            <Btn onClick={withdraw} loading={pending === "Withdraw from treasury"} disabled={!address}>
              Withdraw
            </Btn>
          </div>
        </Panel>

        <Panel>
          <div className="mb-3 flex items-center gap-2">
            <FileSignature size={14} className="text-gold-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">Tax reserve release</h3>
          </div>
          <Field label="Tax vault" hint="Receives the full withheld reserve; the reserve then resets to encrypted 0.">
            <TextInput value={taxVault} onChange={setTaxVault} placeholder="0x…" mono />
          </Field>
          <Btn className="mt-3 w-full" onClick={releaseReserve} loading={pending === "Release withheld reserve"} disabled={!address}>
            releaseWithheldReserve
          </Btn>
          <Divider />
          <p className="text-[11.5px] leading-relaxed text-slate-veil">
            Every amount stays a ciphertext handle. The explorer sees a transfer event with a 32-byte handle, not a figure.
          </p>
        </Panel>
      </div>

      <Panel>
        <div className="mb-3 flex items-center gap-2">
          <Users size={14} className="text-gold-400" />
          <h3 className="text-[13px] font-semibold text-slate-100">Employees</h3>
          <Badge tone="muted">{snapshot?.employees.length ?? 0} records</Badge>
        </div>
        <div className="grid gap-2 md:grid-cols-[1.4fr_1fr_0.6fr_auto]">
          <Field label="Employee address">
            <TextInput value={newEmployee} onChange={setNewEmployee} placeholder="0x…" mono />
          </Field>
          <Field label="Base salary">
            <TextInput value={newSalary} onChange={setNewSalary} mono inputMode="decimal" />
          </Field>
          <Field label="Withholding bps" hint={`clamped at ${MAX_WITHHOLDING_BPS}`}>
            <TextInput value={newBps} onChange={setNewBps} mono inputMode="numeric" />
          </Field>
          <div className="flex items-end">
            <Btn variant="primary" onClick={upsertEmployee} loading={pending === "Upsert employee"} disabled={!address}>
              upsert
            </Btn>
          </div>
        </div>

        <div className="mt-3 space-y-1.5">
          {(snapshot?.employees ?? []).length === 0 ? (
            <EmptyRow>No employees yet. Salaries are encrypted before they leave the browser.</EmptyRow>
          ) : (
            (snapshot?.employees ?? []).map((row) => (
              <div key={row.address} className="grid gap-2 rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 md:grid-cols-[1.6fr_1fr_1fr_auto] md:items-center">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-ledger text-[11.5px] text-slate-100">{shortAddress(row.address)}</span>
                    <Badge tone={row.meta[3] ? "teal" : "muted"}>{row.meta[3] ? "active" : "inactive"}</Badge>
                  </div>
                  <HandleLine handle={row.meta[0]} />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-ledger text-[10px] uppercase tracking-[0.12em] text-slate-veil">base</span>
                  <Sealed handle={row.meta[0]} state={reveal.stateFor(row.meta[0])} onReveal={() => void reveal.reveal(row.meta[0], formatAmount6)} />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-ledger text-[10px] uppercase tracking-[0.12em] text-slate-veil">withholding</span>
                  <Sealed
                    handle={row.meta[1]}
                    state={reveal.stateFor(row.meta[1])}
                    onReveal={() => void reveal.reveal(row.meta[1], (value) => bpsToPercent(value as bigint))}
                  />
                </div>
                <Btn variant="ghost" onClick={() => deactivate(row.address)} loading={pending === "Deactivate employee"} disabled={!row.meta[3]}>
                  deactivate
                </Btn>
              </div>
            ))
          )}
        </div>
      </Panel>

      <Panel>
        <div className="mb-3 flex items-center gap-2">
          <Banknote size={14} className="text-gold-400" />
          <h3 className="text-[13px] font-semibold text-slate-100">Homomorphic payroll batch</h3>
          <Badge tone="muted">max {MAX_BATCH_SIZE} / tx</Badge>
        </div>
        <div className="space-y-1.5">
          {(snapshot?.employees ?? []).filter((row) => row.meta[3]).length === 0 ? (
            <EmptyRow>Add an active employee before running payroll.</EmptyRow>
          ) : (
            (snapshot?.employees ?? [])
              .filter((row) => row.meta[3])
              .map((row) => (
                <div key={row.address} className="grid items-center gap-2 rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 md:grid-cols-[1.4fr_1fr_auto]">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={!excluded[row.address]}
                      onChange={(event) =>
                        setExcluded((current) => ({ ...current, [row.address]: !event.target.checked }))
                      }
                      className="h-3.5 w-3.5 accent-[#f0b429]"
                    />
                    <span className="font-ledger text-[11.5px] text-slate-100">{shortAddress(row.address)}</span>
                  </div>
                  <Field label="Encrypted bonus">
                    <TextInput
                      value={bonuses[row.address] ?? "0"}
                      onChange={(value) => setBonuses((current) => ({ ...current, [row.address]: value }))}
                      mono
                      inputMode="decimal"
                    />
                  </Field>
                  <Sealed
                    handle={row.meta[2]}
                    state={reveal.stateFor(row.meta[2])}
                    onReveal={() => void reveal.reveal(row.meta[2], formatAmount6)}
                    unit="cUSDC"
                    label="reveal claimable"
                  />
                </div>
              ))
          )}
        </div>
        {payrollTargets.length > MAX_BATCH_SIZE ? (
          <Note tone="rust">
            {payrollTargets.length} employees selected — uncheck down to {MAX_BATCH_SIZE} to fit a single payroll batch.
          </Note>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11.5px] text-slate-veil">
            One input proof carries every bonus. Gross, withheld and net are computed on ciphertext, then gated by
            <span className="font-ledger text-slate-100"> FHE.select(isSolvent, …)</span>.
          </p>
          <Btn
            variant="primary"
            onClick={runPayroll}
            loading={pending === "Execute payroll batch"}
            disabled={!address || payrollTargets.length === 0 || payrollTargets.length > MAX_BATCH_SIZE}
          >
            executePayrollBatch ({payrollTargets.length})
          </Btn>
        </div>
      </Panel>

      <Panel>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BadgeCheck size={14} className="text-teal-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">Epoch disclosure & attestation</h3>
          </div>
          <div className="flex items-center gap-2">
            <Field label="Epoch">
              <TextInput
                value={epochOverride === "" ? String(latestEpoch) : epochOverride}
                onChange={setEpochOverride}
                mono
                inputMode="numeric"
              />
            </Field>
            <Badge tone={epochValid ? "teal" : "rust"}>{epochValid ? `epoch ${selectedEpoch}` : "none"}</Badge>
          </div>
        </div>

        {!batch ? (
          <EmptyRow>No settled batch for this epoch yet.</EmptyRow>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="space-y-1.5 rounded-lg border border-ink-700 bg-ink-850 px-3 py-2">
              <Row label="Total gross">
                <Sealed handle={batch[0]} state={reveal.stateFor(batch[0])} onReveal={() => void reveal.reveal(batch[0], formatAmount6)} unit="cUSDC" />
              </Row>
              <Row label="Total withheld">
                <Sealed handle={batch[1]} state={reveal.stateFor(batch[1])} onReveal={() => void reveal.reveal(batch[1], formatAmount6)} unit="cUSDC" />
              </Row>
              <Row label="Solvency flag">
                <Sealed
                  handle={batch[2]}
                  state={reveal.stateFor(batch[2])}
                  onReveal={() => void reveal.reveal(batch[2], (value) => (value ? "solvent" : "insolvent"), { zeroLabel: "uninitialized" })}
                />
              </Row>
              <Row label="Settled at">
                <span className="font-ledger text-[11.5px] text-slate-100">{formatTimestamp(batch[3])}</span>
              </Row>
              <Row label="Public attestation">
                <Badge tone={batch[5] ? "teal" : batch[4] ? "gold" : "muted"}>
                  {batch[5] ? `attested ${batch[6] ? "solvent" : "insolvent"}` : batch[4] ? "requested" : "not requested"}
                </Badge>
              </Row>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                <Btn onClick={requestAttestation} loading={pending === "Request public solvency attestation"} disabled={!address || batch[4]}>
                  request public decryption
                </Btn>
                <Btn variant="primary" onClick={verifyAttestation} loading={pending === "Verify KMS solvency attestation"} disabled={!address || !batch[4] || batch[5]}>
                  verify KMS proof
                </Btn>
              </div>
              <div className="grid grid-cols-[1fr_auto_auto] items-end gap-2">
                <Field label="Auditor">
                  <TextInput value={auditor} onChange={setAuditor} placeholder="0x…" mono />
                </Field>
                <Field label="Days">
                  <TextInput value={auditDays} onChange={setAuditDays} mono inputMode="numeric" />
                </Field>
                <div className="flex gap-1.5">
                  <Btn onClick={grantAuditor} loading={pending === "Grant epoch auditor access"} disabled={!address}>
                    grant
                  </Btn>
                  <Btn variant="danger" onClick={revokeAuditor} loading={pending === "Revoke epoch auditor access"} disabled={!address}>
                    revoke
                  </Btn>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-md border border-ink-700 bg-ink-900/70 px-2.5 py-1.5">
                <span className="font-ledger text-[10px] uppercase tracking-[0.12em] text-slate-veil">registry</span>
                {auditQuery.data ? (
                  <span className="flex items-center gap-1.5 font-ledger text-[11px] text-slate-100">
                    {auditQuery.data[0] ? "granted" : "no grant"} · {auditQuery.data[1] ? "revoked" : "active"} · until{" "}
                    {formatTimestamp(auditQuery.data[2])}
                  </span>
                ) : (
                  <span className="font-ledger text-[11px] text-slate-veil">—</span>
                )}
              </div>
              <Note tone="muted">
                Revocation is registry-level: FHEVM ACL grants on an existing handle cannot be clawed back, so access rotates
                when the next epoch writes fresh ciphertexts.
              </Note>
            </div>
          </div>
        )}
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

function WalkthroughTreasury() {
  const { walk, dispatch } = useApp();
  const [fundAmount, setFundAmount] = useState("10000");
  const [withdrawAmount, setWithdrawAmount] = useState("1000");
  const [auditor, setAuditor] = useState<string>(DEFAULT_AUDITOR);
  const [bonuses, setBonuses] = useState<Record<string, string>>({});
  const fundValue = parseUnits6(fundAmount);
  const withdrawValue = parseUnits6(withdrawAmount);
  const latest = walk.batches[walk.batches.length - 1] ?? null;
  const active = walk.employees.filter((employee) => employee.active);

  const runPayroll = () =>
    dispatch({
      type: "payroll",
      bonuses: active.map((employee) => ({
        address: employee.address,
        amount: parseUnits6(bonuses[employee.address] ?? "0") ?? 0n,
      })),
    });

  return (
    <div className="space-y-4">
      <SectionHeader
        step="tab 2"
        title="CFO treasury & payroll (walkthrough)"
        description="Same arithmetic as the contract, executed locally: the withholding clamp, the branchless solvency gate and the ACL rules behave exactly as they do on chain."
        aside={<Badge tone="teal">offline</Badge>}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel>
          <div className="mb-2 flex items-center gap-2">
            <Landmark size={14} className="text-gold-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">Treasury</h3>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Treasury">{formatUnits6(walk.treasury)}</Stat>
            <Stat label="Withheld reserve">{formatUnits6(walk.withheldReserve)}</Stat>
          </div>
          <div className="mt-3 grid grid-cols-[1fr_auto] items-end gap-2">
            <Field label="Fund from shielded wallet">
              <TextInput value={fundAmount} onChange={setFundAmount} mono inputMode="decimal" />
            </Field>
            <Btn variant="primary" disabled={!fundValue} onClick={() => fundValue && dispatch({ type: "fund", amount: fundValue })}>
              Fund
            </Btn>
          </div>
          <div className="mt-2 grid grid-cols-[1fr_auto] items-end gap-2">
            <Field label="Withdraw">
              <TextInput value={withdrawAmount} onChange={setWithdrawAmount} mono inputMode="decimal" />
            </Field>
            <Btn disabled={!withdrawValue} onClick={() => withdrawValue && dispatch({ type: "withdraw", amount: withdrawValue })}>
              Withdraw
            </Btn>
          </div>
          <Btn className="mt-2 w-full" onClick={() => dispatch({ type: "releaseReserve" })}>
            releaseWithheldReserve
          </Btn>
          <Note tone="muted">Try withdrawing more than the treasury to watch the branchless zero-transfer path.</Note>
        </Panel>

        <Panel className="lg:col-span-2">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users size={14} className="text-gold-400" />
              <h3 className="text-[13px] font-semibold text-slate-100">Employees & batch</h3>
            </div>
            <Btn variant="primary" onClick={runPayroll} disabled={active.length === 0}>
              executePayrollBatch ({active.length})
            </Btn>
          </div>
          <div className="space-y-1.5">
            {walk.employees.map((employee) => (
              <div key={employee.address} className="grid items-center gap-2 rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 md:grid-cols-[1.4fr_0.8fr_0.8fr_0.8fr_auto]">
                <div>
                  <div className="font-ledger text-[11.5px] text-slate-100">{employee.label}</div>
                  <div className="font-ledger text-[10px] text-slate-veil">{shortAddress(employee.address)}</div>
                </div>
                <Stat label="Base">{formatUnits6(employee.base)}</Stat>
                <Stat
                  label="Withholding"
                  hint={
                    employee.bps > MAX_WITHHOLDING_BPS
                      ? `clamped at 50% (requested ${bpsToPercent(employee.bps)})`
                      : employee.bps === MAX_WITHHOLDING_BPS
                        ? "clamped at 50%"
                        : undefined
                  }
                >
                  {bpsToPercent(clampWithholding(employee.bps))}
                </Stat>
                <Stat label="Claimable">{formatUnits6(employee.claimable)}</Stat>
                <Field label="Bonus">
                  <TextInput
                    value={bonuses[employee.address] ?? "0"}
                    onChange={(value) => setBonuses((current) => ({ ...current, [employee.address]: value }))}
                    mono
                    inputMode="decimal"
                  />
                </Field>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <h3 className="mb-2 text-[13px] font-semibold text-slate-100">Latest epoch</h3>
          {latest ? (
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Solvency">{latest.isSolvent ? "solvent" : "insolvent"}</Stat>
              <Stat label="Epoch">{latest.epoch}</Stat>
              <Stat label="Gross">{formatUnits6(latest.totalGross)}</Stat>
              <Stat label="Withheld">{formatUnits6(latest.totalWithheld)}</Stat>
              <Stat label="Auditor access" hint={latest.auditor?.revoked ? "registry says revoked" : undefined}>
                {latest.auditor ? (latest.auditor.revoked ? "revoked" : "granted") : "none"}
              </Stat>
              <Stat label="Attestation">
                {latest.attested ? `solvent=${String(latest.attestedSolvent)}` : latest.requested ? "requested" : "—"}
              </Stat>
              {!latest.isSolvent ? (
                <div className="col-span-2">
                  <Note tone="rust">Totals were gated: the raw batch totals never reached a payslip.</Note>
                </div>
              ) : null}
            </div>
          ) : (
            <EmptyRow>No epoch yet. Fund the treasury, then run payroll.</EmptyRow>
          )}
        </Panel>

        <Panel>
          <h3 className="mb-2 text-[13px] font-semibold text-slate-100">Disclosure controls</h3>
          <Field label="Auditor">
            <TextInput value={auditor} onChange={(value) => setAuditor(value as Hex)} mono />
          </Field>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Btn onClick={() => latest && dispatch({ type: "grantBatchAuditor", epoch: latest.epoch, validUntil: 0 })} disabled={!latest}>
              grant epoch ACL
            </Btn>
            <Btn variant="danger" onClick={() => latest && dispatch({ type: "revokeBatchAuditor", epoch: latest.epoch })} disabled={!latest}>
              revoke
            </Btn>
            <Btn onClick={() => latest && dispatch({ type: "requestAttestation", epoch: latest.epoch })} disabled={!latest || latest.requested}>
              request public flag
            </Btn>
            <Btn
              variant="primary"
              onClick={() => latest && dispatch({ type: "verifyAttestation", epoch: latest.epoch })}
              disabled={!latest || !latest.requested || latest.attested}
            >
              verify KMS proof
            </Btn>
          </div>
          <Note tone="muted">
            After a successful attestation, press verify again: the replay rejection shows up in the ledger log below.
          </Note>
        </Panel>
      </div>
    </div>
  );
}
