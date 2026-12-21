'use client';

import { ElapsedTime, type WorkflowTiming } from '@/components/elapsed-time';
import { useI18n } from '@/lib/i18n';
import { Check, Loader2, Copy, AlertCircle } from 'lucide-react';
import * as React from 'react';

type State = {
    original: string;
    refined: string;
    status: 'idle' | 'refining' | 'preview' | 'sending' | 'completed' | 'error';
};
export function WorkflowPanel({
    state,
    refinerEnabled,
    imageModel,
    textModel,
    timing
}: {
    timing: WorkflowTiming | null;
    state: State;
    refinerEnabled: boolean;
    imageModel: string;
    textModel: string;
}) {
    const { t } = useI18n();
    const [copied, setCopied] = React.useState(false);
    const [copyError, setCopyError] = React.useState(false);
    if (state.status === 'idle') return null;
    const error = state.status === 'error';
    const finished = state.status === 'completed';
    const refining = state.status === 'refining' || (error && !timing?.image);
    const status = error
        ? refining
            ? t('整理失败', 'Refinement failed')
            : t('图片请求失败', 'Image request failed')
        : finished
          ? t('已完成', 'Completed')
          : refining
            ? t('正在整理提示词', 'Refining prompt')
            : t('正在生成图片', 'Generating images');
    return (
        <section
            aria-label={t('工作链', 'Workflow')}
            className='rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3 text-xs text-zinc-300'>
            <div className='flex flex-wrap items-center gap-x-5 gap-y-2'>
                <span className='inline-flex items-center gap-2 font-medium text-white' role='status'>
                    {error ? (
                        <AlertCircle size={16} className='text-red-300' />
                    ) : finished ? (
                        <Check size={16} className='text-sky-300' />
                    ) : (
                        <Loader2 size={16} className='animate-spin text-sky-300' />
                    )}
                    {status}
                </span>
                <span className='break-all'>
                    {refinerEnabled ? textModel + ' → ' : ''}
                    {imageModel}
                </span>
                {timing?.refinement && (
                    <span>
                        {t('整理：', 'Refine: ')}
                        <ElapsedTime span={timing.refinement} />
                    </span>
                )}
                {timing?.image && (
                    <span>
                        {t('图片请求：', 'Image: ')}
                        <ElapsedTime span={timing.image} />
                    </span>
                )}
                {timing && (
                    <span>
                        {t('总用时：', 'Total: ')}
                        <ElapsedTime span={timing.total} />
                    </span>
                )}
            </div>
            {state.refined && (
                <details className='mt-2' key={timing?.total.start}>
                    <summary className='cursor-pointer text-sky-200'>
                        {t('查看最终提示词', 'View final prompt')}
                    </summary>
                    <div className='mt-2 overflow-hidden rounded-xl border border-white/10 bg-black/25'>
                        <div className='flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3'>
                            <div>
                                <h2 className='min-w-0 text-sm font-medium'>
                                    {t('最终提示词 · 实际发送内容', 'Final prompt · sent to the image model')}
                                </h2>
                                <p className='mt-1 text-xs break-all text-zinc-400'>
                                    {refinerEnabled && textModel ? textModel + ' → ' : ''}
                                    {imageModel}
                                </p>
                            </div>
                            <button
                                type='button'
                                className='flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-white/60 hover:bg-white/10'
                                onClick={async () => {
                                    try {
                                        await navigator.clipboard.writeText(state.refined);
                                        setCopied(true);
                                        window.setTimeout(() => setCopied(false), 1500);
                                        setCopyError(false);
                                    } catch {
                                        setCopyError(true);
                                    }
                                }}>
                                <Copy size={13} />
                                {copied ? t('已复制', 'Copied') : t('复制', 'Copy')}
                            </button>
                        </div>
                        <pre className='max-h-64 overflow-y-auto p-4 font-sans text-sm leading-7 break-words whitespace-pre-wrap text-white/80'>
                            {state.refined}
                        </pre>
                        {copyError && (
                            <p role='alert' className='px-4 pb-3 text-xs text-amber-300'>
                                {t(
                                    '复制失败，请手动选中提示词复制。',
                                    'Copy failed. Select the prompt and copy it manually.'
                                )}
                            </p>
                        )}
                    </div>
                </details>
            )}
        </section>
    );
}
