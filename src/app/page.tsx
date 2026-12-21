'use client';

import { EditingForm, type EditingFormData } from '@/components/editing-form';
import { finishTiming, type WorkflowTiming } from '@/components/elapsed-time';
import { GenerationForm, type GenerationFormData } from '@/components/generation-form';
import { HistoryPanel } from '@/components/history-panel';
import { ImageOutput } from '@/components/image-output';
import { PasswordDialog } from '@/components/password-dialog';
import { SettingsDialog } from '@/components/settings-dialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { WorkflowPanel } from '@/components/workflow-panel';
import { calculateApiCost, type CostDetails } from '@/lib/cost-utils';
import { db, type ImageRecord } from '@/lib/db';
import { useI18n } from '@/lib/i18n';
import { imageForm, readImageResponse, ImageResponseError } from '@/lib/image-client';
import {
    IMAGE_PROTOCOLS,
    isImageProtocol,
    imageCapabilities,
    MAX_REFERENCES,
    type ImageProtocol
} from '@/lib/image-protocol';
import { useLiveQuery } from 'dexie-react-hooks';
import { Settings2, Languages, RefreshCw, Sparkles, MessageSquareText } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';

type HistoryImage = {
    filename: string;
};

export type HistoryMetadata = {
    timestamp: number;
    images: HistoryImage[];
    storageModeUsed?: 'fs' | 'indexeddb';
    durationMs: number;
    refinementMs?: number;
    imageRequestMs?: number;
    quality: GenerationFormData['quality'];
    background: GenerationFormData['background'];
    moderation: GenerationFormData['moderation'];
    prompt: string;
    mode: 'generate' | 'edit';
    costDetails: CostDetails | null;
    output_format?: GenerationFormData['output_format'];
    model?: string;
    protocol?: Exclude<ImageProtocol, 'auto'>;
};

type DrawnPoint = {
    x: number;
    y: number;
    size: number;
};

const protocolNames = {
    gpt: 'GPT Images',
    images: 'OpenAI Images',
    seedream: 'Seedream',
    gemini: 'Gemini generateContent',
    chat: 'Chat Completions'
};
function revealResults() {
    requestAnimationFrame(() => {
        if (window.innerWidth < 1024) document.getElementById('results')?.scrollIntoView({ block: 'start' });
    });
}

export default function HomePage() {
    const [protocolOverrides, setProtocolOverrides] = React.useState<Record<string, ImageProtocol>>({});
    React.useEffect(() => {
        queueMicrotask(() => {
            try {
                const saved = JSON.parse(localStorage.getItem('photo-image-protocols') || '{}');
                setProtocolOverrides(
                    Object.fromEntries(Object.entries(saved).filter(([, v]) => isImageProtocol(v))) as Record<
                        string,
                        ImageProtocol
                    >
                );
            } catch {
                /* Optional browser preferences. */
            }
        });
    }, []);
    const [mode, setMode] = React.useState<'generate' | 'edit'>('generate');
    const [isPasswordRequiredByBackend, setIsPasswordRequiredByBackend] = React.useState<boolean | null>(null);
    const [clientPasswordHash, setClientPasswordHash] = React.useState<string | null>(null);
    const [isLoading, setIsLoading] = React.useState(false);
    const { language, setLanguage, t } = useI18n();
    const [modelRefreshAt, setModelRefreshAt] = React.useState<number | null>(null);
    const [availableModels, setAvailableModels] = React.useState<string[]>([]);
    const [textModels, setTextModels] = React.useState<string[]>([]);
    const [modelsLoading, setModelsLoading] = React.useState(true);
    const [modelErrors, setModelErrors] = React.useState<{ image: string | null; text: string | null }>({
        image: null,
        text: null
    });
    const [refinerEnabled, setRefinerEnabled] = React.useState(false);
    const [textModel, setTextModel] = React.useState('');
    const [configOpen, setConfigOpen] = React.useState(false);
    const modelsRequestRef = React.useRef<AbortController | null>(null);
    const [promptRefinement, setPromptRefinement] = React.useState<{
        original: string;
        refined: string;
        status: 'idle' | 'refining' | 'preview' | 'sending' | 'completed' | 'error';
    }>({ original: '', refined: '', status: 'idle' });
    const [workflowTiming, setWorkflowTiming] = React.useState<WorkflowTiming | null>(null);
    const [generationStartTime, setGenerationStartTime] = React.useState<number | null>(null);
    const [isSendingToEdit, setIsSendingToEdit] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);
    const [latestImageBatch, setLatestImageBatch] = React.useState<{ path: string; filename: string }[] | null>(null);
    const [imageOutputView, setImageOutputView] = React.useState<'grid' | number>('grid');
    const [history, setHistory] = React.useState<HistoryMetadata[]>([]);
    const [isInitialLoad, setIsInitialLoad] = React.useState(true);
    const blobUrlCacheRef = React.useRef<Map<string, string>>(new Map());
    const [isPasswordDialogOpen, setIsPasswordDialogOpen] = React.useState(false);
    const [passwordDialogContext, setPasswordDialogContext] = React.useState<'initial' | 'retry'>('initial');
    const requestInFlight = React.useRef(false);
    const [taskModels, setTaskModels] = React.useState({ image: '', text: '' });
    const [skipDeleteConfirmation, setSkipDeleteConfirmation] = React.useState<boolean>(false);
    const [itemToDeleteConfirm, setItemToDeleteConfirm] = React.useState<HistoryMetadata | null>(null);
    const [dialogCheckboxStateSkipConfirm, setDialogCheckboxStateSkipConfirm] = React.useState<boolean>(false);

    const allDbImages = useLiveQuery<ImageRecord[] | undefined>(() => db.images.toArray(), []);

    const [editImageFiles, setEditImageFiles] = React.useState<File[]>([]);
    const [editSourceImagePreviewUrls, setEditSourceImagePreviewUrls] = React.useState<string[]>([]);
    const editPreviewUrlsRef = React.useRef<Set<string>>(new Set());

    React.useEffect(() => {
        const currentUrls = new Set(editSourceImagePreviewUrls.filter((url) => url.startsWith('blob:')));
        editPreviewUrlsRef.current.forEach((url) => {
            if (!currentUrls.has(url)) URL.revokeObjectURL(url);
        });
        editPreviewUrlsRef.current = currentUrls;
    }, [editSourceImagePreviewUrls]);

    React.useEffect(
        () => () => {
            editPreviewUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
            editPreviewUrlsRef.current.clear();
        },
        []
    );
    const [editPrompt, setEditPrompt] = React.useState('');
    const [editN, setEditN] = React.useState([1]);
    const [editSize, setEditSize] = React.useState<EditingFormData['size']>('auto');
    const [editCustomWidth, setEditCustomWidth] = React.useState<number>(1024);
    const [editCustomHeight, setEditCustomHeight] = React.useState<number>(1024);
    const [editQuality, setEditQuality] = React.useState<EditingFormData['quality']>('auto');
    const [editBrushSize, setEditBrushSize] = React.useState([20]);
    const [editShowMaskEditor, setEditShowMaskEditor] = React.useState(false);
    const [editGeneratedMaskFile, setEditGeneratedMaskFile] = React.useState<File | null>(null);
    const [editIsMaskSaved, setEditIsMaskSaved] = React.useState(false);
    const [editOriginalImageSize, setEditOriginalImageSize] = React.useState<{ width: number; height: number } | null>(
        null
    );
    const [editDrawnPoints, setEditDrawnPoints] = React.useState<DrawnPoint[]>([]);
    const [editMaskPreviewUrl, setEditMaskPreviewUrl] = React.useState<string | null>(null);

    const [genModel, setGenModel] = React.useState<GenerationFormData['model']>('gpt-image-2');
    const [genPrompt, setGenPrompt] = React.useState('');
    const [genN, setGenN] = React.useState([1]);
    const [genSize, setGenSize] = React.useState<GenerationFormData['size']>('auto');
    const [genCustomWidth, setGenCustomWidth] = React.useState<number>(1024);
    const [genCustomHeight, setGenCustomHeight] = React.useState<number>(1024);
    const [genQuality, setGenQuality] = React.useState<GenerationFormData['quality']>('auto');
    const [genOutputFormat, setGenOutputFormat] = React.useState<GenerationFormData['output_format']>('png');
    const [genCompression, setGenCompression] = React.useState([100]);
    const [genBackground, setGenBackground] = React.useState<GenerationFormData['background']>('auto');
    const [genModeration, setGenModeration] = React.useState<GenerationFormData['moderation']>('auto');

    const [editModel, setEditModel] = React.useState<EditingFormData['model']>('gpt-image-2');
    const genCaps = imageCapabilities(genModel, protocolOverrides[genModel]);
    const editCaps = imageCapabilities(editModel, protocolOverrides[editModel]);
    const activeModel = mode === 'generate' ? genModel : editModel;
    const activeCaps = mode === 'generate' ? genCaps : editCaps;
    const refreshModels = React.useCallback(async () => {
        modelsRequestRef.current?.abort();
        const controller = new AbortController();
        modelsRequestRef.current = controller;
        setModelsLoading(true);
        try {
            const response = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/models', {
                cache: 'no-store',
                signal: controller.signal
            });
            if (!response.ok) throw new Error('Unable to fetch models');
            const data = await response.json();
            if (controller.signal.aborted) return;
            const imageList: string[] = [
                ...new Set<string>((data.imageModels || []).filter((m: unknown) => typeof m === 'string' && m))
            ];
            const textList: string[] = [
                ...new Set<string>((data.textModels || []).filter((m: unknown) => typeof m === 'string' && m))
            ];
            setAvailableModels(imageList);
            setTextModels(textList);
            setGenModel((current) =>
                imageList.includes(current)
                    ? current
                    : imageList.find((m) => m === 'gpt-image-2') ||
                      imageList.find((m) => m.startsWith('gpt-image')) ||
                      imageList[0] ||
                      ''
            );
            setEditModel((current) =>
                imageList.includes(current)
                    ? current
                    : imageList.find((m) => m === 'gpt-image-2') ||
                      imageList.find((m) => m.startsWith('gpt-image')) ||
                      imageList[0] ||
                      ''
            );
            setRefinerEnabled(!!data.refinerEnabled);
            setTextModel(data.textModel || '');
            setModelErrors({ image: data.errors?.image || null, text: data.errors?.text || null });
            setModelRefreshAt(Date.now());
        } catch {
            if (controller.signal.aborted) return;
            setAvailableModels([]);
            setTextModels([]);
            setGenModel('');
            setEditModel('');
            setModelErrors({
                image: 'Model list unavailable or timed out',
                text: 'Model list unavailable or timed out'
            });
        } finally {
            if (!controller.signal.aborted) setModelsLoading(false);
        }
    }, []);
    React.useEffect(() => {
        const refresh = () => {
            if (!requestInFlight.current && document.visibilityState === 'visible') void refreshModels();
        };
        let cancelled = false;
        queueMicrotask(() => {
            if (!cancelled) void refreshModels();
        });
        const timer = window.setInterval(refresh, 300000);
        return () => {
            cancelled = true;
            clearInterval(timer);
            modelsRequestRef.current?.abort();
        };
    }, [refreshModels]);

    // Streaming state (shared between generate and edit modes)
    const [enableStreaming, setEnableStreaming] = React.useState(false);
    const [partialImages, setPartialImages] = React.useState<1 | 2 | 3>(2);
    // Streaming preview images (base64 data URLs for partial images during streaming)
    const [streamingPreviewImages, setStreamingPreviewImages] = React.useState<Map<number, string>>(new Map());

    const getImageSrc = React.useCallback(
        (filename: string): string | undefined => {
            const cached = blobUrlCacheRef.current.get(filename);
            if (cached) return cached;

            const record = allDbImages?.find((img) => img.filename === filename);
            if (record?.blob) {
                const url = URL.createObjectURL(record.blob);
                blobUrlCacheRef.current.set(filename, url);
                return url;
            }

            return undefined;
        },
        [allDbImages]
    );

    React.useEffect(() => {
        const cache = blobUrlCacheRef.current;
        return () => {
            cache.forEach((url) => URL.revokeObjectURL(url));
            cache.clear();
        };
    }, []);

    React.useEffect(() => {
        let cancelled = false;

        queueMicrotask(() => {
            if (cancelled) return;

            try {
                const storedHistory = localStorage.getItem('openaiImageHistory');
                if (storedHistory) {
                    const parsedHistory: HistoryMetadata[] = JSON.parse(storedHistory);
                    if (Array.isArray(parsedHistory)) {
                        setHistory(parsedHistory);
                    } else {
                        console.warn('Invalid history data found in localStorage.');
                        localStorage.removeItem('openaiImageHistory');
                    }
                }
            } catch (e) {
                console.error('Failed to load or parse history from localStorage:', e);
                localStorage.removeItem('openaiImageHistory');
            }
            setIsInitialLoad(false);
        });

        return () => {
            cancelled = true;
        };
    }, []);

    React.useEffect(() => {
        const fetchAuthStatus = async () => {
            try {
                const response = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/auth-status');
                if (!response.ok) {
                    throw new Error('Failed to fetch auth status');
                }
                const data = await response.json();
                setIsPasswordRequiredByBackend(data.passwordRequired);
            } catch (error) {
                console.error('Error fetching auth status:', error);
                setIsPasswordRequiredByBackend(false);
            }
        };

        fetchAuthStatus();

        let cancelled = false;
        queueMicrotask(() => {
            if (cancelled) return;

            const storedHash = localStorage.getItem('clientPasswordHash');
            if (storedHash) {
                setClientPasswordHash(storedHash);
            }
        });

        return () => {
            cancelled = true;
        };
    }, []);

    React.useEffect(() => {
        if (!isInitialLoad) {
            try {
                localStorage.setItem('openaiImageHistory', JSON.stringify(history));
            } catch (e) {
                console.error('Failed to save history to localStorage:', e);
            }
        }
    }, [history, isInitialLoad]);

    React.useEffect(() => {
        let cancelled = false;

        queueMicrotask(() => {
            if (cancelled) return;

            const storedPref = localStorage.getItem('imageGenSkipDeleteConfirm');
            if (storedPref === 'true') {
                setSkipDeleteConfirmation(true);
            } else if (storedPref === 'false') {
                setSkipDeleteConfirmation(false);
            }
        });

        return () => {
            cancelled = true;
        };
    }, []);

    React.useEffect(() => {
        localStorage.setItem('imageGenSkipDeleteConfirm', String(skipDeleteConfirmation));
    }, [skipDeleteConfirmation]);

    async function sha256Client(text: string): Promise<string> {
        const encoder = new TextEncoder();
        const data = encoder.encode(text);
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        const hashHex = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
        return hashHex;
    }

    const handleSavePassword = async (password: string) => {
        if (!password.trim()) {
            setError(t('密码不能为空。', 'Password cannot be empty.'));
            return;
        }
        try {
            const hash = await sha256Client(password);
            localStorage.setItem('clientPasswordHash', hash);
            setClientPasswordHash(hash);
            setError(null);
            setIsPasswordDialogOpen(false);
        } catch (e) {
            console.error('Error hashing password:', e);
            setError(t('密码处理失败，请重试。', 'Could not process the password. Please try again.'));
        }
    };

    const handleOpenPasswordDialog = () => {
        setPasswordDialogContext('initial');
        setIsPasswordDialogOpen(true);
    };

    const handleApiCall = async (formData: GenerationFormData | EditingFormData) => {
        if (requestInFlight.current || isSendingToEdit) return;
        if (!availableModels.includes(formData.model)) {
            setError(
                t(
                    '请先在设置中连接图片 API 并选择有效模型。',
                    'Connect the image API in Settings and select an available model first.'
                )
            );
            setConfigOpen(true);
            return;
        }
        if (refinerEnabled && (!textModel || !textModels.includes(textModel))) {
            setError(
                t(
                    '请在设置中选择 API 支持的文本模型，再保存配置。',
                    'Select an available text model in Settings and save the configuration.'
                )
            );
            setConfigOpen(true);
            return;
        }
        if (isPasswordRequiredByBackend && !clientPasswordHash) {
            handleOpenPasswordDialog();
            return;
        }
        const original = formData.prompt.trim();
        const editing = 'imageFiles' in formData;
        const taskMode = editing ? 'edit' : 'generate';
        const requested = protocolOverrides[formData.model] ?? 'auto';
        const support = imageCapabilities(formData.model, requested);
        const passwordHash = isPasswordRequiredByBackend ? clientPasswordHash : null;
        const start = performance.now();
        let timing: WorkflowTiming = { total: { start }, ...(refinerEnabled ? { refinement: { start } } : {}) };
        requestInFlight.current = true;
        setWorkflowTiming(timing);
        setTaskModels({ image: formData.model, text: refinerEnabled ? textModel : '' });
        setGenerationStartTime(start);
        setError(null);
        setIsLoading(true);
        setStreamingPreviewImages(new Map());
        setPromptRefinement({ original, refined: '', status: refinerEnabled ? 'refining' : 'sending' });
        const base = process.env.NEXT_PUBLIC_BASE_PATH || '';
        try {
            let prompt = original;
            if (refinerEnabled) {
                const response = await fetch(base + '/api/prompt-refine', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        prompt: original,
                        mode: taskMode,
                        passwordHash,
                        referenceCount: editing ? formData.imageFiles.length : 0
                    })
                });
                const result = await response.json().catch(() => null);
                if (!response.ok || typeof result?.prompt !== 'string' || !result.prompt.trim()) {
                    throw new ImageResponseError(
                        t(
                            '提示词整理失败，请检查文本接口和模型设置。',
                            'Prompt refinement failed. Check the text API and model settings.'
                        ),
                        result?.code
                    );
                }
                prompt = result.prompt.trim();
                timing = { ...timing, refinement: { start, end: performance.now() } };
            }
            setPromptRefinement({ original, refined: prompt, status: 'sending' });
            timing = { ...timing, image: { start: performance.now() } };
            setWorkflowTiming(timing);
            const response = await fetch(base + '/api/images', {
                method: 'POST',
                headers: { 'X-Image-Response': 'path' },
                body: imageForm({ ...formData, prompt }, requested, enableStreaming ? partialImages : 0, passwordHash)
            });
            const { images, usage } = await readImageResponse(
                response,
                (index, url) => {
                    setStreamingPreviewImages((current) => new Map(current).set(index, url));
                },
                t
            );
            timing = { ...timing, image: { start: timing.image!.start, end: performance.now() } };
            const records = images
                .filter((image) => !image.path)
                .map((image) => ({
                    filename: image.filename,
                    blob: new Blob([Uint8Array.from(atob(image.b64_json!), (c) => c.charCodeAt(0))], {
                        type: 'image/' + image.output_format
                    })
                }));
            if (records.length) {
                try {
                    await db.transaction('rw', db.images, () => db.images.bulkPut(records));
                } catch {
                    throw new ImageResponseError(
                        t(
                            '浏览器未能保存图片，请检查可用空间和站点存储权限。',
                            'Could not save images. Check browser storage permissions and free space.'
                        )
                    );
                }
                records.forEach(({ filename, blob }) =>
                    blobUrlCacheRef.current.set(filename, URL.createObjectURL(blob))
                );
            }
            const batch = images.map(({ filename, path }) => ({
                filename,
                path: path || blobUrlCacheRef.current.get(filename)!
            }));
            const end = performance.now();
            timing = finishTiming(timing, end);
            const entry: HistoryMetadata = {
                timestamp: Date.now(),
                images: images.map(({ filename }) => ({ filename })),
                storageModeUsed: records.length ? 'indexeddb' : 'fs',
                durationMs: end - start,
                refinementMs: timing.refinement ? timing.refinement.end! - start : 0,
                imageRequestMs: timing.image!.end! - timing.image!.start,
                quality: support.gpt ? formData.quality : 'auto',
                background: !editing && support.canBackground ? formData.background : 'auto',
                moderation: !editing && support.gpt ? formData.moderation : 'auto',
                output_format: images[0].output_format,
                prompt,
                mode: taskMode,
                costDetails: support.gpt && usage ? calculateApiCost(usage, formData.model) : null,
                model: formData.model,
                protocol: support.protocol
            };
            setLatestImageBatch(batch);
            setImageOutputView(batch.length > 1 ? 'grid' : 0);
            setHistory((previous) => [entry, ...previous]);
            setPromptRefinement((value) => ({ ...value, status: 'completed' }));
            revealResults();
        } catch (err) {
            timing = finishTiming(timing, performance.now());
            if (err instanceof ImageResponseError && err.code === 'password_required') {
                setIsPasswordRequiredByBackend(true);
                setPasswordDialogContext('retry');
                setIsPasswordDialogOpen(true);
            }
            setError(
                err instanceof ImageResponseError
                    ? err.message
                    : t(
                          '连接中断，请先查看服务商任务记录，再决定是否重试。',
                          'Connection interrupted. Check the provider task history before retrying.'
                      )
            );
            setPromptRefinement((value) => ({ ...value, status: 'error' }));
            revealResults();
        } finally {
            requestInFlight.current = false;
            setIsLoading(false);
            setWorkflowTiming(timing);
            setStreamingPreviewImages(new Map());
            setGenerationStartTime(null);
        }
    };

    const handleHistorySelect = React.useCallback(
        (item: HistoryMetadata) => {
            const batch = item.images.flatMap(({ filename }) => {
                const path =
                    item.storageModeUsed === 'indexeddb'
                        ? getImageSrc(filename)
                        : (process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/image/' + filename;
                return path ? [{ filename, path }] : [];
            });
            setError(
                batch.length === item.images.length
                    ? null
                    : t('部分历史图片无法加载，可能已被清理。', 'Some saved images are no longer available.')
            );
            setLatestImageBatch(batch.length ? batch : null);
            setImageOutputView(batch.length > 1 ? 'grid' : 0);
            setPromptRefinement({ original: '', refined: '', status: 'idle' });
            requestAnimationFrame(() => document.getElementById('results')?.scrollIntoView({ block: 'nearest' }));
        },
        [getImageSrc, t]
    );

    const handleClearHistory = React.useCallback(async () => {
        const confirmationMessage = history.some((item) => item.storageModeUsed === 'indexeddb')
            ? t(
                  '确定清空所有历史记录及浏览器保存的图片吗？此操作无法撤销。',
                  'Clear all history and images saved in this browser? This cannot be undone.'
              )
            : t('确定清空全部历史记录吗？此操作无法撤销。', 'Clear all history? This cannot be undone.');

        if (window.confirm(confirmationMessage)) {
            setHistory([]);
            setLatestImageBatch(null);
            setImageOutputView('grid');
            setError(null);

            try {
                localStorage.removeItem('openaiImageHistory');

                if (history.some((item) => item.storageModeUsed === 'indexeddb')) {
                    await db.images.clear();
                    blobUrlCacheRef.current.forEach((url) => URL.revokeObjectURL(url));
                    blobUrlCacheRef.current.clear();
                }
            } catch (e) {
                console.error('Failed during history clearing:', e);
                setError(`Failed to clear history: ${e instanceof Error ? e.message : String(e)}`);
            }
        }
    }, [t, history]);

    const handleSendToEdit = async (filename: string) => {
        if (isSendingToEdit) return;
        setIsSendingToEdit(true);
        setError(null);

        const alreadyExists = editImageFiles.some((file) => file.name === filename);
        if (alreadyExists) {
            setMode('edit');
            setIsSendingToEdit(false);
            return;
        }

        if (editImageFiles.length >= MAX_REFERENCES) {
            setError(t('最多添加 10 张参考图。', 'You can add up to 10 references.'));
            setIsSendingToEdit(false);
            return;
        }

        try {
            const path = latestImageBatch?.find((item) => item.filename === filename)?.path;
            if (!path) throw new Error();
            const response = await fetch(path);
            if (!response.ok) throw new Error();
            const blob = await response.blob();
            const newFile = new File([blob], filename, { type: blob.type });
            const newPreviewUrl = URL.createObjectURL(blob);

            setEditImageFiles((files) => [...files, newFile]);
            setEditSourceImagePreviewUrls((urls) => [...urls, newPreviewUrl]);
            setMode('edit');
            requestAnimationFrame(() => document.getElementById('edit-prompt')?.focus());
        } catch (err: unknown) {
            console.error('Error sending image to edit:', err);
            const errorMessage = t('图片无法送入编辑区。', 'Could not send the image to the editor.');
            setError(errorMessage);
        } finally {
            setIsSendingToEdit(false);
        }
    };

    const executeDeleteItem = React.useCallback(
        async (item: HistoryMetadata) => {
            if (!item) return;
            setError(null);

            const { images: imagesInEntry, storageModeUsed, timestamp } = item;
            const filenamesToDelete = imagesInEntry.map((img) => img.filename);

            try {
                if (storageModeUsed === 'indexeddb') {
                    await db.images.where('filename').anyOf(filenamesToDelete).delete();
                    filenamesToDelete.forEach((fn) => {
                        const url = blobUrlCacheRef.current.get(fn);
                        if (url) URL.revokeObjectURL(url);
                        blobUrlCacheRef.current.delete(fn);
                    });
                } else if (storageModeUsed === 'fs') {
                    const apiPayload: { filenames: string[]; passwordHash?: string } = {
                        filenames: filenamesToDelete
                    };
                    if (isPasswordRequiredByBackend && clientPasswordHash) {
                        apiPayload.passwordHash = clientPasswordHash;
                    }

                    const response = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/image-delete', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(apiPayload)
                    });

                    const result = await response.json();
                    if (
                        response.status === 207 &&
                        result.results?.some(
                            (item: { success: boolean; error?: string }) =>
                                !item.success && item.error !== 'File not found.'
                        )
                    ) {
                        throw new Error(
                            t(
                                '部分文件未删除，请检查图片目录的写入权限。',
                                'Could not delete all files. Check permissions on the image directory.'
                            )
                        );
                    }
                    if (!response.ok) {
                        throw new Error(result.error || `API deletion failed with status ${response.status}`);
                    }
                }

                setHistory((prevHistory) => prevHistory.filter((h) => h.timestamp !== timestamp));
                setLatestImageBatch((prev) =>
                    prev && prev.some((img) => filenamesToDelete.includes(img.filename)) ? null : prev
                );
            } catch (e: unknown) {
                console.error('Error during item deletion:', e);
                setError(e instanceof Error ? e.message : t('删除时发生错误。', 'An error occurred while deleting.'));
            } finally {
                setItemToDeleteConfirm(null);
            }
        },
        [isPasswordRequiredByBackend, clientPasswordHash, t]
    );

    const handleRequestDeleteItem = React.useCallback(
        (item: HistoryMetadata) => {
            if (!skipDeleteConfirmation) {
                setDialogCheckboxStateSkipConfirm(skipDeleteConfirmation);
                setItemToDeleteConfirm(item);
            } else {
                executeDeleteItem(item);
            }
        },
        [skipDeleteConfirmation, executeDeleteItem]
    );

    const handleConfirmDeletion = React.useCallback(() => {
        if (itemToDeleteConfirm) {
            executeDeleteItem(itemToDeleteConfirm);
            setSkipDeleteConfirmation(dialogCheckboxStateSkipConfirm);
        }
    }, [itemToDeleteConfirm, executeDeleteItem, dialogCheckboxStateSkipConfirm]);

    const handleCancelDeletion = React.useCallback(() => {
        setItemToDeleteConfirm(null);
    }, []);

    return (
        <main className='flex min-h-screen flex-col items-center bg-[#090a0c] px-3 py-5 text-white sm:px-6 lg:px-10'>
            <PasswordDialog
                isOpen={isPasswordDialogOpen}
                onOpenChange={setIsPasswordDialogOpen}
                onSave={handleSavePassword}
                title={
                    passwordDialogContext === 'retry'
                        ? t('需要密码', 'Password required')
                        : t('配置密码', 'Configure password')
                }
                description={
                    passwordDialogContext === 'retry'
                        ? t('保存正确的访问密码后，请重新提交。', 'Save the correct password and submit again.')
                        : t('设置请求使用的密码。', 'Set the password to use for requests.')
                }
            />
            <div className='w-full max-w-screen-2xl space-y-4'>
                <header className='flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4'>
                    <div className='flex items-center gap-3'>
                        <div className='rounded-2xl bg-sky-400/10 p-3 text-sky-300'>
                            <Sparkles size={22} />
                        </div>
                        <h1 className='text-xl font-semibold tracking-tight'>{t('图片工作台', 'Image Studio')}</h1>
                    </div>
                    <div className='flex max-w-full flex-wrap items-center gap-0.5 rounded-2xl border border-white/10 bg-white/[0.04] p-1'>
                        <button
                            type='button'
                            className='flex items-center gap-2 rounded-xl px-2 py-2 text-sm text-white/70 transition-colors hover:bg-white/10 hover:text-white'
                            onClick={() => setLanguage(language === 'zh' ? 'en' : 'zh')}
                            aria-label={t('切换为英文', 'Switch to Chinese')}>
                            <Languages size={16} />
                            <span>{language === 'zh' ? 'English' : '中文'}</span>
                        </button>
                        <button
                            type='button'
                            disabled={modelsLoading || isLoading}
                            onClick={() => void refreshModels()}
                            title={t('刷新模型列表', 'Refresh models')}
                            aria-label={t('刷新模型列表', 'Refresh models')}
                            className='rounded-xl p-2.5 text-white/60 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40'>
                            <RefreshCw size={16} className={modelsLoading ? 'animate-spin' : ''} />
                        </button>
                        <span className='mx-1 h-5 w-px bg-white/10' />
                        <button
                            type='button'
                            onClick={() => setConfigOpen(true)}
                            className='flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-sm font-medium transition-colors hover:bg-white/15'>
                            <Settings2 size={16} />
                            {t('设置', 'Settings')}
                        </button>
                        <Link
                            href='/chat'
                            className='flex items-center gap-2 rounded-xl px-2 py-2 text-sm text-white/70 transition-colors hover:bg-white/10 hover:text-white'>
                            <MessageSquareText size={16} />
                            {t('聊天', 'Chat')}
                        </Link>
                    </div>
                </header>
                <SettingsDialog
                    open={configOpen}
                    onOpenChange={setConfigOpen}
                    onSaved={refreshModels}
                    imageModels={availableModels}
                    textModels={textModels}
                    modelsLoading={modelsLoading}
                    modelErrors={modelErrors}
                    onRefresh={refreshModels}
                    busy={isLoading}
                />
                {availableModels.length === 0 && !modelsLoading ? (
                    <div
                        role='status'
                        className='flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-300/20 bg-sky-400/5 px-4 py-3 text-sm text-sky-100'>
                        <span>
                            {modelErrors.image
                                ? t(modelErrors.image)
                                : t(
                                      '尚未获取到图片模型，请检查接口地址和模型权限。',
                                      'No image models found. Check the API URL and model permissions.'
                                  )}
                        </span>
                        <button
                            type='button'
                            onClick={() => setConfigOpen(true)}
                            className='rounded-lg bg-sky-300 px-3 py-2 font-medium text-black'>
                            {t('连接图片 API', 'Connect image API')}
                        </button>
                    </div>
                ) : (
                    <div
                        className='flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-300'
                        aria-live='polite'>
                        <div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
                            <span className='inline-flex items-center gap-2'>
                                <span className='h-1.5 w-1.5 rounded-full bg-sky-300' />
                                {modelsLoading
                                    ? t('同步模型中…', 'Syncing models…')
                                    : t('图片模型', 'Image models') + ' · ' + availableModels.length}
                            </span>
                            <span>
                                {refinerEnabled
                                    ? t('提示词整理已开启', 'Refiner on')
                                    : t('使用原始提示词', 'Original prompt')}
                            </span>
                            {modelRefreshAt && (
                                <span className='hidden text-zinc-400 xl:inline'>
                                    {t('同步于', 'Synced')}{' '}
                                    {new Date(modelRefreshAt).toLocaleTimeString(language === 'zh' ? 'zh-CN' : 'en-US')}
                                </span>
                            )}
                        </div>
                        {activeModel && (
                            <label className='flex min-w-0 flex-wrap items-center gap-2'>
                                {t('图片协议', 'Protocol')}
                                <select
                                    disabled={isLoading}
                                    className='max-w-full rounded-lg border border-white/15 bg-[#13161a] px-2 py-2 text-white'
                                    value={protocolOverrides[activeModel] ?? 'auto'}
                                    onChange={(event) => {
                                        const value = event.target.value;
                                        if (!isImageProtocol(value)) return;
                                        const next = { ...protocolOverrides, [activeModel]: value };
                                        setProtocolOverrides(next);
                                        try {
                                            localStorage.setItem('photo-image-protocols', JSON.stringify(next));
                                        } catch {
                                            /* Keep in memory. */
                                        }
                                    }}>
                                    {IMAGE_PROTOCOLS.map((p) => (
                                        <option key={p} value={p}>
                                            {p === 'auto'
                                                ? t('自动', 'Auto') + ' · ' + protocolNames[activeCaps.protocol]
                                                : protocolNames[p]}
                                        </option>
                                    ))}
                                </select>
                                {activeCaps.maxCount === 1 && <span>{t('单张', 'Single image')}</span>}
                            </label>
                        )}
                    </div>
                )}
                <WorkflowPanel
                    key={workflowTiming?.total.start}
                    timing={workflowTiming}
                    state={promptRefinement}
                    refinerEnabled={!!taskModels.text}
                    imageModel={taskModels.image}
                    textModel={taskModels.text}
                />
                <div className='grid grid-cols-1 gap-5 lg:grid-cols-2'>
                    <div className='relative flex min-w-0 flex-col lg:h-[72vh] lg:min-h-[610px]'>
                        <div className={mode === 'generate' ? 'block h-full w-full' : 'hidden'}>
                            <GenerationForm
                                caps={genCaps}
                                onSubmit={handleApiCall}
                                isLoading={isLoading || isSendingToEdit}
                                currentMode={mode}
                                onModeChange={setMode}
                                isPasswordRequiredByBackend={isPasswordRequiredByBackend}
                                clientPasswordHash={clientPasswordHash}
                                onOpenPasswordDialog={handleOpenPasswordDialog}
                                model={genModel}
                                availableModels={availableModels}
                                setModel={setGenModel}
                                prompt={genPrompt}
                                setPrompt={setGenPrompt}
                                n={genN}
                                setN={setGenN}
                                size={genSize}
                                setSize={setGenSize}
                                customWidth={genCustomWidth}
                                setCustomWidth={setGenCustomWidth}
                                customHeight={genCustomHeight}
                                setCustomHeight={setGenCustomHeight}
                                quality={genQuality}
                                setQuality={setGenQuality}
                                outputFormat={genOutputFormat}
                                setOutputFormat={setGenOutputFormat}
                                compression={genCompression}
                                setCompression={setGenCompression}
                                background={genBackground}
                                setBackground={setGenBackground}
                                moderation={genModeration}
                                setModeration={setGenModeration}
                                enableStreaming={enableStreaming}
                                setEnableStreaming={setEnableStreaming}
                                partialImages={partialImages}
                                setPartialImages={setPartialImages}
                            />
                        </div>
                        <div className={mode === 'edit' ? 'block h-full w-full' : 'hidden'}>
                            <EditingForm
                                caps={editCaps}
                                onSubmit={handleApiCall}
                                isLoading={isLoading || isSendingToEdit}
                                currentMode={mode}
                                onModeChange={setMode}
                                isPasswordRequiredByBackend={isPasswordRequiredByBackend}
                                clientPasswordHash={clientPasswordHash}
                                onOpenPasswordDialog={handleOpenPasswordDialog}
                                editModel={editModel}
                                availableModels={availableModels}
                                setEditModel={setEditModel}
                                imageFiles={editImageFiles}
                                sourceImagePreviewUrls={editSourceImagePreviewUrls}
                                setImageFiles={setEditImageFiles}
                                setSourceImagePreviewUrls={setEditSourceImagePreviewUrls}
                                maxImages={MAX_REFERENCES}
                                editPrompt={editPrompt}
                                setEditPrompt={setEditPrompt}
                                editN={editN}
                                setEditN={setEditN}
                                editSize={editSize}
                                setEditSize={setEditSize}
                                editCustomWidth={editCustomWidth}
                                setEditCustomWidth={setEditCustomWidth}
                                editCustomHeight={editCustomHeight}
                                setEditCustomHeight={setEditCustomHeight}
                                editQuality={editQuality}
                                setEditQuality={setEditQuality}
                                editBrushSize={editBrushSize}
                                setEditBrushSize={setEditBrushSize}
                                editShowMaskEditor={editShowMaskEditor}
                                setEditShowMaskEditor={setEditShowMaskEditor}
                                editGeneratedMaskFile={editGeneratedMaskFile}
                                setEditGeneratedMaskFile={setEditGeneratedMaskFile}
                                editIsMaskSaved={editIsMaskSaved}
                                setEditIsMaskSaved={setEditIsMaskSaved}
                                editOriginalImageSize={editOriginalImageSize}
                                setEditOriginalImageSize={setEditOriginalImageSize}
                                editDrawnPoints={editDrawnPoints}
                                setEditDrawnPoints={setEditDrawnPoints}
                                editMaskPreviewUrl={editMaskPreviewUrl}
                                setEditMaskPreviewUrl={setEditMaskPreviewUrl}
                                enableStreaming={enableStreaming}
                                setEnableStreaming={setEnableStreaming}
                                partialImages={partialImages}
                                setPartialImages={setPartialImages}
                            />
                        </div>
                    </div>
                    <div id='results' className='flex min-w-0 scroll-mt-4 flex-col lg:h-[72vh] lg:min-h-[610px]'>
                        {error && (
                            <Alert className='mb-4 border-red-400/40 bg-red-900/20 text-red-200'>
                                <AlertTitle className='text-red-200'>{t('错误', 'Error')}</AlertTitle>
                                <AlertDescription className='text-red-200'>{t(error)}</AlertDescription>
                            </Alert>
                        )}
                        <ImageOutput
                            imageBatch={latestImageBatch}
                            viewMode={imageOutputView}
                            onViewChange={setImageOutputView}
                            altText={
                                error && latestImageBatch
                                    ? t('上一次的结果', 'Previous result')
                                    : t('生成结果', 'Generated image')
                            }
                            isLoading={isLoading || isSendingToEdit}
                            loadingStartTime={generationStartTime}
                            onSendToEdit={handleSendToEdit}
                            currentMode={mode}
                            baseImagePreviewUrl={editSourceImagePreviewUrls[0] || null}
                            streamingPreviewImages={streamingPreviewImages}
                        />
                    </div>
                </div>

                <div className='min-w-0'>
                    <HistoryPanel
                        history={history}
                        busy={isLoading || isSendingToEdit}
                        onReuse={(prompt) => {
                            if (mode === 'generate') setGenPrompt(prompt);
                            else setEditPrompt(prompt);
                            requestAnimationFrame(() => {
                                const field = document.getElementById(mode === 'generate' ? 'prompt' : 'edit-prompt');
                                field?.focus();
                                field?.scrollIntoView({ block: 'center' });
                            });
                        }}
                        onSelectImage={handleHistorySelect}
                        onClearHistory={handleClearHistory}
                        getImageSrc={getImageSrc}
                        onDeleteItemRequest={handleRequestDeleteItem}
                        itemPendingDeleteConfirmation={itemToDeleteConfirm}
                        onConfirmDeletion={handleConfirmDeletion}
                        onCancelDeletion={handleCancelDeletion}
                        deletePreferenceDialogValue={dialogCheckboxStateSkipConfirm}
                        onDeletePreferenceDialogChange={setDialogCheckboxStateSkipConfirm}
                    />
                </div>
            </div>
        </main>
    );
}
