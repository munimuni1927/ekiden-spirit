import { useRef, type KeyboardEvent } from 'react';

export interface TabOption<T extends string> {
  id: T;
  label: string;
}

interface TabsProps<T extends string> {
  options: TabOption<T>[];
  value: T;
  onChange(id: T): void;
  label: string;
  /** 中継パネル上（観戦画面）の配色 */
  onPanel?: boolean;
  className?: string;
}

/** タブ（セグメント）。切り替えは色だけ */
export function Tabs<T extends string>({ options, value, onChange, label, onPanel = false, className = '' }: TabsProps<T>) {
  const ref = useRef<HTMLDivElement>(null);
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = options.findIndex((o) => o.id === value);
    const n = (i + (e.key === 'ArrowRight' ? 1 : -1) + options.length) % options.length;
    onChange(options[n].id);
    window.requestAnimationFrame(() => ref.current?.querySelectorAll<HTMLElement>('[role=tab]')[n]?.focus());
  };
  return (
    <div ref={ref} className={`tabs ${onPanel ? 'tabs--panel' : ''} ${className}`} role="tablist" aria-label={label} onKeyDown={onKey}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={o.id === value}
          tabIndex={o.id === value ? 0 : -1}
          className="tabs__tab"
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
