'use client';

import { ElapsedTime } from '@/components/elapsed-time';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Loader2, Send, Grid, Download, Image as ImageIcon, ZoomIn } from 'lucide-react';
import Image from 'next/image';
import * as React from 'react';

type ImageInfo = {
    path: string;
    filename: string;
};

type ImageOutputProps = {
    imageBatch: ImageInfo[] | null;
    viewMode: 'grid' | number;
    onViewChange: (view: 'grid' | number) => void;
    altText?: string;
    isLoading: boolean;
    loadingStartTime: number | null;
    onSendToEdit: (filename: string) => void;
    currentMode: 'generate' | 'edit';
    baseImagePreviewUrl: string | null;
    streamingPreviewImages?: Map<number, string>;
};

export function ImageOutput({
    imageBatch,
    viewMode,
    onViewChange,
    altText,
    isLoading,
    loadingStartTime,
    onSendToEdit,
    currentMode,
    baseImagePreviewUrl,
    streamingPreviewImages
}: ImageOutputProps) {
    const { t } = useI18n();
    const selected = !isLoading && typeof viewMode === 'number' ? imageBatch?.[viewMode] : null;
    const preview = streamingPreviewImages?.get(0);
    const source = preview || (currentMode === 'edit' ? baseImagePreviewUrl : null);
    const label = altText || t('生成结果', 'Results');
    const [broken, setBroken] = React.useState('');
    const action =
        'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/15 px-3 text-sm text-white/90 transition-colors hover:bg-white/10';
    return (
        <section
            aria-label={label}
            className='flex min-h-0 flex-1 flex-col gap-3 overflow-hidden rounded-2xl border border-white/15 bg-[#101114] p-4 text-white'>
            <div className='flex items-center justify-between gap-3'>
                <h2 className='flex items-center gap-2 text-sm font-medium'>
                    <ImageIcon size={17} className='text-sky-200' />
                    {label}
                </h2>
                {isLoading ? (
                    <div role='status' className='flex items-center gap-2 text-xs text-sky-200'>
                        <Loader2 size={14} className='animate-spin' />
                        {preview ? t('实时预览', 'Live preview') : t('处理中', 'Working')}
                        {loadingStartTime !== null && <ElapsedTime span={{ start: loadingStartTime }} />}
                    </div>
                ) : (
                    imageBatch &&
                    imageBatch.length > 1 && (
                        <span className='text-xs text-zinc-300 tabular-nums'>
                            {typeof viewMode === 'number' ? viewMode + 1 + ' / ' : ''}
                            {imageBatch.length}
                            {viewMode === 'grid' && t(' 张', ' images')}
                        </span>
                    )
                )}
            </div>
            <div
                className={cn(
                    'relative flex min-h-0 w-full items-center justify-center overflow-hidden rounded-xl bg-[#090a0c] lg:h-auto lg:flex-1',
                    imageBatch || isLoading || source ? 'h-[min(68vh,105vw)]' : 'h-40'
                )}>
                {isLoading || !imageBatch?.length ? (
                    source ? (
                        <Image
                            src={source}
                            alt={preview ? t('实时预览', 'Live preview') : t('首张参考图', 'First reference')}
                            unoptimized
                            fill
                            className={cn('object-contain', !preview && isLoading && 'opacity-40')}
                        />
                    ) : (
                        <div className='flex flex-col items-center gap-3 px-4 text-center text-sm text-zinc-400'>
                            {isLoading ? (
                                <Loader2 className='animate-spin text-sky-200' size={28} />
                            ) : (
                                <ImageIcon size={36} strokeWidth={1.2} />
                            )}
                            <p>
                                {isLoading
                                    ? t('正在等待结果…', 'Waiting for results…')
                                    : t('生成的图片会显示在这里。', 'Your images will appear here.')}
                            </p>
                        </div>
                    )
                ) : selected ? (
                    broken === selected.path ? (
                        <p role='alert' className='text-sm text-amber-200'>
                            {t('找不到原图，请检查图片存储。', 'Image unavailable. Check image storage.')}
                        </p>
                    ) : (
                        <Dialog>
                            <DialogTrigger asChild>
                                <button
                                    type='button'
                                    className='group relative h-full w-full cursor-zoom-in'
                                    aria-label={t('放大查看', 'Enlarge image')}>
                                    <Image
                                        src={selected.path}
                                        alt={label}
                                        unoptimized
                                        fill
                                        className='object-contain'
                                        onError={() => setBroken(selected.path)}
                                    />
                                    <ZoomIn
                                        className='absolute right-3 bottom-3 rounded-lg bg-black/70 p-1.5 text-white'
                                        size={32}
                                    />
                                </button>
                            </DialogTrigger>
                            <DialogContent className='w-[96vw] border-white/10 bg-[#101114] p-3 pt-12 text-white sm:max-w-[95vw]'>
                                <DialogTitle className='sr-only'>{label}</DialogTitle>
                                <DialogDescription className='sr-only'>{selected.filename}</DialogDescription>
                                <div className='relative h-[78vh]'>
                                    <Image
                                        src={selected.path}
                                        alt={label}
                                        unoptimized
                                        fill
                                        className='object-contain'
                                    />
                                </div>
                            </DialogContent>
                        </Dialog>
                    )
                ) : (
                    <div
                        className={cn(
                            'grid max-h-full w-full gap-2 overflow-y-auto p-2',
                            imageBatch.length <= 4 ? 'grid-cols-2' : 'grid-cols-3'
                        )}>
                        {imageBatch.map((image, i) => (
                            <button
                                key={image.filename}
                                type='button'
                                onClick={() => onViewChange(i)}
                                aria-label={t('查看图片 ', 'View image ') + (i + 1)}
                                className='relative aspect-square overflow-hidden rounded-lg border border-white/10 hover:border-sky-300'>
                                <Image src={image.path} alt='' unoptimized fill className='object-contain' />
                            </button>
                        ))}
                    </div>
                )}
            </div>
            {!isLoading && imageBatch && imageBatch.length > 1 && (
                <div className='flex shrink-0 items-center gap-2 overflow-x-auto py-1'>
                    <button
                        type='button'
                        aria-label={t('切换网格视图', 'Grid view')}
                        aria-pressed={viewMode === 'grid'}
                        onClick={() => onViewChange('grid')}
                        className='rounded-lg p-2.5 hover:bg-white/10 aria-pressed:bg-white/15'>
                        <Grid size={18} />
                    </button>
                    {imageBatch.map((img, i) => (
                        <button
                            key={img.filename}
                            type='button'
                            onClick={() => onViewChange(i)}
                            aria-pressed={viewMode === i}
                            aria-label={t('选择图片 ', 'Select image ') + (i + 1)}
                            className='relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border-2 border-transparent opacity-70 hover:opacity-100 aria-pressed:border-sky-300 aria-pressed:opacity-100'>
                            <Image src={img.path} alt='' fill unoptimized className='object-cover' />
                        </button>
                    ))}
                </div>
            )}
            {selected && broken !== selected.path && (
                <div className='flex shrink-0 flex-wrap justify-end gap-2'>
                    <a className={action} href={selected.path} download={selected.filename}>
                        <Download size={16} />
                        {t('下载原图', 'Download')}
                    </a>
                    <button
                        type='button'
                        className={cn(action, 'border-transparent bg-sky-300 font-medium text-black hover:bg-sky-200')}
                        onClick={() => onSendToEdit(selected.filename)}>
                        <Send size={16} />
                        {t('继续编辑', 'Edit image')}
                    </button>
                </div>
            )}
        </section>
    );
}
