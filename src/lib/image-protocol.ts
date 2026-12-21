export const IMAGE_PROTOCOLS = ['auto', 'gpt', 'images', 'seedream', 'gemini', 'chat'] as const;
export type ImageProtocol = (typeof IMAGE_PROTOCOLS)[number];
export function isImageProtocol(value: unknown): value is ImageProtocol {
    return typeof value === 'string' && (IMAGE_PROTOCOLS as readonly string[]).includes(value);
}
export function resolveImageProtocol(model: string, requested: ImageProtocol = 'auto'): Exclude<ImageProtocol, 'auto'> {
    if (requested !== 'auto') return requested;
    if (/gpt-image/i.test(model)) return 'gpt';
    if (/seedream/i.test(model)) return 'seedream';
    if (/gemini.*image|nano.banana/i.test(model)) return 'gemini';
    return 'images';
}

export const MAX_REFERENCES = 10;
export const REFERENCE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/** Rules implemented by this workbench's adapters, not a provider capability guarantee. */
export function imageCapabilities(model: string, requested: ImageProtocol = 'auto') {
    const protocol = resolveImageProtocol(model, requested);
    const gpt = protocol === 'gpt';
    return {
        protocol,
        gpt,
        maxCount: gpt || protocol === 'images' ? 10 : 1,
        canEdit: !(protocol === 'seedream' && /seedream-3/i.test(model)),
        canSize: gpt || protocol === 'seedream' || (protocol === 'images' && !/grok/i.test(model)),
        customSize: gpt && model === 'gpt-image-2',
        canBackground: gpt && model !== 'gpt-image-2'
    };
}

export type ImageCapabilities = ReturnType<typeof imageCapabilities>;
