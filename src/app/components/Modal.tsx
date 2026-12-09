import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cssMs } from '../lib/motion';
import { IconClose } from './Icons';
import { IconButton } from './Button';

interface ModalProps {
  open: boolean;
  onClose(): void;
  title: string;
  children: ReactNode;
  /** 下部のボタン（主ボタンが下） */
  actions?: ReactNode;
  /** 確認モーダルは暗幕タップで閉じない */
  confirm?: boolean;
}

const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** スマホは下から出るシート、PC は中央。開いたらフォーカスを中へ、閉じたら元のボタンへ戻す */
export function Modal({ open, onClose, title, children, actions, confirm = false }: ModalProps) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      returnTo.current = document.activeElement as HTMLElement | null;
      setMounted(true);
      setClosing(false);
      return;
    }
    if (!mounted) return;
    setClosing(true);
    const id = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
      returnTo.current?.focus?.();
    }, cssMs('--dur-fast') + 20);
    return () => window.clearTimeout(id);
  }, [open, mounted]);

  useEffect(() => {
    if (!open || !mounted) return;
    const first = dialogRef.current?.querySelector<HTMLElement>('.modal__actions .btn, .modal__close') ?? dialogRef.current;
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === 'Tab' && dialogRef.current) {
        const list = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (list.length === 0) return;
        const a = list[0];
        const z = list[list.length - 1];
        if (e.shiftKey && document.activeElement === a) {
          e.preventDefault();
          z.focus();
        } else if (!e.shiftKey && document.activeElement === z) {
          e.preventDefault();
          a.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, mounted, onClose]);

  if (!mounted) return null;
  return createPortal(
    <div className={`modal-backdrop ${closing ? 'is-closing' : ''}`} onClick={() => !confirm && onClose()}>
      <div
        ref={dialogRef}
        className="modal"
        role={confirm ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal__head">
          <h2 className="band-title">{title}</h2>
          <IconButton label="閉じる" className="modal__close" onClick={onClose}>
            <IconClose />
          </IconButton>
        </div>
        <div className="modal__body">{children}</div>
        {actions && <div className="modal__actions">{actions}</div>}
      </div>
    </div>,
    document.body,
  );
}
