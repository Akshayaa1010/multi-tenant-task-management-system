import { createContext, useCallback, useContext, useRef, useState } from 'react';

/**
 * In-app replacements for window.alert / window.confirm.
 *
 *   const toast = useToast();
 *   toast.success('Saved');  toast.error('Something went wrong');
 *
 *   const confirm = useConfirm();
 *   if (await confirm({ title: 'Delete task?', confirmLabel: 'Delete', danger: true })) { ... }
 */
const FeedbackContext = createContext(null);

const TOAST_MS = 4000;
const ICONS = { success: '✓', error: '⚠', info: 'ℹ' };

export const FeedbackProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const nextId = useRef(0);

  const dismiss = useCallback((id) => setToasts(ts => ts.filter(t => t.id !== id)), []);

  const show = useCallback((type, message) => {
    const id = ++nextId.current;
    setToasts(ts => [...ts, { id, type, message }]);
    setTimeout(() => dismiss(id), TOAST_MS);
  }, [dismiss]);

  // Stable object so components can safely list it in hook dependencies
  const toast = useRef(null);
  toast.current ??= {
    success: (m) => show('success', m),
    error: (m) => show('error', m),
    info: (m) => show('info', m),
  };

  const confirm = useCallback((options) => new Promise((resolve) => {
    setDialog({ ...options, resolve });
  }), []);

  const closeDialog = (result) => {
    dialog.resolve(result);
    setDialog(null);
  };

  return (
    <FeedbackContext.Provider value={{ toast: toast.current, confirm }}>
      {children}

      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map(t => (
          <div key={t.id} className={`toast toast-${t.type}`}>
            <span aria-hidden="true">{ICONS[t.type]}</span>
            <span>{t.message}</span>
            <button className="toast-close" onClick={() => dismiss(t.id)} aria-label="Dismiss">×</button>
          </div>
        ))}
      </div>

      {dialog && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
          <div className="modal-card narrow">
            <h2 id="confirm-title" className="modal-title" style={{ marginBottom: 8 }}>{dialog.title}</h2>
            {dialog.message && <p className="soft">{dialog.message}</p>}
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => closeDialog(false)} autoFocus>
                {dialog.cancelLabel || 'Cancel'}
              </button>
              <button className={`btn ${dialog.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => closeDialog(true)}>
                {dialog.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </FeedbackContext.Provider>
  );
};

function useFeedback() {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error('useToast/useConfirm must be used within a FeedbackProvider');
  return ctx;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useToast = () => useFeedback().toast;
// eslint-disable-next-line react-refresh/only-export-components
export const useConfirm = () => useFeedback().confirm;

/** Pulls the API's error message out of an axios error. */
// eslint-disable-next-line react-refresh/only-export-components
export const apiError = (err, fallback) => {
  if (err?.response?.data?.error) return err.response.data.error;
  if (err && !err.response) return 'The server is unreachable. Please make sure it is running.';
  return fallback;
};
