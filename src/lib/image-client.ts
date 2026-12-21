import type { calculateApiCost } from './cost-utils';
import { imageCapabilities, type ImageProtocol } from './image-protocol';
import { getPresetDimensions } from './size-utils';
import type { EditingFormData } from '@/components/editing-form';
import type { GenerationFormData } from '@/components/generation-form';

export function imageForm(
    data: GenerationFormData | EditingFormData,
    protocol: ImageProtocol,
    previews: number,
    passwordHash: string | null
) {
    const caps = imageCapabilities(data.model, protocol);
    const form = new FormData();
    form.set('mode', 'imageFiles' in data ? 'edit' : 'generate');
    form.set('imageProtocol', protocol);
    form.set('model', data.model);
    form.set('prompt', data.prompt.trim());
    form.set('n', String(data.n));
    if (passwordHash) form.set('passwordHash', passwordHash);
    if (caps.canSize)
        form.set(
            'size',
            data.size === 'custom' && caps.customSize
                ? data.customWidth + 'x' + data.customHeight
                : (getPresetDimensions(data.size, data.model) ?? 'auto')
        );
    if ('imageFiles' in data) {
        data.imageFiles.forEach((file, index) => form.set('image_' + index, file));
        if (caps.gpt && data.maskFile) form.set('mask', data.maskFile);
    } else if (caps.gpt) {
        form.set('output_format', data.output_format);
        if (data.output_format !== 'png' && data.output_compression !== undefined)
            form.set('output_compression', String(data.output_compression));
        if (caps.canBackground) form.set('background', data.background);
        form.set('moderation', data.moderation);
    }
    if (caps.gpt) {
        form.set('quality', data.quality);
        if (previews && data.n === 1) {
            form.set('stream', 'true');
            form.set('partial_images', String(previews));
        }
    }
    return form;
}

export type ImageResult = {
    images: { filename: string; b64_json?: string; path?: string; output_format: 'png' | 'jpeg' | 'webp' }[];
    usage?: Parameters<typeof calculateApiCost>[0];
};

type Translator = (zh: string, en?: string) => string;

export class ImageResponseError extends Error {
    constructor(
        message: string,
        readonly code?: string
    ) {
        super(message);
    }
}

function responseError(status: number, body: { error?: string; code?: string }, t: Translator) {
    const { code } = body;
    let message =
        typeof body.error === 'string'
            ? t(body.error)
            : t('请求失败，请检查服务连接。', 'Request failed. Check the connection.');
    if (status === 413)
        message = t('上传文件过大，请减少图片数量或压缩后再试。', 'Upload too large. Try fewer or smaller images.');
    else if (code === 'provider_error') {
        if (status === 401 || status === 403)
            message = t(
                '图片服务拒绝访问，请在设置中检查密钥和模型权限。',
                'Check the image API key and model permissions in Settings.'
            );
        else if (status === 429)
            message = t(
                '图片服务已限流，请检查额度或稍后再试。',
                'Image service rate limit reached. Check your quota or try later.'
            );
        else if (status === 404)
            message = t(
                '未找到图片接口，请检查接口地址与所选协议。',
                'Image endpoint not found. Check the Base URL and protocol.'
            );
        else
            message = t(
                '图片服务未返回有效结果，请检查模型、协议与参数。',
                'No valid image result. Check the model, protocol and parameters.'
            );
    } else if (code === 'provider_timeout')
        message = t(
            '图片服务超时，请先检查服务商任务记录。',
            'Request timed out. Check the provider task history before retrying.'
        );
    else if (code === 'empty_result')
        message = t('服务未返回图片，请检查模型和协议。', 'No images returned. Check the model and protocol.');
    else if (code === 'storage_error')
        message = t(
            '图片保存失败，请检查服务器图片目录。',
            'Unable to save the image. Check the server image directory.'
        );
    return new ImageResponseError(message + (status >= 400 ? ' (HTTP ' + status + ')' : ''), code);
}

export async function readImageResponse(
    response: Response,
    preview: (index: number, url: string) => void,
    t: Translator
): Promise<ImageResult> {
    const invalid = () =>
        new ImageResponseError(
            t('图片响应不完整，请检查服务商任务记录。', 'Incomplete image response. Check the provider task history.')
        );
    const requireImages = (result: ImageResult) => {
        if (
            !Array.isArray(result?.images) ||
            result.images.length === 0 ||
            result.images.some(
                (image) =>
                    typeof image?.filename !== 'string' ||
                    !image.filename ||
                    !['png', 'jpeg', 'webp'].includes(image.output_format) ||
                    !(
                        (typeof image.path === 'string' && image.path) ||
                        (typeof image.b64_json === 'string' && image.b64_json)
                    )
            )
        )
            throw invalid();
        return result;
    };
    if (!response.ok || !response.headers.get('content-type')?.includes('text/event-stream')) {
        const result = await response.json().catch(() => null);
        if (!response.ok) throw responseError(response.status, result || {}, t);
        return requireImages(result);
    }
    if (!response.body) throw invalid();
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    try {
        while (true) {
            const { done, value } = await reader.read();
            buffer += done ? '\n\n' : value;
            const frames = buffer.split(/\r?\n\r?\n/);
            buffer = frames.pop() || '';
            for (const frame of frames) {
                const data = frame
                    .split(/\r?\n/)
                    .filter((line) => line.startsWith('data:'))
                    .map((line) => line.slice(5).trimStart())
                    .join('\n');
                if (!data || data === '[DONE]') continue;
                let event;
                try {
                    event = JSON.parse(data);
                } catch {
                    throw invalid();
                }
                if (!event || typeof event !== 'object') throw invalid();
                if (event.type === 'error') throw responseError(event.status ?? 0, event, t);
                if (event.type === 'partial_image' && event.b64_json) {
                    preview(
                        event.index ?? 0,
                        'data:image/' + (event.output_format || 'png') + ';base64,' + event.b64_json
                    );
                }
                if (event.type === 'done') return requireImages(event);
            }
            if (done) throw invalid();
        }
    } finally {
        await reader.cancel().catch(() => {});
    }
}
