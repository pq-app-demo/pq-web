import { useDemo } from '../context/DemoContext';
import { ConnectWalletAction } from './ConnectWalletAction';

const HOW_STEPS = [
  {
    title: 'Check',
    text: 'We count the transactions your wallet has sent on testnet. After even one, its public key is on chain.',
    active: true,
  },
  {
    title: 'Move',
    text: 'You create a post-quantum key (ML-DSA-65) in this browser and a smart account that uses it. Then your testnet assets move in.',
    active: false,
  },
  {
    title: 'Send',
    text: 'Every transfer from the smart account needs two signatures: one from your wallet key and one from your post-quantum key.',
    active: false,
  },
];

const PLAIN_ANSWERS = [
  {
    question: 'Why does one transaction expose my wallet?',
    answer:
      'Your public key stays hidden until you send your first transaction. After that, a large enough quantum computer could use it to work out your private key.',
  },
  {
    question: 'Why do I have to move to a new account?',
    answer:
      'Ordinary wallets cannot change their signing key today. So your assets move to a smart account, which has a new address and a new key.',
  },
  {
    question: 'Do you ever hold my keys?',
    answer:
      'No. Your post-quantum key is created in your browser and is never sent to us. It uses ML-DSA, a NIST standard designed to resist quantum attacks. We supply the software and never sign for you.',
  },
];

/** Home view: calm editorial introduction to the BSC Testnet post-quantum wallet demo. */
export function ThreatSection() {
  const { isConnected, isUpgraded, setActiveTab } = useDemo();

  return (
    <>
      <section className="hero-section" aria-labelledby="threat-title">
        <div className="hero-copy">
          <h1 id="threat-title" className="b-display">
            Your wallet key
            <br />
            may be exposed
          </h1>

          <p className="b-lead">
            Once a wallet sends a transaction, its public key is on chain. A large enough quantum
            computer could use it to work out the private key. Check your wallet, then try a
            post-quantum smart account.
          </p>

          <div className="action-row">
            {isConnected ? (
              <button
                type="button"
                className="b-button"
                onClick={() => setActiveTab('upgrade')}
              >
                {isUpgraded ? 'View my account' : 'Check my wallet'}
              </button>
            ) : (
              <ConnectWalletAction label="Check my wallet" />
            )}
            <a className="b-button second" href="#how-it-works">
              See how it works
            </a>
          </div>

          <p className="b-small">
            Simulated demo. The check only reads public data, and you sign nothing.
          </p>
        </div>

        <div className="hero-art">
          <img
            src="/dots-symbol-transparent.svg"
            alt=""
            width={520}
            height={520}
            className="hero-dots"
          />
        </div>
      </section>

      <section id="how-it-works" className="page-section" aria-labelledby="how-title">
        <div className="section-header">
          <h2 id="how-title" className="b-h1">
            See if your wallet is exposed.
            <br />
            Then move to a new account.
          </h2>
        </div>

        <div className="how-steps">
          {HOW_STEPS.map(({ title, text, active }) => (
            <div key={title} className={`b-step ${active ? 'active' : ''}`}>
              <h3 className="b-h3">{title}</h3>
              <p className="b-body">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="page-section" aria-labelledby="answers-title">
        <div className="section-header">
          <h2 id="answers-title" className="b-h1">
            Plain answers
          </h2>
        </div>

        <div className="qa-list">
          {PLAIN_ANSWERS.map(({ question, answer }) => (
            <div key={question} className="qa-row">
              <h3 className="b-h4">{question}</h3>
              <p className="b-body">{answer}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
