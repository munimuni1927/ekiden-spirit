import { useEffect } from 'react';
import { useGame } from '../store/gameStore';

/** トースト。2.4 秒（実績は 3.2 秒）で消える。同時に出すのは1つ。実績の達成は画面の上に、ほかは画面の下に出す */
export function ToastHost({ aboveControls }: { aboveControls: boolean }) {
  const toast = useGame((s) => s.toast);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => useGame.setState((s) => (s.toast?.id === toast.id ? { toast: null } : s)), toast.kind === 'ach' ? 3200 : 2400);
    return () => window.clearTimeout(id);
  }, [toast]);
  const ach = toast?.kind === 'ach';
  return (
    <div className={`toast-host ${ach ? 'toast-host--top' : aboveControls ? 'toast-host--controls' : ''}`} role="status" aria-live="polite">
      {toast && (
        <div key={toast.id} className={`toast ${ach ? 'toast--ach' : ''}`}>
          {ach && (
            <span className="toast__medal" aria-hidden="true">
              ★
            </span>
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
