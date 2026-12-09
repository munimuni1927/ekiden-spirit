import { useEffect } from 'react';
import { useGame } from '../store/gameStore';

/** 画面下のトースト。2.4 秒で消える。同時に出すのは1つ */
export function ToastHost({ aboveControls }: { aboveControls: boolean }) {
  const toast = useGame((s) => s.toast);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => useGame.setState((s) => (s.toast?.id === toast.id ? { toast: null } : s)), 2400);
    return () => window.clearTimeout(id);
  }, [toast]);
  return (
    <div className={`toast-host ${aboveControls ? 'toast-host--controls' : ''}`} role="status" aria-live="polite">
      {toast && (
        <div key={toast.id} className="toast">
          {toast.message}
        </div>
      )}
    </div>
  );
}
