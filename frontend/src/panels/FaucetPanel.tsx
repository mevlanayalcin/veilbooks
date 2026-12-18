import { useCallback, useState } from "react";
import { useAccount, useReadContract } from "wagmi";
import { ArrowRightLeft, Coins, KeyRound, ShieldCheck } from "lucide-react";
import type { Hex } from "viem";
import { confidentialTokenAbi, underlyingAbi } from "../config/abi";
import { CUSDC_ADDRESS, USDC_ADDRESS, VEILBOOKS_ADDRESS } from "../config/contracts";
import { formatUnits6, parseUnits6 } from "../lib/format";
import { MAX_UINT48 } from "../lib/types";
import { formatAmount6, useReveal } from "../hooks/useReveal";
import { useChainAction } from "../hooks/useChainAction";
import { useApp } from "../state/app";
import { Badge, Btn, Field, Note, Panel, SectionHeader, Sealed, Stat, TextInput } from "../components/ui";

export function FaucetPanel() {
  const { mode } = useApp();
  return mode === "walkthrough" ? <WalkthroughFaucet /> : <LiveFaucet />;
}

function LiveFaucet() {
  const { address, isConnected } = useAccount();
  const [mintAmount, setMintAmount] = useState("25000");
  const [shieldAmount, setShieldAmount] = useState("25000");
  const { notify } = useApp();

  const usdcBalance = useReadContract({
    address: USDC_ADDRESS,
    abi: underlyingAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: Boolean(address) },
  });

  const allowance = useReadContract({
    address: USDC_ADDRESS,
    abi: underlyingAbi,
    functionName: "allowance",
    args: address ? [address, CUSDC_ADDRESS] : undefined,
    query: { enabled: Boolean(address) },
  });

  const operator = useReadContract({
    address: CUSDC_ADDRESS,
    abi: confidentialTokenAbi,
    functionName: "isOperator",
    args: address && VEILBOOKS_ADDRESS ? [address, VEILBOOKS_ADDRESS] : undefined,
    query: { enabled: Boolean(address) && Boolean(VEILBOOKS_ADDRESS) },
  });

  const confidentialBalance = useReadContract({
    address: CUSDC_ADDRESS,
    abi: confidentialTokenAbi,
    functionName: "confidentialBalanceOf",
    args: address ? [address] : undefined,
    query: { enabled: Boolean(address) },
  });

  const reveal = useReveal(CUSDC_ADDRESS);
  const handle = confidentialBalance.data as Hex | undefined;

  const refresh = useCallback(async () => {
    await Promise.all([
      usdcBalance.refetch(),
      allowance.refetch(),
      operator.refetch(),
      confidentialBalance.refetch(),
    ]);
  }, [usdcBalance, allowance, operator, confidentialBalance]);

  const { send, pending, error } = useChainAction(refresh);

  const minted = parseUnits6(mintAmount);
  const shielded = parseUnits6(shieldAmount);

  const mint = async () => {
    if (!address || minted === null) return;
    const outcome = await send("Mint USDCMock", {
      address: USDC_ADDRESS,
      abi: underlyingAbi,
      functionName: "mint",
      args: [address, minted],
    });
    if (outcome) notify("USDCMock minted from the open test faucet.", "success");
  };

  const approve = async () => {
    if (!address || shielded === null) return;
    const outcome = await send("Approve wrapper", {
      address: USDC_ADDRESS,
      abi: underlyingAbi,
      functionName: "approve",
      args: [CUSDC_ADDRESS, shielded],
    });
    if (outcome) notify("Underlying approved for the confidential wrapper.", "success");
  };

  const wrap = async () => {
    if (!address || shielded === null) return;
    const outcome = await send("Shield into cUSDCMock", {
      address: CUSDC_ADDRESS,
      abi: confidentialTokenAbi,
      functionName: "wrap",
      args: [address, shielded],
    });
    if (outcome) notify("Shielded. The balance is now a ciphertext handle.", "success");
  };

  const enableOperator = async () => {
    if (!address || !VEILBOOKS_ADDRESS) return;
    const outcome = await send("Authorise VeilBooks as operator", {
      address: CUSDC_ADDRESS,
      abi: confidentialTokenAbi,
      functionName: "setOperator",
      args: [VEILBOOKS_ADDRESS, MAX_UINT48],
    });
    if (outcome) notify("VeilBooks can now pull payroll funding from this wallet.", "success");
  };

  const usdc = usdcBalance.data ?? 0n;
  const allowanceValue = allowance.data ?? 0n;
  const approved = shielded !== null && allowanceValue >= shielded;

  return (
    <div className="space-y-4">
      <SectionHeader
        step="tab 2"
        title="Faucet & shield"
        description="USDCMock is a public ERC-20 with an open mint. Shielding wraps it into the ERC-7984 cUSDCMock, after which the balance exists only as a ciphertext handle on chain."
        aside={<Badge tone="gold">6 decimals · rate 1:1</Badge>}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel>
          <div className="mb-3 flex items-center gap-2">
            <Coins size={14} className="text-gold-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">1 · Public faucet</h3>
          </div>
          <Field label="Mint amount (USDCMock)" hint="Public mint: amounts and recipient are visible to everyone.">
            <TextInput value={mintAmount} onChange={setMintAmount} inputMode="decimal" mono />
          </Field>
          <div className="mt-3 flex items-center justify-between gap-2">
            <Stat label="Public balance">{formatUnits6(usdc)}</Stat>
            <Btn variant="primary" onClick={mint} loading={pending === "Mint USDCMock"} disabled={!isConnected || minted === null}>
              Mint
            </Btn>
          </div>
        </Panel>

        <Panel>
          <div className="mb-3 flex items-center gap-2">
            <ArrowRightLeft size={14} className="text-gold-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">2 · Approve & wrap</h3>
          </div>
          <Field label="Shield amount" hint="Approve the wrapper, then wrap. Both approval and wrap amounts are public ERC-20 values.">
            <TextInput value={shieldAmount} onChange={setShieldAmount} inputMode="decimal" mono />
          </Field>
          <div className="mt-3 flex items-center justify-between gap-2">
            <Stat label="Allowance" hint={approved ? "sufficient" : "approve first"}>
              {formatUnits6(allowanceValue)}
            </Stat>
            <div className="flex gap-1.5">
              <Btn onClick={approve} loading={pending === "Approve wrapper"} disabled={!isConnected || shielded === null}>
                Approve
              </Btn>
              <Btn variant="primary" onClick={wrap} loading={pending === "Shield into cUSDCMock"} disabled={!isConnected || shielded === null}>
                Wrap
              </Btn>
            </div>
          </div>
        </Panel>

        <Panel>
          <div className="mb-3 flex items-center gap-2">
            <ShieldCheck size={14} className="text-teal-400" />
            <h3 className="text-[13px] font-semibold text-slate-100">3 · Confidential balance</h3>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-ledger text-[10px] uppercase tracking-[0.14em] text-slate-veil">cUSDCMock</div>
              <div className="mt-1">
                <Sealed handle={handle} state={reveal.stateFor(handle)} onReveal={() => void reveal.reveal(handle, formatAmount6)} unit="cUSDC" label="Decrypt (EIP-712)" />
              </div>
            </div>
            <Stat label="Handle">{handle ? `${handle.slice(0, 8)}…` : "—"}</Stat>
          </div>
          <Note tone="muted">
            Decryption signs an EIP-712 permit with this wallet and asks the relayer for the clear value. The handle stays on chain; the plaintext never does.
          </Note>
        </Panel>
      </div>

      <Panel>
        <div className="mb-3 flex items-center gap-2">
          <KeyRound size={14} className="text-gold-400" />
          <h3 className="text-[13px] font-semibold text-slate-100">Operator approval for payroll custody</h3>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-2xl text-[12px] leading-relaxed text-slate-veil">
            VeilBooks moves funds with <span className="font-ledger text-slate-100">confidentialTransferFrom</span>, which requires this wallet to
            authorise the contract as an ERC-7984 operator. The operator never sees your balance.
          </p>
          <div className="flex items-center gap-2">
            <Badge tone={operator.data ? "teal" : "muted"}>{operator.data ? "operator set" : "not set"}</Badge>
            <Btn
              variant="primary"
              onClick={enableOperator}
              loading={pending === "Authorise VeilBooks as operator"}
              disabled={!isConnected || !VEILBOOKS_ADDRESS}
              title={VEILBOOKS_ADDRESS ? undefined : "Set VITE_VEILBOOKS_ADDRESS to enable"}
            >
              setOperator
            </Btn>
          </div>
        </div>
      </Panel>

      {error ? <Note tone="rust">{error}</Note> : null}
      {!isConnected ? <Note tone="gold">Connect an injected wallet on BSC Testnet to sign these steps.</Note> : null}
    </div>
  );
}

function WalkthroughFaucet() {
  const { walk, dispatch } = useApp();
  const [mintAmount, setMintAmount] = useState("25000");
  const [wrapAmount, setWrapAmount] = useState("25000");
  const mintValue = parseUnits6(mintAmount);
  const wrapValue = parseUnits6(wrapAmount);

  return (
    <div className="space-y-4">
      <SectionHeader
        step="tab 1"
        title="Faucet & shield (walkthrough)"
        description="Simulated locally to show the shape of the flow: a public mint, a public approval, then a wrap that converts the balance into a ciphertext the explorer cannot read."
        aside={<Badge tone="teal">offline</Badge>}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel>
          <Field label="Mint USDCMock" hint="Public.">
            <TextInput value={mintAmount} onChange={setMintAmount} mono inputMode="decimal" />
          </Field>
          <div className="mt-3 flex items-center justify-between">
            <Stat label="USDCMock (public)">{formatUnits6(walk.underlying)}</Stat>
            <Btn variant="primary" disabled={mintValue === null || mintValue <= 0n} onClick={() => mintValue && dispatch({ type: "mintUnderlying", amount: mintValue })}>
              Mint
            </Btn>
          </div>
        </Panel>
        <Panel>
          <Field label="Wrap into cUSDCMock" hint="Requires the public balance.">
            <TextInput value={wrapAmount} onChange={setWrapAmount} mono inputMode="decimal" />
          </Field>
          <div className="mt-3 flex items-center justify-between">
            <Stat label="cUSDCMock (encrypted)">{formatUnits6(walk.wallet)}</Stat>
            <Btn variant="primary" disabled={wrapValue === null || wrapValue <= 0n} onClick={() => wrapValue && dispatch({ type: "wrap", amount: wrapValue })}>
              Wrap
            </Btn>
          </div>
        </Panel>
        <Panel tone="muted">
          <h3 className="text-[13px] font-semibold text-slate-100">What an observer sees</h3>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-relaxed text-slate-veil">
            <li>· The mint and the approval: fully public.</li>
            <li>· The wrapper call: public, but only carries the underlying amount.</li>
            <li>· Your cUSDCMock balance: a handle, not a number.</li>
          </ul>
          <Note tone="teal">Next: fund the treasury in tab 2 with this shielded balance.</Note>
        </Panel>
      </div>
    </div>
  );
}
