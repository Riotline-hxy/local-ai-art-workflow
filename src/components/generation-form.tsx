'use client';

import { ImageModelPicker, PromptField } from '@/components/image-controls';
import { ModeToggle } from '@/components/mode-toggle';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Slider } from '@/components/ui/slider';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useI18n } from '@/lib/i18n';
import type { ImageCapabilities } from '@/lib/image-protocol';
import { getPresetTooltip, validateGptImage2Size } from '@/lib/size-utils';
import type { SizePreset } from '@/lib/size-utils';
import {
    Square,
    RectangleHorizontal,
    RectangleVertical,
    Sparkles,
    Eraser,
    ShieldCheck,
    ShieldAlert,
    FileImage,
    Tally1,
    Tally2,
    Tally3,
    Loader2,
    BrickWall,
    Lock,
    LockOpen,
    HelpCircle,
    SquareDashed
} from 'lucide-react';
import * as React from 'react';

export type GenerationFormData = {
    prompt: string;
    n: number;
    size: SizePreset;
    customWidth: number;
    customHeight: number;
    quality: 'low' | 'medium' | 'high' | 'auto';
    output_format: 'png' | 'jpeg' | 'webp';
    output_compression?: number;
    background: 'transparent' | 'opaque' | 'auto';
    moderation: 'low' | 'auto';
    model: string;
};

type GenerationFormProps = {
    caps: ImageCapabilities;
    onSubmit: (data: GenerationFormData) => void;
    isLoading: boolean;
    currentMode: 'generate' | 'edit';
    onModeChange: (mode: 'generate' | 'edit') => void;
    isPasswordRequiredByBackend: boolean | null;
    clientPasswordHash: string | null;
    onOpenPasswordDialog: () => void;
    model: GenerationFormData['model'];
    availableModels?: string[];
    setModel: React.Dispatch<React.SetStateAction<GenerationFormData['model']>>;
    prompt: string;
    setPrompt: React.Dispatch<React.SetStateAction<string>>;
    n: number[];
    setN: React.Dispatch<React.SetStateAction<number[]>>;
    size: GenerationFormData['size'];
    setSize: React.Dispatch<React.SetStateAction<GenerationFormData['size']>>;
    customWidth: number;
    setCustomWidth: React.Dispatch<React.SetStateAction<number>>;
    customHeight: number;
    setCustomHeight: React.Dispatch<React.SetStateAction<number>>;
    quality: GenerationFormData['quality'];
    setQuality: React.Dispatch<React.SetStateAction<GenerationFormData['quality']>>;
    outputFormat: GenerationFormData['output_format'];
    setOutputFormat: React.Dispatch<React.SetStateAction<GenerationFormData['output_format']>>;
    compression: number[];
    setCompression: React.Dispatch<React.SetStateAction<number[]>>;
    background: GenerationFormData['background'];
    setBackground: React.Dispatch<React.SetStateAction<GenerationFormData['background']>>;
    moderation: GenerationFormData['moderation'];
    setModeration: React.Dispatch<React.SetStateAction<GenerationFormData['moderation']>>;
    enableStreaming: boolean;
    setEnableStreaming: React.Dispatch<React.SetStateAction<boolean>>;
    partialImages: 1 | 2 | 3;
    setPartialImages: React.Dispatch<React.SetStateAction<1 | 2 | 3>>;
};

const RadioItemWithIcon = ({
    value,
    id,
    label,
    Icon
}: {
    value: string;
    id: string;
    label: string;
    Icon: React.ElementType;
}) => (
    <div className='flex items-center space-x-2'>
        <RadioGroupItem
            value={value}
            id={id}
            className='border-white/40 text-white data-[state=checked]:border-white data-[state=checked]:text-white'
        />
        <Label htmlFor={id} className='flex cursor-pointer items-center gap-2 text-base text-white/80'>
            <Icon className='h-5 w-5 text-white/60' />
            {label}
        </Label>
    </div>
);

export function GenerationForm({
    caps,
    onSubmit,
    isLoading,
    currentMode,
    onModeChange,
    isPasswordRequiredByBackend,
    clientPasswordHash,
    onOpenPasswordDialog,
    model,
    availableModels,
    setModel,
    prompt,
    setPrompt,
    n,
    setN,
    size,
    setSize,
    customWidth,
    setCustomWidth,
    customHeight,
    setCustomHeight,
    quality,
    setQuality,
    outputFormat,
    setOutputFormat,
    compression,
    setCompression,
    background,
    setBackground,
    moderation,
    setModeration,
    enableStreaming,
    setEnableStreaming,
    partialImages,
    setPartialImages
}: GenerationFormProps) {
    const { t, language } = useI18n();
    const modelOptions = [...new Set(availableModels ?? [])];
    const showCompression = outputFormat === 'jpeg' || outputFormat === 'webp';
    const isGptImage2 = caps.customSize;
    const customSizeValidation =
        size === 'custom' ? validateGptImage2Size(customWidth, customHeight, language) : { valid: true as const };
    const customSizeInvalid = caps.customSize && size === 'custom' && !customSizeValidation.valid;

    // 'custom' is only valid on gpt-image-2; reset when switching to a legacy model
    React.useEffect(() => {
        if (!isGptImage2 && size === 'custom') {
            setSize('auto');
        }
    }, [isGptImage2, size, setSize]);

    // Reset transparent background when switching to gpt-image-2 (not supported)
    React.useEffect(() => {
        if (isGptImage2 && background === 'transparent') {
            setBackground('auto');
        }
    }, [isGptImage2, background, setBackground]);

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (isLoading || !prompt.trim() || customSizeInvalid || !modelOptions.includes(model)) {
            return;
        }
        const formData: GenerationFormData = {
            prompt,
            n: Math.min(n[0], caps.maxCount),
            size,
            customWidth,
            customHeight,
            quality,
            output_format: outputFormat,
            background,
            moderation,
            model
        };
        if (showCompression) {
            formData.output_compression = compression[0];
        }
        onSubmit(formData);
    };

    return (
        <Card className='flex h-full min-w-0 flex-col gap-0 overflow-hidden rounded-2xl border border-white/15 bg-[#101114] py-0 text-white shadow-xl'>
            <CardHeader className='flex flex-col items-start justify-between gap-3 border-b border-white/10 p-4 sm:flex-row sm:items-center'>
                <div>
                    <div className='flex items-center'>
                        <CardTitle className='py-1 text-lg font-medium text-white'>{t('生成图片')}</CardTitle>
                        {isPasswordRequiredByBackend && (
                            <Button
                                variant='ghost'
                                size='icon'
                                onClick={onOpenPasswordDialog}
                                className='ml-2 text-white/60 hover:text-white'
                                aria-label={t('配置密码')}>
                                {clientPasswordHash ? <Lock className='h-4 w-4' /> : <LockOpen className='h-4 w-4' />}
                            </Button>
                        )}
                    </div>
                    <CardDescription className='mt-1 text-white/60'>
                        {t('输入描述，生成你想要的图片。')}
                    </CardDescription>
                </div>
                <ModeToggle disabled={isLoading} currentMode={currentMode} onModeChange={onModeChange} />
            </CardHeader>
            <form onSubmit={handleSubmit} className='flex min-h-0 flex-1 flex-col overflow-hidden'>
                <CardContent className='studio-fields min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-5'>
                    <div className='space-y-1.5'>
                        <Label htmlFor='model-select' className='text-white'>
                            {t('图片模型', 'Image model')}
                        </Label>
                        <div className='flex min-w-0 flex-wrap items-center gap-3'>
                            <ImageModelPicker
                                id='model-select'
                                model={model}
                                options={modelOptions}
                                onSelect={setModel}
                                disabled={isLoading}
                            />
                            {caps.gpt && (
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <div className='flex shrink-0 items-center gap-2 whitespace-nowrap max-[420px]:basis-full'>
                                            <Checkbox
                                                id='enable-streaming'
                                                checked={n[0] === 1 && enableStreaming}
                                                onCheckedChange={(checked) => setEnableStreaming(!!checked)}
                                                disabled={isLoading || n[0] > 1}
                                                className='border-white/40 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-white data-[state=checked]:bg-white data-[state=checked]:text-black'
                                            />
                                            <Label
                                                htmlFor='enable-streaming'
                                                className={`text-sm ${n[0] > 1 ? 'cursor-not-allowed text-white/40' : 'cursor-pointer text-white/80'}`}>
                                                {t('实时预览')}
                                            </Label>
                                        </div>
                                    </TooltipTrigger>
                                    <TooltipContent className='max-w-[250px]'>
                                        {n[0] > 1
                                            ? t('实时预览仅支持一次生成一张图片。')
                                            : t('生成过程中逐步显示预览图。')}
                                    </TooltipContent>
                                </Tooltip>
                            )}
                        </div>
                    </div>

                    {caps.gpt && n[0] === 1 && enableStreaming && (
                        <div className='space-y-3'>
                            <div className='flex items-center gap-2'>
                                <Label className='text-white'>{t('预览张数')}</Label>
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <HelpCircle className='h-4 w-4 cursor-help text-white/40 hover:text-white/60' />
                                    </TooltipTrigger>
                                    <TooltipContent className='max-w-[250px]'>
                                        {t('每张预览额外消耗约 100 个输出令牌，估算费用约 0.003 美元。')}
                                    </TooltipContent>
                                </Tooltip>
                            </div>
                            <RadioGroup
                                value={String(partialImages)}
                                onValueChange={(value) => setPartialImages(Number(value) as 1 | 2 | 3)}
                                disabled={isLoading}
                                className='flex gap-x-5'>
                                <div className='flex items-center space-x-2'>
                                    <RadioGroupItem
                                        value='1'
                                        id='partial-1'
                                        className='border-white/40 text-white data-[state=checked]:border-white data-[state=checked]:text-white'
                                    />
                                    <Label htmlFor='partial-1' className='cursor-pointer text-white/80'>
                                        1
                                    </Label>
                                </div>
                                <div className='flex items-center space-x-2'>
                                    <RadioGroupItem
                                        value='2'
                                        id='partial-2'
                                        className='border-white/40 text-white data-[state=checked]:border-white data-[state=checked]:text-white'
                                    />
                                    <Label htmlFor='partial-2' className='cursor-pointer text-white/80'>
                                        2
                                    </Label>
                                </div>
                                <div className='flex items-center space-x-2'>
                                    <RadioGroupItem
                                        value='3'
                                        id='partial-3'
                                        className='border-white/40 text-white data-[state=checked]:border-white data-[state=checked]:text-white'
                                    />
                                    <Label htmlFor='partial-3' className='cursor-pointer text-white/80'>
                                        3
                                    </Label>
                                </div>
                            </RadioGroup>
                        </div>
                    )}

                    <PromptField
                        id='prompt'
                        value={prompt}
                        onChange={setPrompt}
                        disabled={isLoading}
                        placeholder={t('例如：一只穿宇航服的猫漂浮在太空，真实摄影风格')}
                    />

                    {caps.maxCount > 1 && (
                        <>
                            <div className='space-y-2'>
                                <Label htmlFor='n-slider' className='text-white'>
                                    {t('生成张数：')}
                                    {n[0]}
                                </Label>
                                <Slider
                                    id='n-slider'
                                    min={1}
                                    max={10}
                                    step={1}
                                    value={n}
                                    onValueChange={setN}
                                    disabled={isLoading}
                                    className='mt-3 [&>button]:border-black [&>button]:bg-white [&>button]:ring-offset-black [&>span:first-child]:h-1 [&>span:first-child>span]:bg-white'
                                />
                            </div>
                        </>
                    )}

                    {caps.canSize && (
                        <>
                            <div className='space-y-3'>
                                <Label className='block text-white'>{t('尺寸')}</Label>
                                <RadioGroup
                                    value={size}
                                    onValueChange={(value) => setSize(value as GenerationFormData['size'])}
                                    disabled={isLoading}
                                    className='flex flex-wrap gap-x-5 gap-y-3'>
                                    <RadioItemWithIcon value='auto' id='size-auto' label={t('自动')} Icon={Sparkles} />
                                    {isGptImage2 && (
                                        <RadioItemWithIcon
                                            value='custom'
                                            id='size-custom'
                                            label={t('自定义')}
                                            Icon={SquareDashed}
                                        />
                                    )}
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <div>
                                                <RadioItemWithIcon
                                                    value='square'
                                                    id='size-square'
                                                    label={t('正方形')}
                                                    Icon={Square}
                                                />
                                            </div>
                                        </TooltipTrigger>
                                        <TooltipContent>{getPresetTooltip('square', model)}</TooltipContent>
                                    </Tooltip>
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <div>
                                                <RadioItemWithIcon
                                                    value='landscape'
                                                    id='size-landscape'
                                                    label={t('横向')}
                                                    Icon={RectangleHorizontal}
                                                />
                                            </div>
                                        </TooltipTrigger>
                                        <TooltipContent>{getPresetTooltip('landscape', model)}</TooltipContent>
                                    </Tooltip>
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <div>
                                                <RadioItemWithIcon
                                                    value='portrait'
                                                    id='size-portrait'
                                                    label={t('纵向')}
                                                    Icon={RectangleVertical}
                                                />
                                            </div>
                                        </TooltipTrigger>
                                        <TooltipContent>{getPresetTooltip('portrait', model)}</TooltipContent>
                                    </Tooltip>
                                </RadioGroup>
                                {isGptImage2 && size === 'custom' && (
                                    <div className='space-y-2 rounded-md border border-white/10 bg-white/5 p-3'>
                                        <div className='flex items-center gap-3'>
                                            <div className='flex-1 space-y-1'>
                                                <Label htmlFor='custom-width' className='text-xs text-white/70'>
                                                    {t('宽度（像素）')}
                                                </Label>
                                                <Input
                                                    id='custom-width'
                                                    type='number'
                                                    min={16}
                                                    max={3840}
                                                    step={16}
                                                    value={customWidth}
                                                    onChange={(e) => setCustomWidth(parseInt(e.target.value, 10) || 0)}
                                                    disabled={isLoading}
                                                    className='rounded-md border border-white/20 bg-black text-white focus:border-white/50 focus:ring-white/50'
                                                />
                                            </div>
                                            <span className='pt-5 text-white/60'>×</span>
                                            <div className='flex-1 space-y-1'>
                                                <Label htmlFor='custom-height' className='text-xs text-white/70'>
                                                    {t('高度（像素）')}
                                                </Label>
                                                <Input
                                                    id='custom-height'
                                                    type='number'
                                                    min={16}
                                                    max={3840}
                                                    step={16}
                                                    value={customHeight}
                                                    onChange={(e) => setCustomHeight(parseInt(e.target.value, 10) || 0)}
                                                    disabled={isLoading}
                                                    className='rounded-md border border-white/20 bg-black text-white focus:border-white/50 focus:ring-white/50'
                                                />
                                            </div>
                                        </div>
                                        <p className='text-xs text-white/50'>
                                            {(customWidth * customHeight).toLocaleString()} {t('像素（')}
                                            {(((customWidth * customHeight) / 8_294_400) * 100).toFixed(1)}
                                            {t('% 上限）·')}{' '}
                                            {customWidth > 0 && customHeight > 0
                                                ? `${(Math.max(customWidth, customHeight) / Math.min(customWidth, customHeight)).toFixed(2)}:1 ${t('长宽比', 'ratio')}`
                                                : '—'}
                                        </p>
                                        {!customSizeValidation.valid && (
                                            <p className='text-xs text-red-400'>{customSizeValidation.reason}</p>
                                        )}
                                        <p className='text-xs text-white/40'>
                                            {t(
                                                '尺寸需为 16 的倍数，单边不超过 3840 像素，长短边比不超过 3:1，总像素介于 655,360 和 8,294,400 之间。'
                                            )}
                                        </p>
                                    </div>
                                )}
                            </div>
                        </>
                    )}

                    {caps.gpt && (
                        <>
                            <div className='space-y-3'>
                                <Label className='block text-white'>{t('质量')}</Label>
                                <RadioGroup
                                    value={quality}
                                    onValueChange={(value) => setQuality(value as GenerationFormData['quality'])}
                                    disabled={isLoading}
                                    className='flex flex-wrap gap-x-5 gap-y-3'>
                                    <RadioItemWithIcon
                                        value='auto'
                                        id='quality-auto'
                                        label={t('自动')}
                                        Icon={Sparkles}
                                    />
                                    <RadioItemWithIcon value='low' id='quality-low' label={t('低')} Icon={Tally1} />
                                    <RadioItemWithIcon
                                        value='medium'
                                        id='quality-medium'
                                        label={t('中')}
                                        Icon={Tally2}
                                    />
                                    <RadioItemWithIcon value='high' id='quality-high' label={t('高')} Icon={Tally3} />
                                </RadioGroup>
                            </div>

                            {caps.canBackground && (
                                <div className='space-y-3'>
                                    <Label className='block text-white'>{t('背景')}</Label>
                                    <RadioGroup
                                        value={background}
                                        onValueChange={(value) => {
                                            setBackground(value as GenerationFormData['background']);
                                            if (value === 'transparent' && outputFormat === 'jpeg')
                                                setOutputFormat('png');
                                        }}
                                        disabled={isLoading}
                                        className='flex flex-wrap gap-x-5 gap-y-3'>
                                        <RadioItemWithIcon
                                            value='auto'
                                            id='bg-auto'
                                            label={t('自动')}
                                            Icon={Sparkles}
                                        />
                                        <RadioItemWithIcon
                                            value='opaque'
                                            id='bg-opaque'
                                            label={t('不透明')}
                                            Icon={BrickWall}
                                        />
                                        <RadioItemWithIcon
                                            value='transparent'
                                            id='bg-transparent'
                                            label={t('透明')}
                                            Icon={Eraser}
                                        />
                                    </RadioGroup>
                                </div>
                            )}

                            <div className='space-y-3'>
                                <Label className='block text-white'>{t('图片格式')}</Label>
                                <RadioGroup
                                    value={outputFormat}
                                    onValueChange={(value) => {
                                        setOutputFormat(value as GenerationFormData['output_format']);
                                        if (value === 'jpeg' && background === 'transparent') setBackground('auto');
                                    }}
                                    disabled={isLoading}
                                    className='flex flex-wrap gap-x-5 gap-y-3'>
                                    <RadioItemWithIcon value='png' id='format-png' label='PNG' Icon={FileImage} />
                                    <RadioItemWithIcon value='jpeg' id='format-jpeg' label='JPEG' Icon={FileImage} />
                                    <RadioItemWithIcon value='webp' id='format-webp' label='WebP' Icon={FileImage} />
                                </RadioGroup>
                            </div>

                            {showCompression && (
                                <div className='space-y-2 pt-2 transition-opacity duration-300'>
                                    <Label htmlFor='compression-slider' className='text-white'>
                                        {t('压缩质量：')}
                                        {compression[0]}%
                                    </Label>
                                    <Slider
                                        id='compression-slider'
                                        min={0}
                                        max={100}
                                        step={1}
                                        value={compression}
                                        onValueChange={setCompression}
                                        disabled={isLoading}
                                        className='mt-3 [&>button]:border-black [&>button]:bg-white [&>button]:ring-offset-black [&>span:first-child]:h-1 [&>span:first-child>span]:bg-white'
                                    />
                                </div>
                            )}

                            <div className='space-y-3'>
                                <Label className='block text-white'>{t('内容审核强度')}</Label>
                                <RadioGroup
                                    value={moderation}
                                    onValueChange={(value) => setModeration(value as GenerationFormData['moderation'])}
                                    disabled={isLoading}
                                    className='flex flex-wrap gap-x-5 gap-y-3'>
                                    <RadioItemWithIcon
                                        value='auto'
                                        id='mod-auto'
                                        label={t('自动')}
                                        Icon={ShieldCheck}
                                    />
                                    <RadioItemWithIcon value='low' id='mod-low' label={t('低')} Icon={ShieldAlert} />
                                </RadioGroup>
                            </div>
                        </>
                    )}
                </CardContent>
                <CardFooter className='border-t border-white/10 p-4'>
                    <Button
                        type='submit'
                        disabled={isLoading || !prompt.trim() || customSizeInvalid || !modelOptions.includes(model)}
                        className='flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-white text-black hover:bg-sky-100 disabled:bg-white/10 disabled:text-white/65'>
                        {isLoading && <Loader2 className='h-4 w-4 animate-spin' />}
                        {isLoading ? t('生成中…') : t('生成')}
                    </Button>
                </CardFooter>
            </form>
        </Card>
    );
}
