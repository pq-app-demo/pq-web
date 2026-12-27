import type { SigningPhase, TransferRecord } from '../lib/types';

type KeyState = 'waiting' | 'signing' | 'signed' | 'accepted';

const STATE_TEXT: Record<KeyState, string> = {
  waiting: 'Not signed',
  signing: 'Signing now…',
  signed: 'Signed',
  accepted: 'Accepted',
};

interface TransferSignaturesProps {
  isSubmitting: boolean;
  signingPhase: SigningPhase;
  /** The sent transfer, once there is one. */
  result: TransferRecord | null;
}

/** One signature line for each of the two keys a transfer needs. */
export function TransferSignatures({
  isSubmitting,
  signingPhase,
  result,
}: TransferSignaturesProps) {
  const { mldsa, ecdsa } = readKeyStates(signingPhase, isSubmitting, result);

  return (
    <section className="transfer-side" aria-labelledby="signatures-title">
      <h2 id="signatures-title" className="b-subhead">
        {result ? 'Signed by both keys' : 'Both keys sign this transfer'}
      </h2>

      <div className="signature-lines">
        <SignatureLine
          state={mldsa}
          text={STATE_TEXT[mldsa]}
          name="ML-DSA-65"
          place="Post-quantum key in this browser"
        />
        <SignatureLine
          state={ecdsa}
          text={ecdsa === 'signing' ? 'Sign in your wallet' : STATE_TEXT[ecdsa]}
          name="ECDSA"
          place="Key in your wallet"
        />
      </div>
    </section>
  );
}

interface SignatureLineProps {
  state: KeyState;
  text: string;
  name: string;
  place: string;
}

function SignatureLine({ state, text, name, place }: SignatureLineProps) {
  const isSigned = state === 'signed' || state === 'accepted';

  return (
    <div>
      <p className={`signature-line ${state === 'waiting' ? '' : 'is-active'}`}>
        <span className={`b-state ${isSigned ? 'new' : ''}`}>{text}</span>
      </p>
      <div className="signature-owner">
        <p className="b-label">{name}</p>
        <p className="b-small">{place}</p>
      </div>
    </div>
  );
}

function readKeyStates(
  phase: SigningPhase,
  isSubmitting: boolean,
  result: TransferRecord | null,
): { mldsa: KeyState; ecdsa: KeyState } {
  if (result?.status === 'Executed') return { mldsa: 'accepted', ecdsa: 'accepted' };
  if (result) return { mldsa: 'signed', ecdsa: 'signed' };
  if (!isSubmitting || phase === 'preparing') return { mldsa: 'waiting', ecdsa: 'waiting' };
  if (phase === 'mldsa_signing') return { mldsa: 'signing', ecdsa: 'waiting' };
  if (phase === 'ecdsa_signing') return { mldsa: 'signed', ecdsa: 'signing' };
  return { mldsa: 'signed', ecdsa: 'signed' };
}
