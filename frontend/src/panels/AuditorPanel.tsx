import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, usePublicClient } from "wagmi";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import type { Address, Hex } from "viem";
import { ScanEye, ShieldQuestion, Telescope } from "lucide-react";
import { veilBooksAbi } from "../config/abi";
import { VEILBOOKS_ADDRESS } from "../config/contracts";
import { formatTimestamp, formatUnits6, shortAddress } from "../lib/format";
import type { AuditorTuple, BatchTuple, OrgTuple, PayslipTuple } from "../lib/types";
import { describeError } from "../lib/errors";
import { formatAmount6, useReveal } from "../hooks/useReveal";
import type { RevealState } from "../hooks/useReveal";
import { useChainAction } from "../hooks/useChainAction";
import { useApp } from "../state/app";
import { DEMO, payslipOf } from "../state/walkthrough";
import { Badge, Btn, EmptyRow, Field, HandleLine, Note, Panel, SectionHeader, Sealed, Stat, TextInput } from "../components/ui";

export function AuditorPanel() {
  const { mode } = useApp();
  return mode === "walkthrough" ? <WalkthroughAuditor /> : <LiveAuditor />;
}

const isAddressLike = (value: string): value is Address => /^0x[0-9a-fA-F]{40}$/.test(value);

interface TransparencyRow {
  label: string;
  publicView: string;
  handle?: Hex;
  state: RevealState;
  onReveal: () => void;
  unit?: string;
  note: string;
}

function Transparency({ rows }: { rows: TransparencyRow[] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-ink-700">
      <div className="grid grid-cols-[1.1fr_1.2fr_1.2fr] gap-2 border-b border-ink-700 bg-ink-900/80 px-3 py-2 font-ledger text-[10px] uppercase tracking-[0.12em] text-slate-veil">
        <span>Field</span>
        <span>BscScan public view</span>
        <span>Authorised decrypted view</span>
      </div>
      {rows.map((row) => (
        <div key={row.label} className="grid grid-cols-[1.1fr_1.2fr_1.2fr] items-center gap-2 border-b border-ink-800 px-3 py-2 last:border-b-0">
          <div>
            <div className="text-[12px] text-slate-100">{row.label}</div>
            <div className="font-ledger text-[10px] text-slate-veil/80">{row.note}</div>
          </div>
          <div className="space-y-0.5">
            <div className="font-ledger text-[11px] text-slate-veil">{row.publicView}</div>
            {row.handle ? <HandleLine handle={row.handle} /> : null}
          </div>
          <div>
            <Sealed handle={row.handle} state={row.state} onReveal={row.onReveal} unit={row.unit} label="decrypt" />
          </div>
        </div>
      ))}
    </div>
  );
}

function LiveAuditor() {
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

  const [epochInput, setEpochInput] = useState("0");
  const [employeeInput, setEmployeeInput] = useState("");
  const [auditorInput, setAuditorInput] = useState("");

  const snapshot = useQuery<{ org: OrgTuple; batch: BatchTuple; payslip: PayslipTuple } | null>({
    queryKey: ["veilbooks", "audit", orgId, epochInput, employeeInput],
    enabled: Boolean(publicClient && VEILBOOKS_ADDRESS),
    queryFn: async () => {
      if (!publicClient || !VEILBOOKS_ADDRESS) return null;
      const org = (await publicClient.readContract({
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "getOrg",
        args: [BigInt(orgId)],
      })) as OrgTuple;
      if (!org[6]) return null;
      const epoch = BigInt(Number(epochInput) || 0);
      const batch = (await publicClient.readContract({
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "getBatch",
        args: [BigInt(orgId), epoch],
      })) as BatchTuple;
      const employee = isAddressLike(employeeInput) ? employeeInput : org[0];
      const payslip = (await publicClient.readContract({
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "getPayslip",
        args: [BigInt(orgId), epoch, employee],
      })) as PayslipTuple;
      return { org, batch, payslip };
    },
  });

  const permission = useQuery<AuditorTuple | null>({
    queryKey: ["veilbooks", "audit-perm", orgId, epochInput, auditorInput],
    enabled: Boolean(publicClient && VEILBOOKS_ADDRESS && isAddressLike(auditorInput)),
    queryFn: async () => {
      if (!publicClient || !VEILBOOKS_ADDRESS || !isAddressLike(auditorInput)) return null;
      return (await publicClient.readContract({
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "getBatchAuditorPermission",
        args: [BigInt(orgId), BigInt(Number(epochInput) || 0), auditorInput],
      })) as AuditorTuple;
    },
  });

  const verifyAttestation = async () => {
    const batch = snapshot.data?.batch;
    if (!batch || !VEILBOOKS_ADDRESS) return;
    try {
      const handle = batch[2];
      const { clearValues, decryptionProof } = await sdk.decryption.decryptPublicValues([handle]);
      const clear = clearValues[handle] ?? clearValues[handle.toLowerCase() as Hex];
      const flag = typeof clear === "boolean" ? clear : Boolean(clear);
      const outcome = await send("Verify public solvency attestation", {
        address: VEILBOOKS_ADDRESS as Address,
        abi: veilBooksAbi,
        functionName: "verifyPublicSolvencyAttestation",
        args: [BigInt(orgId), BigInt(Number(epochInput) || 0), flag, decryptionProof],
      });
      if (outcome) notify(`Attested on chain: solvent=${flag}.`, "success");
    } catch (caught) {
      notify(describeError(caught), "error");
    }
  };

  if (!VEILBOOKS_ADDRESS) {
    return (
      <div className="space-y-4">
        <SectionHeader step="tab 5" title="Auditor & selective visibility inspector" />
        <Note tone="gold">Configure VITE_VEILBOOKS_ADDRESS, or switch to the walkthrough.</Note>
      </div>
    );
  }

  const data = snapshot.data ?? null;
  const rows: TransparencyRow[] = data
    ? [
        {
          label: "Treasury balance",
          publicView: "ciphertext handle only",
          handle: data.org[3],
          state: reveal.stateFor(data.org[3]),
          onReveal: () => void reveal.reveal(data.org[3], formatAmount6),
          unit: "cUSDC",
          note: "never granted to a batch auditor",
        },
        {
          label: "Epoch total gross",
          publicView: "ciphertext handle only",
          handle: data.batch[0],
          state: reveal.stateFor(data.batch[0]),
          onReveal: () => void reveal.reveal(data.batch[0], formatAmount6),
          unit: "cUSDC",
          note: "readable only with grantBatchAuditorAccess",
        },
        {
          label: "Epoch total withheld",
          publicView: "ciphertext handle only",
          handle: data.batch[1],
          state: reveal.stateFor(data.batch[1]),
          onReveal: () => void reveal.reveal(data.batch[1], formatAmount6),
          unit: "cUSDC",
          note: "readable only with grantBatchAuditorAccess",
        },
        {
          label: "Solvency flag",
          publicView: data.batch[5] ? `public boolean = ${data.batch[6]}` : data.batch[4] ? "publicly decryptable" : "ciphertext handle only",
          handle: data.batch[2],
          state: reveal.stateFor(data.batch[2]),
          onReveal: () => void reveal.reveal(data.batch[2], (value) => (value ? "solvent" : "insolvent"), { zeroLabel: "uninitialized" }),
          note: "the only value ever made publicly decryptable",
        },
        {
          label: "Employee payslip (net)",
          publicView: "ciphertext handle only",
          handle: data.payslip[2],
          state: reveal.stateFor(data.payslip[2]),
          onReveal: () => void reveal.reveal(data.payslip[2], formatAmount6),
          unit: "cUSDC",
          note: "requires the employee's own payslip grant",
        },
      ]
    : [];

  return (
    <div className="space-y-4">
      <SectionHeader
        step="tab 5"
        title="Auditor & selective visibility inspector"
        description="Everything below is the same chain state seen through two lenses: what an explorer can prove, and what the ACL lets this wallet decrypt. A denial is a result, not an error."
        aside={<Badge tone="gold">ACL enforced by the relayer</Badge>}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel>
          <div className="mb-2 flex items-center gap-2">
            <Telescope size={14} className="text-gold-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">Scope</h3>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Epoch">
              <TextInput value={epochInput} onChange={setEpochInput} mono inputMode="numeric" />
            </Field>
            <Field label="Org id">
              <TextInput value={String(orgId)} onChange={() => undefined} mono disabled />
            </Field>
          </div>
          <Field label="Employee payslip subject" hint="Defaults to the CFO when empty." className="mt-2">
            <TextInput value={employeeInput} onChange={setEmployeeInput} placeholder="0x…" mono />
          </Field>
          <Field label="Auditor registry lookup" className="mt-2">
            <TextInput value={auditorInput} onChange={setAuditorInput} placeholder="0x…" mono />
          </Field>
          <div className="mt-2 rounded-md border border-ink-700 bg-ink-850 px-2.5 py-2">
            {permission.data ? (
              <div className="flex items-center justify-between font-ledger text-[11px] text-slate-100">
                <span>{permission.data[0] ? "granted" : "no grant"}</span>
                <span>{permission.data[1] ? "revoked" : "active"}</span>
                <span>{formatTimestamp(permission.data[2])}</span>
              </div>
            ) : (
              <span className="font-ledger text-[11px] text-slate-veil">enter an auditor address</span>
            )}
          </div>
        </Panel>

        <Panel>
          <div className="mb-2 flex items-center gap-2">
            <ShieldQuestion size={14} className="text-teal-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">Public attestation</h3>
          </div>
          {data ? (
            <div className="space-y-2">
              <Stat label="State">
                {data.batch[5] ? `attested ${data.batch[6] ? "solvent" : "insolvent"}` : data.batch[4] ? "requested, awaiting proof" : "not requested"}
              </Stat>
              <Stat label="Batch created">{formatTimestamp(data.batch[3])}</Stat>
              <Btn variant="primary" className="w-full" onClick={verifyAttestation} loading={pending === "Verify public solvency attestation"} disabled={!address || !data.batch[4] || data.batch[5]}>
                verify KMS proof on chain
              </Btn>
              <Note tone="muted">Verification calls FHE.checkSignatures and marks the batch attested, so the same proof cannot be submitted twice.</Note>
            </div>
          ) : (
            <EmptyRow>No batch for this epoch.</EmptyRow>
          )}
        </Panel>

        <Panel>
          <div className="mb-2 flex items-center gap-2">
            <ScanEye size={14} className="text-gold-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">Connected identity</h3>
          </div>
          <Stat label="Wallet">{address ? shortAddress(address) : "not connected"}</Stat>
          <p className="mt-2 text-[11.5px] leading-relaxed text-slate-veil">
            Decryption is requested as this wallet. If the CFO never granted it on a handle, the relayer refuses and the panel
            prints “ACL denied”.
          </p>
        </Panel>
      </div>

      <Panel>
        <h3 className="mb-2 text-[13px] font-semibold text-slate-100">Cryptographic transparency panel</h3>
        {rows.length === 0 ? <EmptyRow>Load an organisation and epoch to compare views.</EmptyRow> : <Transparency rows={rows} />}
      </Panel>

      {error ? <Note tone="rust">{error}</Note> : null}
    </div>
  );
}

function WalkthroughAuditor() {
  const { walk } = useApp();
  const [epochInput, setEpochInput] = useState("0");
  const epoch = Number(epochInput) || 0;
  const batch = walk.batches.find((item) => item.epoch === epoch) ?? walk.batches[walk.batches.length - 1] ?? null;
  const employee = walk.employees.find((item) => item.address === DEMO.ada) ?? walk.employees[0];
  const payslip = employee && batch ? payslipOf(walk, batch.epoch, employee.address) : null;
  const granted = Boolean(batch?.auditor && !batch.auditor.revoked);
  const payslipGranted = Boolean(batch && employee && batch.payslipAuditors.includes(employee.address));

  return (
    <div className="space-y-4">
      <SectionHeader
        step="tab 5"
        title="Auditor & selective visibility inspector (walkthrough)"
        description="The same comparison an auditor makes: what the chain proves in public versus what an explicit grant reveals. Revoke in tab 2, then look here again."
        aside={<Badge tone="teal">offline</Badge>}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel>
          <Field label="Epoch">
            <TextInput value={epochInput} onChange={setEpochInput} mono inputMode="numeric" />
          </Field>
          <Stat label="Batch auditor grant">{granted ? "granted" : batch?.auditor?.revoked ? "revoked" : "none"}</Stat>
          <Stat label="Payslip grant">{payslipGranted ? "granted" : "none"}</Stat>
        </Panel>
        <Panel className="lg:col-span-2">
          <h3 className="mb-2 text-[13px] font-semibold text-slate-100">Public vs authorised</h3>
          {!batch ? (
            <EmptyRow>No epoch yet.</EmptyRow>
          ) : (
            <div className="space-y-1.5">
              <CompareRow label="Treasury" publicView="ciphertext handle" value={null} />
              <CompareRow
                label="Total gross"
                publicView="ciphertext handle"
                value={granted ? formatUnits6(batch.totalGross) : null}
              />
              <CompareRow label="Total withheld" publicView="ciphertext handle" value={granted ? formatUnits6(batch.totalWithheld) : null} />
              <CompareRow
                label="Solvency"
                publicView={batch.attested ? `public boolean = ${String(batch.attestedSolvent)}` : batch.requested ? "publicly decryptable" : "ciphertext handle"}
                value={granted || batch.requested || batch.attested ? (batch.isSolvent ? "solvent" : "insolvent") : null}
              />
              <CompareRow
                label={`Payslip · ${employee?.label ?? "employee"}`}
                publicView="ciphertext handles"
                value={payslipGranted && payslip ? `${formatUnits6(payslip.net)} net` : null}
              />
            </div>
          )}
        </Panel>
      </div>
      <Note tone="muted">
        Revocation is recorded in the registry, but on chain FHEVM ACL grants stay attached to an existing handle until access
        rotates to fresh epoch handles on the next payroll run. This offline preview masks revoked epochs, so it illustrates the
        post-rotation boundary rather than live relayer behavior.
      </Note>
    </div>
  );
}

function CompareRow({ label, publicView, value }: { label: string; publicView: string; value: string | null }) {
  return (
    <div className="grid grid-cols-[1fr_1fr_1fr] items-center gap-2 rounded-md border border-ink-700 bg-ink-850 px-3 py-1.5">
      <span className="text-[12px] text-slate-100">{label}</span>
      <span className="font-ledger text-[11px] text-slate-veil">{publicView}</span>
      {value ? (
        <span className="font-ledger text-[13px] text-gold-400">{value}</span>
      ) : (
        <span className="font-ledger text-[11px] text-rust-400">ACL denied</span>
      )}
    </div>
  );
}
