import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyToClipboard } from '../utils/clipboard';
import { cn } from '../utils/cn';

interface CopyButtonProps {
  value: string;
  label: string;
  onCopied?: (label: string, value: string) => void;
  className?: string;
  iconClassName?: string;
  title?: string;
}

export const CopyButton: React.FC<CopyButtonProps> = ({
  value,
  label,
  onCopied,
  className,
  iconClassName = 'w-3 h-3',
  title,
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopied(true);
      onCopied?.(label, value);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1400);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={`Copiar ${label}: ${value}`}
      title={title ?? `Copiar ${label} (${value})`}
      className={cn(
        'inline-flex items-center justify-center rounded-md transition-all shrink-0',
        copied
          ? 'bg-emerald-600 text-white shadow-xs scale-105'
          : 'text-slate-400 hover:text-slate-800 hover:bg-slate-900/8 dark:text-slate-500 dark:hover:text-slate-100 dark:hover:bg-white/10 active:scale-95',
        className
      )}
    >
      {copied ? <Check className={iconClassName} strokeWidth={2.6} /> : <Copy className={iconClassName} />}
    </button>
  );
};
