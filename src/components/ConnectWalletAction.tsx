import { useDemo } from '../context/DemoContext';

interface ConnectWalletActionProps {
  label: string;
}

/** Starts the demo with a sample wallet. It never opens a real one. */
export function ConnectWalletAction({ label }: ConnectWalletActionProps) {
  const { startDemo } = useDemo();

  return (
    <button type="button" className="b-button" onClick={() => startDemo()}>
      {label}
    </button>
  );
}
