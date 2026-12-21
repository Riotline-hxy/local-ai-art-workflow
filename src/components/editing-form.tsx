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
import { REFERENCE_TYPES, type ImageCapabilities } from '@/lib/image-protocol';
import { getPresetTooltip, validateGptImage2Size } from '@/lib/size-utils';
import type { SizePreset } from '@/lib/size-utils';
import {
    Upload,
    Eraser,
    Save,
    Square,
    RectangleHorizontal,
    RectangleVertical,
    Sparkles,
    Tally1,
    Tally2,
    Tally3,
    Loader2,
    X,
    ScanEye,
    UploadCloud,
    Lock,
    LockOpen,
    HelpCircle,
    SquareDashed,
    Info
} from 'lucide-react';
import Image from 'next/image';
import * as React from 'react';

type DrawnPoint = {
    x: number;
    y: number;
    size: number;
};

export type EditingFormData = {
    prompt: string;
    n: number;
    size: SizePreset;
    customWidth: number;
    customHeight: number;
    quality: 'low' | 'medium' | 'high' | 'auto';
    imageFiles: File[];
    maskFile: File | null;
    model: string;
};

type EditingFormProps = {
    caps: ImageCapabilities;
    onSubmit: (data: EditingFormData) => void;
    isLoading: boolean;
    currentMode: 'generate' | 'edit';
    onModeChange: (mode: 'generate' | 'edit') => void;
    isPasswordRequiredByBackend: boolean | null;
    clientPasswordHash: string | null;
    onOpenPasswordDialog: () => void;
    editModel: EditingFormData['model'];
    availableModels?: string[];
    setEditModel: React.Dispatch<React.SetStateAction<EditingFormData['model']>>;
    imageFiles: File[];
    sourceImagePreviewUrls: string[];
    setImageFiles: React.Dispatch<React.SetStateAction<File[]>>;
    setSourceImagePreviewUrls: React.Dispatch<React.SetStateAction<string[]>>;
    maxImages: number;
    editPrompt: string;
    setEditPrompt: React.Dispatch<React.SetStateAction<string>>;
    editN: number[];
    setEditN: React.Dispatch<React.SetStateAction<number[]>>;
    editSize: EditingFormData['size'];
    setEditSize: React.Dispatch<React.SetStateAction<EditingFormData['size']>>;
    editCustomWidth: number;
    setEditCustomWidth: React.Dispatch<React.SetStateAction<number>>;
    editCustomHeight: number;
    setEditCustomHeight: React.Dispatch<React.SetStateAction<number>>;
    editQuality: EditingFormData['quality'];
    setEditQuality: React.Dispatch<React.SetStateAction<EditingFormData['quality']>>;
    editBrushSize: number[];
    setEditBrushSize: React.Dispatch<React.SetStateAction<number[]>>;
    editShowMaskEditor: boolean;
    setEditShowMaskEditor: React.Dispatch<React.SetStateAction<boolean>>;
    editGeneratedMaskFile: File | null;
    setEditGeneratedMaskFile: React.Dispatch<React.SetStateAction<File | null>>;
    editIsMaskSaved: boolean;
    setEditIsMaskSaved: React.Dispatch<React.SetStateAction<boolean>>;
    editOriginalImageSize: { width: number; height: number } | null;
    setEditOriginalImageSize: React.Dispatch<React.SetStateAction<{ width: number; height: number } | null>>;
    editDrawnPoints: DrawnPoint[];
    setEditDrawnPoints: React.Dispatch<React.SetStateAction<DrawnPoint[]>>;
    editMaskPreviewUrl: string | null;
    setEditMaskPreviewUrl: React.Dispatch<React.SetStateAction<string | null>>;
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

export function EditingForm({
    caps,
    onSubmit,
    isLoading,
    currentMode,
    onModeChange,
    isPasswordRequiredByBackend,
    clientPasswordHash,
    onOpenPasswordDialog,
    editModel,
    availableModels,
    setEditModel,
    imageFiles,
    sourceImagePreviewUrls,
    setImageFiles,
    setSourceImagePreviewUrls,
    maxImages,
    editPrompt,
    setEditPrompt,
    editN,
    setEditN,
    editSize,
    setEditSize,
    editCustomWidth,
    setEditCustomWidth,
    editCustomHeight,
    setEditCustomHeight,
    editQuality,
    setEditQuality,
    editBrushSize,
    setEditBrushSize,
    editShowMaskEditor,
    setEditShowMaskEditor,
    editGeneratedMaskFile,
    setEditGeneratedMaskFile,
    editIsMaskSaved,
    setEditIsMaskSaved,
    editOriginalImageSize,
    setEditOriginalImageSize,
    editDrawnPoints,
    setEditDrawnPoints,
    editMaskPreviewUrl,
    setEditMaskPreviewUrl,
    enableStreaming,
    setEnableStreaming,
    partialImages,
    setPartialImages
}: EditingFormProps) {
    const { t, language } = useI18n();
    const modelOptions = [...new Set(availableModels ?? [])];
    const [firstImagePreviewUrl, setFirstImagePreviewUrl] = React.useState<string | null>(null);
    const [isDraggingImages, setIsDraggingImages] = React.useState(false);
    const [uploadNotice, setUploadNotice] = React.useState<{ invalid: boolean; overflow: boolean } | null>(null);
    const imageInputRef = React.useRef<HTMLInputElement>(null);
    const dragDepthRef = React.useRef(0);
    const imageCountRef = React.useRef(imageFiles.length);
    const firstReference = sourceImagePreviewUrls[0];
    const uploadDisabled = isLoading || imageFiles.length >= maxImages;

    React.useEffect(() => {
        imageCountRef.current = imageFiles.length;
    }, [imageFiles.length]);

    const isGptImage2 = caps.customSize;
    const customSizeValidation =
        editSize === 'custom'
            ? validateGptImage2Size(editCustomWidth, editCustomHeight, language)
            : { valid: true as const };
    const customSizeInvalid = caps.customSize && editSize === 'custom' && !customSizeValidation.valid;

    // 'custom' is only valid on gpt-image-2; reset when switching to a legacy model
    React.useEffect(() => {
        if (!isGptImage2 && editSize === 'custom') {
            setEditSize('auto');
        }
    }, [isGptImage2, editSize, setEditSize]);

    const canvasRef = React.useRef<HTMLCanvasElement>(null);
    const visualFeedbackCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
    const isDrawing = React.useRef(false);
    const lastPos = React.useRef<{ x: number; y: number } | null>(null);
    const maskInputRef = React.useRef<HTMLInputElement>(null);

    React.useEffect(() => {
        if (editOriginalImageSize) {
            if (!visualFeedbackCanvasRef.current) {
                visualFeedbackCanvasRef.current = document.createElement('canvas');
            }
            visualFeedbackCanvasRef.current.width = editOriginalImageSize.width;
            visualFeedbackCanvasRef.current.height = editOriginalImageSize.height;
        }
    }, [editOriginalImageSize]);

    React.useEffect(() => {
        let cancelled = false;

        queueMicrotask(() => {
            if (cancelled) return;

            setEditGeneratedMaskFile(null);
            setEditIsMaskSaved(false);
            setEditOriginalImageSize(null);
            setFirstImagePreviewUrl(null);
            setEditDrawnPoints([]);
            setEditMaskPreviewUrl(null);

            if (firstReference) {
                const img = new window.Image();
                img.onload = () => {
                    if (!cancelled) {
                        setEditOriginalImageSize({ width: img.width, height: img.height });
                    }
                };
                img.src = firstReference;
                setFirstImagePreviewUrl(firstReference);
            } else {
                setEditShowMaskEditor(false);
            }
        });

        return () => {
            cancelled = true;
        };
    }, [
        firstReference,
        setEditGeneratedMaskFile,
        setEditIsMaskSaved,
        setEditOriginalImageSize,
        setEditDrawnPoints,
        setEditMaskPreviewUrl,
        setEditShowMaskEditor
    ]);

    React.useEffect(() => {
        const displayCtx = canvasRef.current?.getContext('2d');
        const displayCanvas = canvasRef.current;
        const feedbackCanvas = visualFeedbackCanvasRef.current;

        if (!displayCtx || !displayCanvas || !feedbackCanvas || !editOriginalImageSize) return;

        const feedbackCtx = feedbackCanvas.getContext('2d');
        if (!feedbackCtx) return;

        feedbackCtx.clearRect(0, 0, feedbackCanvas.width, feedbackCanvas.height);
        feedbackCtx.fillStyle = 'red';
        editDrawnPoints.forEach((point) => {
            feedbackCtx.beginPath();
            feedbackCtx.arc(point.x, point.y, point.size, 0, Math.PI * 2);
            feedbackCtx.fill();
        });

        displayCtx.clearRect(0, 0, displayCanvas.width, displayCanvas.height);
        displayCtx.save();
        displayCtx.globalAlpha = 0.5;
        displayCtx.drawImage(feedbackCanvas, 0, 0, displayCanvas.width, displayCanvas.height);
        displayCtx.restore();
    }, [editDrawnPoints, editOriginalImageSize]);

    const getMousePos = (e: React.MouseEvent | React.TouchEvent) => {
        const canvas = canvasRef.current;
        if (!canvas) return null;
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
        const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
        return {
            x: (clientX - rect.left) * scaleX,
            y: (clientY - rect.top) * scaleY
        };
    };

    const addPoint = (x: number, y: number) => {
        setEditDrawnPoints((prevPoints) => [...prevPoints, { x, y, size: editBrushSize[0] }]);
        setEditIsMaskSaved(false);
        setEditMaskPreviewUrl(null);
    };

    const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
        e.preventDefault();
        isDrawing.current = true;
        const currentPos = getMousePos(e);
        if (!currentPos) return;
        lastPos.current = currentPos;
        addPoint(currentPos.x, currentPos.y);
    };

    const drawLine = (e: React.MouseEvent | React.TouchEvent) => {
        if (!isDrawing.current) return;
        e.preventDefault();
        const currentPos = getMousePos(e);
        if (!currentPos || !lastPos.current) return;

        const dist = Math.hypot(currentPos.x - lastPos.current.x, currentPos.y - lastPos.current.y);
        const angle = Math.atan2(currentPos.y - lastPos.current.y, currentPos.x - lastPos.current.x);
        const step = Math.max(1, editBrushSize[0] / 4);

        for (let i = step; i < dist; i += step) {
            const x = lastPos.current.x + Math.cos(angle) * i;
            const y = lastPos.current.y + Math.sin(angle) * i;
            addPoint(x, y);
        }
        addPoint(currentPos.x, currentPos.y);

        lastPos.current = currentPos;
    };

    const drawMaskStroke = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number) => {
        ctx.fillStyle = 'black';
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fill();
    };

    const stopDrawing = () => {
        isDrawing.current = false;
        lastPos.current = null;
    };

    const handleClearMask = () => {
        setEditDrawnPoints([]);
        setEditGeneratedMaskFile(null);
        setEditIsMaskSaved(false);
        setEditMaskPreviewUrl(null);
    };

    const generateAndSaveMask = () => {
        if (!editOriginalImageSize || editDrawnPoints.length === 0) {
            setEditGeneratedMaskFile(null);
            setEditIsMaskSaved(false);
            setEditMaskPreviewUrl(null);
            return;
        }

        const offscreenCanvas = document.createElement('canvas');
        offscreenCanvas.width = editOriginalImageSize.width;
        offscreenCanvas.height = editOriginalImageSize.height;
        const offscreenCtx = offscreenCanvas.getContext('2d');

        if (!offscreenCtx) return;

        offscreenCtx.fillStyle = '#000000';
        offscreenCtx.fillRect(0, 0, offscreenCanvas.width, offscreenCanvas.height);
        offscreenCtx.globalCompositeOperation = 'destination-out';
        editDrawnPoints.forEach((point) => {
            drawMaskStroke(offscreenCtx, point.x, point.y, point.size);
        });

        try {
            const dataUrl = offscreenCanvas.toDataURL('image/png');
            setEditMaskPreviewUrl(dataUrl);
        } catch (e) {
            console.error('Error generating mask preview data URL:', e);
            setEditMaskPreviewUrl(null);
        }

        offscreenCanvas.toBlob((blob) => {
            if (blob) {
                const maskFile = new File([blob], 'generated-mask.png', { type: 'image/png' });
                setEditGeneratedMaskFile(maskFile);
                setEditIsMaskSaved(true);
            } else {
                console.error('Failed to generate mask blob.');
                setEditIsMaskSaved(false);
                setEditMaskPreviewUrl(null);
            }
        }, 'image/png');
    };

    const addImageFiles = React.useCallback(
        (files: File[]) => {
            if (isLoading || files.length === 0) return;

            const supportedFiles = files.filter(
                (file) =>
                    REFERENCE_TYPES.includes(file.type) ||
                    ((!file.type || file.type === 'application/octet-stream') && /\.(png|jpe?g|webp)$/i.test(file.name))
            );
            const remaining = Math.max(0, maxImages - imageCountRef.current);
            const newFiles = supportedFiles.slice(0, remaining);
            setUploadNotice({
                invalid: supportedFiles.length !== files.length,
                overflow: supportedFiles.length > remaining
            });
            if (newFiles.length === 0) return;

            // Synchronous previews keep consecutive drops and their files in the same order.
            const newUrls = newFiles.map((file) => URL.createObjectURL(file));
            imageCountRef.current += newFiles.length;
            setImageFiles((prevFiles) => [...prevFiles, ...newFiles]);
            setSourceImagePreviewUrls((prevUrls) => [...prevUrls, ...newUrls]);
        },
        [isLoading, maxImages, setImageFiles, setSourceImagePreviewUrls]
    );

    React.useEffect(() => {
        if (currentMode !== 'edit' || isLoading) return;
        const paste = (event: ClipboardEvent) => {
            if (!event.clipboardData || event.defaultPrevented || document.querySelector('[role="dialog"]')) return;
            const files = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith('image/'));
            if (!files.length) return;
            event.preventDefault();
            addImageFiles(files);
        };
        window.addEventListener('paste', paste);
        return () => window.removeEventListener('paste', paste);
    }, [addImageFiles, currentMode, isLoading]);

    const handleImageFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        addImageFiles(Array.from(event.target.files ?? []));
        event.target.value = '';
    };

    const isFileDrag = (event: React.DragEvent) => Array.from(event.dataTransfer.types).includes('Files');

    const handleImageDragEnter = (event: React.DragEvent) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        dragDepthRef.current += 1;
        if (!uploadDisabled) setIsDraggingImages(true);
    };

    const handleImageDragOver = (event: React.DragEvent) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = uploadDisabled ? 'none' : 'copy';
    };

    const handleImageDragLeave = () => {
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setIsDraggingImages(false);
    };

    const handleImageDrop = (event: React.DragEvent) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        event.stopPropagation();
        dragDepthRef.current = 0;
        setIsDraggingImages(false);
        addImageFiles(Array.from(event.dataTransfer.files));
    };

    const handleRemoveImage = (indexToRemove: number) => {
        if (isLoading) return;
        imageCountRef.current = Math.max(0, imageCountRef.current - 1);
        setUploadNotice(null);
        setImageFiles((prevFiles) => prevFiles.filter((_, index) => index !== indexToRemove));
        setSourceImagePreviewUrls((prevUrls) => prevUrls.filter((_, index) => index !== indexToRemove));
    };

    const handleMaskFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file || !editOriginalImageSize) {
            event.target.value = '';
            return;
        }

        if (file.type !== 'image/png') {
            alert(t('蒙版必须使用 PNG 格式。'));
            event.target.value = '';
            return;
        }

        const reader = new FileReader();
        const img = new window.Image();
        const objectUrl = URL.createObjectURL(file);

        img.onload = () => {
            if (img.width !== editOriginalImageSize.width || img.height !== editOriginalImageSize.height) {
                alert(
                    `Mask dimensions (${img.width}x${img.height}) must match the source image dimensions (${editOriginalImageSize.width}x${editOriginalImageSize.height}).`
                );
                URL.revokeObjectURL(objectUrl);
                event.target.value = '';
                return;
            }

            setEditGeneratedMaskFile(file);
            setEditIsMaskSaved(true);
            setEditDrawnPoints([]);

            reader.onloadend = () => {
                setEditMaskPreviewUrl(reader.result as string);
                URL.revokeObjectURL(objectUrl);
            };
            reader.onerror = () => {
                console.error('Error reading mask file for preview.');
                setEditMaskPreviewUrl(null);
                URL.revokeObjectURL(objectUrl);
            };
            reader.readAsDataURL(file);

            event.target.value = '';
        };

        img.onerror = () => {
            alert(t('无法读取蒙版尺寸。'));
            URL.revokeObjectURL(objectUrl);
            event.target.value = '';
        };

        img.src = objectUrl;
    };

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (imageFiles.length === 0) {
            alert(t('请至少选择一张参考图片。'));
            return;
        }
        if (caps.gpt && editDrawnPoints.length > 0 && !editGeneratedMaskFile && !editIsMaskSaved) {
            alert(t('请先保存绘制的蒙版。'));
            return;
        }
        if (
            isLoading ||
            !editPrompt.trim() ||
            !caps.canEdit ||
            customSizeInvalid ||
            !modelOptions.includes(editModel)
        ) {
            return;
        }

        const formData: EditingFormData = {
            prompt: editPrompt,
            n: Math.min(editN[0], caps.maxCount),
            size: editSize,
            customWidth: editCustomWidth,
            customHeight: editCustomHeight,
            quality: editQuality,
            imageFiles: imageFiles,
            maskFile: caps.gpt ? editGeneratedMaskFile : null,
            model: editModel
        };
        onSubmit(formData);
    };

    const displayFileNames = (files: File[]) => {
        if (files.length === 0) return t('未选择文件。');
        if (files.length === 1) return files[0].name;
        return t(`已选择 ${files.length} 个文件`, `${files.length} files selected`);
    };

    return (
        <Card className='flex h-full min-w-0 flex-col gap-0 overflow-hidden rounded-2xl border border-white/15 bg-[#101114] py-0 text-white shadow-xl'>
            <CardHeader className='flex flex-col items-start justify-between gap-3 border-b border-white/10 p-4 sm:flex-row sm:items-center'>
                <div>
                    <div className='flex items-center'>
                        <CardTitle className='py-1 text-lg font-medium text-white'>{t('编辑图片')}</CardTitle>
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
                        {t('上传参考图，用文字描述你想怎样修改。')}
                    </CardDescription>
                </div>
                <ModeToggle disabled={isLoading} currentMode={currentMode} onModeChange={onModeChange} />
            </CardHeader>
            <form onSubmit={handleSubmit} className='flex min-h-0 flex-1 flex-col overflow-hidden'>
                <CardContent className='studio-fields min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-5'>
                    <div className='space-y-1.5'>
                        <Label htmlFor='edit-model-select' className='text-white'>
                            {t('图片模型', 'Image model')}
                        </Label>
                        <div className='flex min-w-0 flex-wrap items-center gap-3'>
                            <ImageModelPicker
                                id='edit-model-select'
                                model={editModel}
                                options={modelOptions}
                                onSelect={setEditModel}
                                disabled={isLoading}
                            />
                            {isGptImage2 && (
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Info className='h-4 w-4 cursor-help text-white/40 hover:text-white/60' />
                                    </TooltipTrigger>
                                    <TooltipContent className='max-w-[280px]'>
                                        {t(
                                            'gpt-image-2 始终以高保真处理参考图片，有助于提升编辑质量，但比 gpt-image-1.5 的默认设置消耗更多图片输入令牌。'
                                        )}
                                    </TooltipContent>
                                </Tooltip>
                            )}
                            {caps.gpt && (
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <div className='flex shrink-0 items-center gap-2 whitespace-nowrap max-[420px]:basis-full'>
                                            <Checkbox
                                                id='edit-enable-streaming'
                                                checked={editN[0] === 1 && enableStreaming}
                                                onCheckedChange={(checked) => setEnableStreaming(!!checked)}
                                                disabled={isLoading || editN[0] > 1}
                                                className='border-white/40 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-white data-[state=checked]:bg-white data-[state=checked]:text-black'
                                            />
                                            <Label
                                                htmlFor='edit-enable-streaming'
                                                className={`text-sm ${editN[0] > 1 ? 'cursor-not-allowed text-white/40' : 'cursor-pointer text-white/80'}`}>
                                                {t('实时预览')}
                                            </Label>
                                        </div>
                                    </TooltipTrigger>
                                    <TooltipContent className='max-w-[250px]'>
                                        {editN[0] > 1
                                            ? t('实时预览仅支持一次生成一张图片。')
                                            : t('生成过程中逐步显示预览图。')}
                                    </TooltipContent>
                                </Tooltip>
                            )}
                        </div>
                    </div>

                    {caps.gpt && editN[0] === 1 && enableStreaming && (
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
                                        id='edit-partial-1'
                                        className='border-white/40 text-white data-[state=checked]:border-white data-[state=checked]:text-white'
                                    />
                                    <Label htmlFor='edit-partial-1' className='cursor-pointer text-white/80'>
                                        1
                                    </Label>
                                </div>
                                <div className='flex items-center space-x-2'>
                                    <RadioGroupItem
                                        value='2'
                                        id='edit-partial-2'
                                        className='border-white/40 text-white data-[state=checked]:border-white data-[state=checked]:text-white'
                                    />
                                    <Label htmlFor='edit-partial-2' className='cursor-pointer text-white/80'>
                                        2
                                    </Label>
                                </div>
                                <div className='flex items-center space-x-2'>
                                    <RadioGroupItem
                                        value='3'
                                        id='edit-partial-3'
                                        className='border-white/40 text-white data-[state=checked]:border-white data-[state=checked]:text-white'
                                    />
                                    <Label htmlFor='edit-partial-3' className='cursor-pointer text-white/80'>
                                        3
                                    </Label>
                                </div>
                            </RadioGroup>
                        </div>
                    )}

                    {!caps.canEdit && (
                        <p role='alert' className='text-sm text-amber-200'>
                            {t(
                                '此模型仅支持文生图。请选择其他图片模型进行编辑。',
                                'This model only supports text to image. Choose another model to edit.'
                            )}
                        </p>
                    )}
                    {!caps.gpt && (editGeneratedMaskFile || editDrawnPoints.length > 0) && (
                        <p role='status' className='text-sm text-amber-200'>
                            {t(
                                '此协议不会发送蒙版。切回 GPT Images 可继续使用蒙版。',
                                'This protocol omits the mask. Switch back to GPT Images to use it.'
                            )}
                        </p>
                    )}
                    <PromptField
                        id='edit-prompt'
                        value={editPrompt}
                        onChange={setEditPrompt}
                        disabled={isLoading}
                        placeholder={t('例如：保留人物，把背景换成海边日落')}
                    />

                    <div className='space-y-2'>
                        <div className='flex items-center justify-between gap-2'>
                            <Label id='reference-images-label' className='text-white'>
                                {t(`参考图片（最多 ${maxImages} 张）`, `Reference images (up to ${maxImages})`)}
                            </Label>
                            <span className='text-sm text-white/70'>
                                {imageFiles.length} / {maxImages}
                            </span>
                        </div>
                        <div
                            id='reference-image-dropzone'
                            onDragEnter={handleImageDragEnter}
                            onDragOver={handleImageDragOver}
                            onDragLeave={handleImageDragLeave}
                            onDrop={handleImageDrop}
                            data-dragging={isDraggingImages && !uploadDisabled}
                            className={`rounded-md border border-dashed transition-colors motion-reduce:transition-none ${
                                isDraggingImages && !uploadDisabled
                                    ? 'border-white bg-white/15'
                                    : 'border-white/30 bg-white/[0.02]'
                            }`}>
                            <button
                                type='button'
                                onClick={() => imageInputRef.current?.click()}
                                disabled={uploadDisabled}
                                aria-labelledby='reference-images-label reference-image-upload-action'
                                aria-describedby='reference-image-upload-help reference-image-upload-notice'
                                className='flex min-h-28 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md px-3 py-4 text-center text-sm text-white transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:pointer-events-none disabled:opacity-60 motion-reduce:transition-none'>
                                <UploadCloud className='h-5 w-5 text-white/80' aria-hidden='true' />
                                <span id='reference-image-upload-action' className='font-medium'>
                                    {isLoading
                                        ? t('编辑中，暂时无法添加图片', 'Editing in progress; uploads paused')
                                        : imageFiles.length >= maxImages
                                          ? t('参考图已满，移除后可继续添加', 'Remove an image to add another')
                                          : isDraggingImages
                                            ? t('松开即可添加参考图', 'Drop to add reference images')
                                            : t('拖拽图片到这里，或点击选择', 'Drag images here or click to choose')}
                                </span>
                                <span id='reference-image-upload-help' className='text-xs text-white/70'>
                                    PNG / JPG / WebP · {t('支持多张追加', 'Add multiple images')}
                                </span>
                                {imageFiles.length > 0 && (
                                    <span className='max-w-full truncate text-xs text-white/70'>
                                        {displayFileNames(imageFiles)}
                                    </span>
                                )}
                            </button>
                        </div>
                        <Input
                            ref={imageInputRef}
                            id='image-files-input'
                            type='file'
                            accept={REFERENCE_TYPES.join(',')}
                            multiple
                            onChange={handleImageFileChange}
                            disabled={uploadDisabled}
                            className='hidden'
                        />
                        <p id='reference-image-upload-notice' role='status' className='text-sm text-amber-300'>
                            {uploadNotice?.invalid &&
                                t(
                                    '已跳过不支持的文件，请使用 PNG、JPG 或 WebP。',
                                    'Unsupported files skipped. Use PNG, JPG or WebP.'
                                )}
                            {uploadNotice?.invalid && uploadNotice?.overflow && ' '}
                            {uploadNotice?.overflow &&
                                t(
                                    `最多 ${maxImages} 张，已按剩余名额添加。`,
                                    `Up to ${maxImages} images; only available slots were filled.`
                                )}
                        </p>
                        {sourceImagePreviewUrls.length > 0 && (
                            <div className='flex space-x-2 overflow-x-auto pt-2'>
                                {sourceImagePreviewUrls.map((url, index) => (
                                    <div key={url} className='relative shrink-0'>
                                        <Image
                                            src={url}
                                            alt={t(`参考图 ${index + 1}`, `Source preview ${index + 1}`)}
                                            width={80}
                                            height={80}
                                            className='rounded border border-white/10 object-cover'
                                            unoptimized
                                        />
                                        <Button
                                            type='button'
                                            variant='destructive'
                                            size='icon'
                                            className='absolute top-0 right-0 h-5 w-5 translate-x-1/3 -translate-y-1/3 transform rounded-full bg-red-600 p-0.5 text-white hover:bg-red-700'
                                            onClick={() => handleRemoveImage(index)}
                                            disabled={isLoading}
                                            aria-label={t(`移除图片 ${index + 1}`, `Remove image ${index + 1}`)}>
                                            <X className='h-3 w-3' />
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {caps.gpt && (
                        <>
                            <div className='space-y-3'>
                                <Label className='block text-white'>{t('蒙版')}</Label>
                                <Button
                                    type='button'
                                    variant='outline'
                                    size='sm'
                                    onClick={() => setEditShowMaskEditor(!editShowMaskEditor)}
                                    disabled={isLoading || !editOriginalImageSize}
                                    className='w-full justify-start border-white/20 px-3 text-white/80 hover:bg-white/10 hover:text-white'>
                                    {editShowMaskEditor
                                        ? t('关闭蒙版编辑器')
                                        : editGeneratedMaskFile
                                          ? t('修改已保存蒙版')
                                          : t('绘制蒙版')}
                                    {editIsMaskSaved && !editShowMaskEditor && (
                                        <span className='ml-auto text-xs text-green-400'>{t('（已保存）')}</span>
                                    )}
                                    <ScanEye className='mt-0.5' />
                                </Button>

                                {editShowMaskEditor && firstImagePreviewUrl && editOriginalImageSize && (
                                    <div className='space-y-3 rounded-md border border-white/20 bg-black p-3'>
                                        <p className='text-xs text-white/60'>
                                            {t('在图片上涂抹要修改的区域，涂抹部分会成为蒙版中的透明区域。')}
                                        </p>
                                        <div
                                            className='relative mx-auto w-full overflow-hidden rounded border border-white/10'
                                            style={{
                                                maxWidth: `min(100%, ${editOriginalImageSize.width}px)`,
                                                aspectRatio: `${editOriginalImageSize.width} / ${editOriginalImageSize.height}`
                                            }}>
                                            <Image
                                                src={firstImagePreviewUrl}
                                                alt={t('蒙版编辑参考图')}
                                                width={editOriginalImageSize.width}
                                                height={editOriginalImageSize.height}
                                                className='block h-auto w-full'
                                                unoptimized
                                            />
                                            <canvas
                                                ref={canvasRef}
                                                width={editOriginalImageSize.width}
                                                height={editOriginalImageSize.height}
                                                className='absolute top-0 left-0 h-full w-full cursor-crosshair'
                                                onMouseDown={startDrawing}
                                                onMouseMove={drawLine}
                                                onMouseUp={stopDrawing}
                                                onMouseLeave={stopDrawing}
                                                onTouchStart={startDrawing}
                                                onTouchMove={drawLine}
                                                onTouchEnd={stopDrawing}
                                            />
                                        </div>
                                        <div className='grid grid-cols-1 gap-4 pt-2'>
                                            <div className='space-y-2'>
                                                <Label htmlFor='brush-size-slider' className='text-sm text-white'>
                                                    {t('画笔大小：')}
                                                    {editBrushSize[0]}
                                                    {t('像素')}
                                                </Label>
                                                <Slider
                                                    id='brush-size-slider'
                                                    min={5}
                                                    max={100}
                                                    step={1}
                                                    value={editBrushSize}
                                                    onValueChange={setEditBrushSize}
                                                    disabled={isLoading}
                                                    className='mt-1 [&>button]:border-black [&>button]:bg-white [&>button]:ring-offset-black [&>span:first-child]:h-1 [&>span:first-child>span]:bg-white'
                                                />
                                            </div>
                                        </div>
                                        <div className='flex items-center justify-between gap-2 pt-3'>
                                            <Button
                                                type='button'
                                                variant='outline'
                                                size='sm'
                                                onClick={() => maskInputRef.current?.click()}
                                                disabled={isLoading || !editOriginalImageSize}
                                                className='mr-auto border-white/20 text-white/80 hover:bg-white/10 hover:text-white'>
                                                <UploadCloud className='mr-1.5 h-4 w-4' /> {t('上传蒙版')}
                                            </Button>
                                            <Input
                                                ref={maskInputRef}
                                                id='mask-file-input'
                                                type='file'
                                                accept='image/png'
                                                onChange={handleMaskFileChange}
                                                className='sr-only'
                                            />
                                            <div className='flex gap-2'>
                                                <Button
                                                    type='button'
                                                    variant='outline'
                                                    size='sm'
                                                    onClick={handleClearMask}
                                                    disabled={isLoading}
                                                    className='border-white/20 text-white/80 hover:bg-white/10 hover:text-white'>
                                                    <Eraser className='mr-1.5 h-4 w-4' /> {t('清空')}
                                                </Button>
                                                <Button
                                                    type='button'
                                                    variant='default'
                                                    size='sm'
                                                    onClick={generateAndSaveMask}
                                                    disabled={isLoading || editDrawnPoints.length === 0}
                                                    className='bg-white text-black hover:bg-white/90 disabled:opacity-50'>
                                                    <Save className='mr-1.5 h-4 w-4' /> {t('保存蒙版')}
                                                </Button>
                                            </div>
                                        </div>
                                        {editMaskPreviewUrl && (
                                            <div className='mt-3 border-t border-white/10 pt-3 text-center'>
                                                <Label className='mb-1.5 block text-sm text-white'>
                                                    {t('蒙版预览：')}
                                                </Label>
                                                <div className='inline-block rounded border border-gray-300 bg-white p-1'>
                                                    <Image
                                                        src={editMaskPreviewUrl}
                                                        alt={t('蒙版预览')}
                                                        width={0}
                                                        height={134}
                                                        className='block max-w-full'
                                                        style={{ width: 'auto', height: '134px' }}
                                                        unoptimized
                                                    />
                                                </div>
                                            </div>
                                        )}
                                        {editIsMaskSaved && !editMaskPreviewUrl && (
                                            <p className='pt-1 text-center text-xs text-yellow-400'>
                                                {t('正在生成蒙版预览…')}
                                            </p>
                                        )}
                                        {editIsMaskSaved && editMaskPreviewUrl && (
                                            <p className='pt-1 text-center text-xs text-green-400'>
                                                {t('蒙版已保存！')}
                                            </p>
                                        )}
                                    </div>
                                )}
                                {!editShowMaskEditor && editGeneratedMaskFile && (
                                    <p className='pt-1 text-xs text-green-400'>
                                        {t('已应用蒙版：')}
                                        {editGeneratedMaskFile.name}
                                    </p>
                                )}
                            </div>
                        </>
                    )}

                    {caps.canSize && (
                        <>
                            <div className='space-y-3'>
                                <Label className='block text-white'>{t('尺寸')}</Label>
                                <RadioGroup
                                    value={editSize}
                                    onValueChange={(value) => setEditSize(value as EditingFormData['size'])}
                                    disabled={isLoading}
                                    className='flex flex-wrap gap-x-5 gap-y-3'>
                                    <RadioItemWithIcon
                                        value='auto'
                                        id='edit-size-auto'
                                        label={t('自动')}
                                        Icon={Sparkles}
                                    />
                                    {isGptImage2 && (
                                        <RadioItemWithIcon
                                            value='custom'
                                            id='edit-size-custom'
                                            label={t('自定义')}
                                            Icon={SquareDashed}
                                        />
                                    )}
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <div>
                                                <RadioItemWithIcon
                                                    value='square'
                                                    id='edit-size-square'
                                                    label={t('正方形')}
                                                    Icon={Square}
                                                />
                                            </div>
                                        </TooltipTrigger>
                                        <TooltipContent>{getPresetTooltip('square', editModel)}</TooltipContent>
                                    </Tooltip>
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <div>
                                                <RadioItemWithIcon
                                                    value='landscape'
                                                    id='edit-size-landscape'
                                                    label={t('横向')}
                                                    Icon={RectangleHorizontal}
                                                />
                                            </div>
                                        </TooltipTrigger>
                                        <TooltipContent>{getPresetTooltip('landscape', editModel)}</TooltipContent>
                                    </Tooltip>
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <div>
                                                <RadioItemWithIcon
                                                    value='portrait'
                                                    id='edit-size-portrait'
                                                    label={t('纵向')}
                                                    Icon={RectangleVertical}
                                                />
                                            </div>
                                        </TooltipTrigger>
                                        <TooltipContent>{getPresetTooltip('portrait', editModel)}</TooltipContent>
                                    </Tooltip>
                                </RadioGroup>
                                {isGptImage2 && editSize === 'custom' && (
                                    <div className='space-y-2 rounded-md border border-white/10 bg-white/5 p-3'>
                                        <div className='flex items-center gap-3'>
                                            <div className='flex-1 space-y-1'>
                                                <Label htmlFor='edit-custom-width' className='text-xs text-white/70'>
                                                    {t('宽度（像素）')}
                                                </Label>
                                                <Input
                                                    id='edit-custom-width'
                                                    type='number'
                                                    min={16}
                                                    max={3840}
                                                    step={16}
                                                    value={editCustomWidth}
                                                    onChange={(e) =>
                                                        setEditCustomWidth(parseInt(e.target.value, 10) || 0)
                                                    }
                                                    disabled={isLoading}
                                                    className='rounded-md border border-white/20 bg-black text-white focus:border-white/50 focus:ring-white/50'
                                                />
                                            </div>
                                            <span className='pt-5 text-white/60'>×</span>
                                            <div className='flex-1 space-y-1'>
                                                <Label htmlFor='edit-custom-height' className='text-xs text-white/70'>
                                                    {t('高度（像素）')}
                                                </Label>
                                                <Input
                                                    id='edit-custom-height'
                                                    type='number'
                                                    min={16}
                                                    max={3840}
                                                    step={16}
                                                    value={editCustomHeight}
                                                    onChange={(e) =>
                                                        setEditCustomHeight(parseInt(e.target.value, 10) || 0)
                                                    }
                                                    disabled={isLoading}
                                                    className='rounded-md border border-white/20 bg-black text-white focus:border-white/50 focus:ring-white/50'
                                                />
                                            </div>
                                        </div>
                                        <p className='text-xs text-white/50'>
                                            {(editCustomWidth * editCustomHeight).toLocaleString()} {t('像素（')}
                                            {(((editCustomWidth * editCustomHeight) / 8_294_400) * 100).toFixed(1)}
                                            {t('% 上限）·')}{' '}
                                            {editCustomWidth > 0 && editCustomHeight > 0
                                                ? `${(Math.max(editCustomWidth, editCustomHeight) / Math.min(editCustomWidth, editCustomHeight)).toFixed(2)}:1 ${t('长宽比', 'ratio')}`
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
                                    value={editQuality}
                                    onValueChange={(value) => setEditQuality(value as EditingFormData['quality'])}
                                    disabled={isLoading}
                                    className='flex flex-wrap gap-x-5 gap-y-3'>
                                    <RadioItemWithIcon
                                        value='auto'
                                        id='edit-quality-auto'
                                        label={t('自动')}
                                        Icon={Sparkles}
                                    />
                                    <RadioItemWithIcon
                                        value='low'
                                        id='edit-quality-low'
                                        label={t('低')}
                                        Icon={Tally1}
                                    />
                                    <RadioItemWithIcon
                                        value='medium'
                                        id='edit-quality-medium'
                                        label={t('中')}
                                        Icon={Tally2}
                                    />
                                    <RadioItemWithIcon
                                        value='high'
                                        id='edit-quality-high'
                                        label={t('高')}
                                        Icon={Tally3}
                                    />
                                </RadioGroup>
                            </div>
                        </>
                    )}

                    {caps.maxCount > 1 && (
                        <>
                            <div className='space-y-2'>
                                <Label htmlFor='edit-n-slider' className='text-white'>
                                    {t('生成张数：')}
                                    {editN[0]}
                                </Label>
                                <Slider
                                    id='edit-n-slider'
                                    min={1}
                                    max={10}
                                    step={1}
                                    value={editN}
                                    onValueChange={setEditN}
                                    disabled={isLoading}
                                    className='mt-3 [&>button]:border-black [&>button]:bg-white [&>button]:ring-offset-black [&>span:first-child]:h-1 [&>span:first-child>span]:bg-white'
                                />
                            </div>
                        </>
                    )}
                </CardContent>
                <CardFooter className='border-t border-white/10 p-4'>
                    <Button
                        type='submit'
                        disabled={
                            isLoading ||
                            !editPrompt.trim() ||
                            !caps.canEdit ||
                            imageFiles.length === 0 ||
                            customSizeInvalid ||
                            !modelOptions.includes(editModel)
                        }
                        className='flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-white text-black hover:bg-sky-100 disabled:bg-white/10 disabled:text-white/65'>
                        {isLoading && <Loader2 className='h-4 w-4 animate-spin' />}
                        {isLoading ? t('编辑中…') : t('编辑图片')}
                    </Button>
                </CardFooter>
            </form>
        </Card>
    );
}
