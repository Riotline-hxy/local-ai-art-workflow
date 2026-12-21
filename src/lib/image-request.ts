import { imageCapabilities, isImageProtocol, MAX_REFERENCES, REFERENCE_TYPES } from './image-protocol';
import { validateGptImage2Size } from './size-utils';

export class InvalidImageRequest extends Error {}

function invalid(message: string): never {
    throw new InvalidImageRequest(message);
}

function field(form: FormData, name: string, fallback = '') {
    const value = form.get(name);
    if (value === null) return fallback;
    if (typeof value !== 'string' || form.getAll(name).length !== 1) invalid('Invalid field: ' + name);
    return value.trim();
}

function choice<T extends string>(form: FormData, name: string, values: readonly T[], fallback: T): T {
    const value = field(form, name, fallback);
    return values.find((item) => item === value) ?? invalid('Invalid option: ' + name);
}

function integer(form: FormData, name: string, fallback: number, min: number, max: number) {
    const raw = field(form, name, String(fallback));
    const value = Number(raw);
    if (!/^\d+$/.test(raw) || value < min || value > max)
        invalid('Invalid ' + name + ': expected ' + min + '–' + max + '.');
    return value;
}

async function validateFile(file: File, mask = false) {
    const bytes = await file.slice(0, 12).arrayBuffer();
    const signature = String.fromCharCode(...new Uint8Array(bytes));
    const mime = signature.startsWith('\x89PNG\r\n\x1a\n')
        ? 'image/png'
        : signature.startsWith('\xff\xd8\xff')
          ? 'image/jpeg'
          : signature.startsWith('RIFF') && signature.slice(8, 12) === 'WEBP'
            ? 'image/webp'
            : '';
    if (
        !REFERENCE_TYPES.includes(mime) ||
        (mask && mime !== 'image/png') ||
        (file.type && file.type !== 'application/octet-stream' && file.type !== mime)
    ) {
        invalid(mask ? 'The mask must be a PNG file.' : 'Use PNG, JPEG or WebP reference images.');
    }
    return file.type === mime ? file : new File([file], file.name, { type: mime });
}

/** Validate before contacting an upstream service. Preserve the submitted reference order. */
export async function parseImageRequest(form: FormData) {
    const mode = choice(form, 'mode', ['generate', 'edit'] as const, 'generate');
    if (!form.has('mode')) invalid('Mode is required.');
    const prompt = field(form, 'prompt');
    if (!prompt) invalid('Prompt is required.');
    const model = field(form, 'model', 'gpt-image-2');
    if (!model || model.length > 256) invalid('Select an image model.');
    const requested = field(form, 'imageProtocol', 'auto');
    if (!isImageProtocol(requested)) invalid('Invalid image protocol.');
    const caps = imageCapabilities(model, requested);
    const n = integer(form, 'n', 1, 1, caps.maxCount);
    const stream = choice(form, 'stream', ['true', 'false'] as const, 'false') === 'true';
    if (stream && (!caps.gpt || n !== 1)) invalid('Live preview requires one GPT image.');
    const partialImages = integer(form, 'partial_images', 2, 1, 3);
    const files: File[] = [];
    for (const [key, value] of form) {
        if (!key.startsWith('image_')) continue;
        if (!/^image_\d+$/.test(key) || form.getAll(key).length !== 1 || !(value instanceof File))
            invalid('Invalid reference image field.');
        files.push(value);
    }
    const mask = form.get('mask');
    if (mode === 'edit' && !caps.canEdit) invalid('This model only supports text to image.');
    if (mode === 'edit' && (!files.length || files.length > MAX_REFERENCES)) invalid('Provide 1–10 reference images.');
    if (mode === 'generate' && files.length) invalid('Reference images require edit mode.');
    if (
        mask !== null &&
        (!(mask instanceof File) || form.getAll('mask').length !== 1 || mode !== 'edit' || !caps.gpt)
    ) {
        invalid('Masks require GPT image editing.');
    }
    const size = caps.canSize ? field(form, 'size', 'auto') : 'auto';
    if (caps.gpt && size !== 'auto') {
        if (!/^\d+x\d+$/.test(size)) invalid('Invalid image size.');
        const [width, height] = size.split('x').map(Number);
        if (caps.customSize && !validateGptImage2Size(width, height).valid) invalid('Invalid image size.');
        if (
            !caps.customSize &&
            /^gpt-image-1(?:[.-]|$)/.test(model) &&
            !['1024x1024', '1536x1024', '1024x1536'].includes(size)
        )
            invalid('Invalid image size.');
    }
    const quality = choice(form, 'quality', ['auto', 'low', 'medium', 'high'] as const, 'auto');
    const outputFormat = choice(form, 'output_format', ['png', 'jpeg', 'webp'] as const, 'png');
    const background = choice(form, 'background', ['auto', 'transparent', 'opaque'] as const, 'auto');
    const moderation = choice(form, 'moderation', ['auto', 'low'] as const, 'auto');
    const compression = form.has('output_compression') ? integer(form, 'output_compression', 100, 0, 100) : undefined;
    if (caps.gpt && background === 'transparent' && (!caps.canBackground || outputFormat === 'jpeg')) {
        invalid('Transparent backgrounds require a compatible model and PNG or WebP.');
    }
    return {
        mode,
        model,
        prompt,
        n,
        size,
        stream,
        partialImages,
        protocol: caps.protocol,
        quality,
        outputFormat,
        background,
        moderation,
        compression,
        images: await Promise.all(files.map((file) => validateFile(file))),
        mask: mask ? await validateFile(mask, true) : undefined
    };
}
