import { useRef, useState, type ChangeEvent } from 'react';
import { useDemo } from '../context/DemoContext';
import { explainError } from '../lib/errors';
import { loadSampleBackup } from '../services/demoScenarios';

export function RestoreKeyBackup() {
  const { accountAddress, restoreKeyBackup } = useDemo();
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const sampleBackup = accountAddress && loadSampleBackup(accountAddress);

  const restoreFrom = async (file: File) => {
    setError(null);
    try {
      await restoreKeyBackup(file);
    } catch (restoreError) {
      setError(explainError(restoreError));
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;

    await restoreFrom(file);
    input.value = '';
  };

  const handleRestore = () => {
    // The visitor never got a file for this wallet, so its own backup stands in for one
    if (sampleBackup) void restoreFrom(new File([sampleBackup], 'backup.json'));
    else fileInputRef.current?.click();
  };

  return (
    <div className="restore-backup">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(event) => void handleFileChange(event)}
      />
      <button type="button" className="b-button" onClick={handleRestore}>
        Restore from backup
      </button>
      {error && (
        <div className="b-message error" role="alert">
          <p className="b-message-title">Could not restore the key</p>
          <p className="b-small">{error}</p>
        </div>
      )}
    </div>
  );
}
