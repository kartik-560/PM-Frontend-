import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check, Search } from 'lucide-react';

export interface SoftSelectOption {
  value: string;
  label: string;
}

interface SoftSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SoftSelectOption[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  'aria-label'?: string;
}

export const SoftSelect: React.FC<SoftSelectProps> = ({
  id,
  value,
  onChange,
  options,
  placeholder = 'Select...',
  className = '',
  disabled = false,
  searchable = false,
  searchPlaceholder = 'Search...',
  'aria-label': ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [menuPos, setMenuPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    minWidth: number;
    maxHeight: number;
    alignRight: boolean;
  }>({
    top: 0,
    left: 0,
    minWidth: 160,
    maxHeight: 256,
    alignRight: false,
  });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const alignRight = rect.left > window.innerWidth * 0.65;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(120, Math.min(256, availableSpace - 14));

    setMenuPos({
      top: openUpward ? undefined : rect.bottom + 6,
      bottom: openUpward ? window.innerHeight - rect.top + 6 : undefined,
      left: alignRight ? rect.right : rect.left,
      minWidth: Math.min(Math.max(rect.width, 150), window.innerWidth - 32),
      maxHeight,
      alignRight,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current &&
        !buttonRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleScrollOrResize = () => updatePosition();

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [open, updatePosition]);

  const selected = options.find((o) => o.value === value);

  return (
    <div className={`relative inline-block ${className}`}>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => {
          if (!disabled) {
            setOpen((v) => {
              const next = !v;
              if (next) setSearchTerm('');
              return next;
            });
          }
        }}
        className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-xl bg-surface-subtle border text-xs font-semibold text-ink transition-all ${
          disabled
            ? 'border-line opacity-60 cursor-not-allowed'
            : open
            ? 'border-brand ring-2 ring-[#A8245B]/25 bg-surface-hover cursor-pointer'
            : 'border-line hover:border-[#A8245B]/45 hover:bg-surface-hover cursor-pointer'
        }`}
      >
        <span className="truncate">{selected?.label ?? placeholder}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-muted shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-accent' : ''
          }`}
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{
              position: 'fixed',
              top: menuPos.top,
              bottom: menuPos.bottom,
              left: menuPos.alignRight ? undefined : menuPos.left,
              right: menuPos.alignRight ? window.innerWidth - menuPos.left : undefined,
              minWidth: menuPos.minWidth,
              maxHeight: menuPos.maxHeight,
            }}
            className="z-[9999] w-max max-w-[calc(100vw-2rem)] crest-surface rounded-xl p-1.5 shadow-2xl border border-line overflow-y-auto animate-in fade-in zoom-in-95 duration-100"
          >
            {searchable && (
              <div className="p-1 pb-1.5 mb-1 border-b border-line sticky top-0 bg-surface z-10">
                <div className="relative">
                  <Search className="w-3 h-3 text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    placeholder={searchPlaceholder}
                    autoFocus
                    className="w-full pl-7 pr-2.5 py-1.5 rounded-lg bg-surface-subtle border border-line text-xs text-ink placeholder:text-muted focus:outline-hidden focus:border-brand"
                  />
                </div>
              </div>
            )}
            {options
              .filter(
                (opt) =>
                  !searchable ||
                  !searchTerm.trim() ||
                  opt.label.toLowerCase().includes(searchTerm.trim().toLowerCase())
              )
              .map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-accent-soft text-ink font-semibold'
                      : 'text-muted hover:text-ink hover:bg-surface-hover'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-accent shrink-0" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
};

interface SoftMultiSelectProps {
  id?: string;
  values: string[];
  onChange: (values: string[]) => void;
  options: SoftSelectOption[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  'aria-label'?: string;
}

export const SoftMultiSelect: React.FC<SoftMultiSelectProps> = ({
  id,
  values,
  onChange,
  options,
  placeholder = 'Select assignees...',
  className = '',
  disabled = false,
  searchable = true,
  searchPlaceholder = 'Search member...',
  'aria-label': ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [menuPos, setMenuPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    minWidth: number;
    maxHeight: number;
    alignRight: boolean;
  }>({
    top: 0,
    left: 0,
    minWidth: 220,
    maxHeight: 280,
    alignRight: false,
  });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const alignRight = rect.left > window.innerWidth * 0.65;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUpward = spaceBelow < 240 && spaceAbove > spaceBelow;
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(140, Math.min(280, availableSpace - 14));

    setMenuPos({
      top: openUpward ? undefined : rect.bottom + 6,
      bottom: openUpward ? window.innerHeight - rect.top + 6 : undefined,
      left: alignRight ? rect.right : rect.left,
      minWidth: Math.min(Math.max(rect.width, 220), window.innerWidth - 32),
      maxHeight,
      alignRight,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current &&
        !buttonRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleScrollOrResize = () => updatePosition();

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [open, updatePosition]);

  const selectedLabels = options
    .filter((o) => values.includes(o.value))
    .map((o) => o.label);

  const summaryText =
    selectedLabels.length === 0
      ? placeholder
      : selectedLabels.length === 1
        ? selectedLabels[0]
        : `${selectedLabels[0]} + ${selectedLabels.length - 1} more`;

  const toggleValue = (val: string) => {
    if (values.includes(val)) {
      onChange(values.filter((v) => v !== val));
    } else {
      onChange([...values, val]);
    }
  };

  const filteredOptions = options.filter(
    (opt) =>
      !searchable ||
      !searchTerm.trim() ||
      opt.label.toLowerCase().includes(searchTerm.trim().toLowerCase())
  );

  return (
    <div className={`relative inline-block w-full ${className}`}>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => {
          if (!disabled) {
            setOpen((v) => {
              const next = !v;
              if (next) setSearchTerm('');
              return next;
            });
          }
        }}
        className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-surface-subtle border text-xs font-semibold text-ink transition-all ${
          disabled
            ? 'border-line opacity-60 cursor-not-allowed'
            : open
              ? 'border-brand ring-2 ring-[#A8245B]/25 bg-surface-hover cursor-pointer'
              : 'border-line hover:border-[#A8245B]/45 hover:bg-surface-hover cursor-pointer'
        }`}
      >
        <span className={`truncate ${selectedLabels.length === 0 ? 'text-muted font-normal' : ''}`}>
          {summaryText}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-muted shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-accent' : ''
          }`}
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-multiselectable="true"
            style={{
              position: 'fixed',
              top: menuPos.top,
              bottom: menuPos.bottom,
              left: menuPos.alignRight ? undefined : menuPos.left,
              right: menuPos.alignRight ? window.innerWidth - menuPos.left : undefined,
              minWidth: menuPos.minWidth,
              maxHeight: menuPos.maxHeight,
            }}
            className="z-[9999] w-max max-w-[calc(100vw-2rem)] crest-surface rounded-xl p-1.5 shadow-2xl border border-line overflow-y-auto animate-in fade-in zoom-in-95 duration-100"
          >
            {searchable && (
              <div className="p-1 pb-1.5 mb-1 border-b border-line sticky top-0 bg-surface z-10 space-y-1.5">
                <div className="relative">
                  <Search className="w-3 h-3 text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    placeholder={searchPlaceholder}
                    autoFocus
                    className="w-full pl-7 pr-2.5 py-1.5 rounded-lg bg-surface-subtle border border-line text-xs text-ink placeholder:text-muted focus:outline-hidden focus:border-brand"
                  />
                </div>
                {options.length > 1 && (
                  <div className="flex items-center justify-between px-1 text-[10px] font-semibold">
                    <span className="text-muted">{values.length} selected</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onChange(options.map((o) => o.value))}
                        className="text-accent hover:underline cursor-pointer"
                      >
                        Select all
                      </button>
                      {values.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onChange([])}
                          className="text-muted hover:text-ink hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {filteredOptions.length === 0 ? (
              <div className="py-4 text-center text-[11px] text-muted">No matching members</div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = values.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => toggleValue(opt.value)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-accent-soft text-ink font-semibold'
                        : 'text-muted hover:text-ink hover:bg-surface-hover'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-brand border-brand text-[var(--theme-on-brand)]'
                          : 'border-line-strong bg-surface-subtle'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                    </span>
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
