'use client';

import { Textarea } from '@/components/ui/textarea';
import { useI18n } from '@/lib/i18n';
import { Check, ChevronsUpDown, Search, X } from 'lucide-react';
import * as React from 'react';

type PickerProps = {
    id: string;
    model: string;
    options: string[];
    onSelect: (model: string) => void;
    disabled: boolean;
};

/** A searchable, selection-only combobox. A typed query is never submitted as a model ID. */
export function ImageModelPicker({ id, model, options, onSelect, disabled }: PickerProps) {
    const { t } = useI18n();
    const host = React.useRef<HTMLDivElement>(null);
    const trigger = React.useRef<HTMLButtonElement>(null);
    const input = React.useRef<HTMLInputElement>(null);
    const [open, setOpen] = React.useState(false);
    const [query, setQuery] = React.useState('');
    const [highlight, setHighlight] = React.useState(0);
    const filtered = options.filter((item) => item.toLowerCase().includes(query.trim().toLowerCase()));
    const active = Math.min(highlight, filtered.length - 1);
    const listId = id + '-options';
    const label = t('图片模型', 'Image model');
    const choose = (item: string) => {
        if (!disabled && options.includes(item)) onSelect(item);
        setOpen(false);
        trigger.current?.focus();
    };
    React.useEffect(() => {
        if (!open) return;
        input.current?.focus({ preventScroll: true });
        const close = (e: PointerEvent) => {
            if (!host.current?.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('pointerdown', close);
        return () => document.removeEventListener('pointerdown', close);
    }, [open]);
    React.useEffect(() => {
        if (open) document.getElementById(listId + '-' + active)?.scrollIntoView({ block: 'nearest' });
    }, [open, listId, active, query]);
    return (
        <div
            ref={host}
            className='relative min-w-0 flex-1'
            onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
            }}>
            <button
                id={id}
                ref={trigger}
                type='button'
                disabled={disabled || !options.length}
                className='flex h-11 w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-white/20 bg-white/5 px-3 text-sm text-white hover:border-white/40 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-60'
                aria-haspopup='listbox'
                aria-expanded={open}
                aria-controls={open ? listId : undefined}
                onClick={() => {
                    setQuery('');
                    setHighlight(Math.max(0, options.indexOf(model)));
                    setOpen(!open);
                }}>
                <span className='truncate'>
                    {options.includes(model) ? model : options.length ? t('选择模型') : t('未获取到 API 模型')}
                </span>
                <ChevronsUpDown className='size-4 shrink-0 text-white/60' />
            </button>
            {open && !disabled && (
                <div className='absolute top-full z-30 mt-1 w-full overflow-hidden rounded-xl border border-white/20 bg-[#17191e] shadow-xl'>
                    <div className='flex items-center gap-2 border-b border-white/10 px-3'>
                        <Search className='size-4 shrink-0 text-white/60' />
                        <input
                            ref={input}
                            role='combobox'
                            autoComplete='off'
                            aria-autocomplete='list'
                            aria-expanded='true'
                            aria-controls={listId}
                            aria-activedescendant={active >= 0 ? listId + '-' + active : undefined}
                            aria-label={t('搜索图片模型', 'Search image models')}
                            placeholder={t('搜索模型…', 'Search models…')}
                            className='h-11 min-w-0 flex-1 text-sm text-white outline-none placeholder:text-white/60'
                            value={query}
                            onChange={(event) => {
                                setQuery(event.target.value);
                                setHighlight(0);
                            }}
                            onKeyDown={(event) => {
                                if (event.nativeEvent.isComposing) return;
                                if (event.key === 'Escape') {
                                    setOpen(false);
                                    trigger.current?.focus();
                                } else if (event.key === 'Enter') {
                                    if (filtered[active]) choose(filtered[active]);
                                } else if (event.key === 'ArrowDown')
                                    setHighlight(active + 1 < filtered.length ? active + 1 : 0);
                                else if (event.key === 'ArrowUp')
                                    setHighlight(active > 0 ? active - 1 : Math.max(0, filtered.length - 1));
                                else return;
                                event.preventDefault();
                            }}
                        />
                        <span className='text-xs text-white/60'>{filtered.length}</span>
                    </div>
                    <div
                        id={listId}
                        role='listbox'
                        aria-label={label}
                        className='max-h-48 overflow-y-auto overscroll-contain p-1'>
                        {filtered.map((item, index) => (
                            <button
                                type='button'
                                key={item}
                                id={listId + '-' + index}
                                role='option'
                                tabIndex={-1}
                                aria-selected={model === item}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => choose(item)}
                                className={
                                    'flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-sm break-all hover:bg-white/10 ' +
                                    (active === index ? 'bg-sky-300/15 text-sky-100' : 'text-white/80')
                                }>
                                {item}
                                {item === model && <Check className='size-4 shrink-0 text-sky-300' />}
                            </button>
                        ))}
                    </div>
                    {!filtered.length && (
                        <p role='status' className='px-3 pb-3 text-sm text-white/70'>
                            {t('未找到匹配的模型', 'No matching models')}
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}

export function PromptField({
    id,
    value,
    onChange,
    disabled,
    placeholder
}: {
    id: string;
    value: string;
    onChange: (value: string) => void;
    disabled: boolean;
    placeholder: string;
}) {
    const { t } = useI18n();
    const input = React.useRef<HTMLTextAreaElement>(null);
    return (
        <div className='space-y-2'>
            <div className='flex items-center justify-between gap-2'>
                <label htmlFor={id} className='text-sm font-medium'>
                    {t('提示词')}
                </label>
                <div className='flex items-center gap-2 text-xs text-white/65'>
                    <span className='hidden sm:block'>{t('Ctrl / ⌘ + Enter 提交', 'Ctrl / ⌘ + Enter to submit')}</span>
                    {value && (
                        <button
                            type='button'
                            disabled={disabled}
                            aria-label={t('清空提示词', 'Clear prompt')}
                            onClick={() => {
                                onChange('');
                                input.current?.focus();
                            }}
                            className='rounded p-1 hover:bg-white/10 hover:text-white'>
                            <X size={15} />
                        </button>
                    )}
                </div>
            </div>
            <Textarea
                ref={input}
                id={id}
                placeholder={placeholder}
                value={value}
                required
                disabled={disabled}
                onChange={(event) => onChange(event.target.value)}
                onKeyDown={(event) => {
                    if (
                        event.key !== 'Enter' ||
                        !(event.metaKey || event.ctrlKey) ||
                        event.nativeEvent.isComposing ||
                        event.repeat
                    )
                        return;
                    event.preventDefault();
                    event.currentTarget.form?.querySelector<HTMLButtonElement>('button[type=submit]')?.click();
                }}
                className='max-h-64 min-h-28 resize-y rounded-xl border-white/20 bg-white/[.04] p-3 leading-relaxed text-white placeholder:text-white/55 focus-visible:border-sky-300/60 focus-visible:ring-sky-300/15'
            />
        </div>
    );
}
