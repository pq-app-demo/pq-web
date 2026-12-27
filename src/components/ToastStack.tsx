import { X } from 'lucide-react';
import { useDemo } from '../context/DemoContext';

export function ToastStack() {
  const { toasts, dismissToast } = useDemo();

  if (toasts.length === 0) return null;

  return (
    <div className="toast-stack" role="region" aria-label="Notifications" aria-live="polite">
      {toasts.map((toast) => {
        const messageTone =
          toast.tone === 'danger' || toast.tone === 'warning'
            ? 'error'
            : toast.tone === 'success'
              ? 'new'
              : '';

        return (
          <div key={toast.id} className="toast-item">
            <div className={`b-message ${messageTone}`}>
              <p className="b-message-title">{toast.title}</p>
              {toast.description && <p className="b-small">{toast.description}</p>}
            </div>
            <button
              type="button"
              className="toast-dismiss"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
