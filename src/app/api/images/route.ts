import { callImageAdapter, extractImages, ProviderResponseError, type ImageSource } from '@/lib/image-adapter';
import { InvalidImageRequest, parseImageRequest } from '@/lib/image-request';
import { resolveImage } from '@/lib/image-result';
import { accessDenied, sameSecret } from '@/lib/private-access';
import { getRuntimeConfig } from '@/lib/runtime-config';
import { NextRequest, NextResponse } from 'next/server';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import OpenAI from 'openai';

const outputDir = path.resolve(
    /* turbopackIgnore: true */ process.env.PHOTO_IMAGES_DIR || path.join(process.cwd(), 'generated-images')
);
const storage = process.env.NEXT_PUBLIC_IMAGE_STORAGE_MODE || (process.env.VERCEL === '1' ? 'indexeddb' : 'fs');
const noStore = { 'Cache-Control': 'no-store' };

function failure(status: number, code: string, error: string) {
    return NextResponse.json({ error, code }, { status, headers: noStore });
}

// Never reflect provider payloads, headers, keys, user prompts or filesystem paths in an error.
function imageError(error: unknown) {
    if (error instanceof InvalidImageRequest) return failure(400, 'invalid_request', error.message);
    if (error instanceof StorageError)
        return failure(500, 'storage_error', 'Unable to save images. Check the image directory.');
    const status =
        error instanceof OpenAI.APIError || error instanceof ProviderResponseError ? error.status : undefined;
    if (
        error instanceof OpenAI.APIConnectionTimeoutError ||
        (error instanceof Error && error.name === 'TimeoutError')
    ) {
        return failure(504, 'provider_timeout', 'Image request timed out.');
    }
    return failure(
        status && status >= 400 && status < 600 ? status : 502,
        'provider_error',
        'Image provider request failed.'
    );
}

class StorageError extends Error {}

async function saveImage(source: ImageSource, index: number, batch: string, pathOnly: boolean) {
    const { buffer, format, b64_json } = await resolveImage(source);
    const filename = batch + '-' + index + '.' + format;
    const image = { filename, b64_json, output_format: format };
    if (storage === 'indexeddb') return image;
    try {
        await fs.writeFile(path.join(/* turbopackIgnore: true */ outputDir, filename), buffer, { flag: 'wx' });
    } catch {
        throw new StorageError();
    }
    // The studio retrieves server files by URL. Keep the full legacy response for other clients.
    return {
        filename,
        output_format: format,
        ...(pathOnly ? {} : { b64_json }),
        path: (process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/image/' + filename
    };
}

type ImageEvent = OpenAI.Images.ImageGenStreamEvent | OpenAI.Images.ImageEditStreamEvent;

function streamResponse(events: AsyncIterable<ImageEvent>, batch: string, pathOnly: boolean) {
    const encoder = new TextEncoder();
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
        cancel() {
            cancelled = true;
        },
        async start(controller) {
            const send = (data: unknown) => {
                if (!cancelled) controller.enqueue(encoder.encode('data: ' + JSON.stringify(data) + '\n\n'));
            };
            const images: Awaited<ReturnType<typeof saveImage>>[] = [];
            let usage;
            try {
                for await (const event of events) {
                    if (cancelled) break;
                    const index = images.length;
                    if (event.type === 'image_generation.partial_image' || event.type === 'image_edit.partial_image') {
                        send({
                            type: 'partial_image',
                            index,
                            partial_image_index: event.partial_image_index,
                            b64_json: event.b64_json,
                            output_format: event.output_format
                        });
                    } else if (event.type === 'image_generation.completed' || event.type === 'image_edit.completed') {
                        const image = await saveImage({ b64_json: event.b64_json }, index, batch, pathOnly);
                        images.push(image);
                        usage = event.usage;
                        send({ type: 'completed', index, ...image });
                    }
                }
                if (!images.length) throw new Error('No completed image');
                send({ type: 'done', images, usage });
            } catch (error) {
                const failure = imageError(error);
                send({ type: 'error', status: failure.status, ...(await failure.json()) });
            } finally {
                if (!cancelled) controller.close();
            }
        }
    });
    return new Response(stream, {
        headers: { ...noStore, 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no' }
    });
}

export async function POST(request: NextRequest) {
    const denied = accessDenied(request);
    if (denied) return denied;
    let form: FormData;
    try {
        form = await request.formData();
    } catch {
        return failure(400, 'invalid_request', 'Expected a valid form body.');
    }
    if (
        process.env.APP_PASSWORD &&
        !sameSecret(
            String(form.get('passwordHash') || ''),
            createHash('sha256').update(process.env.APP_PASSWORD).digest('hex')
        )
    ) {
        return failure(401, 'password_required', 'Access password required.');
    }
    try {
        const input = await parseImageRequest(form);
        const runtime = await getRuntimeConfig().catch(() => null);
        if (!runtime?.openaiApiKey)
            return failure(503, 'configuration_error', 'Configure the image API key in Settings.');
        if (storage !== 'indexeddb') {
            try {
                await fs.mkdir(/* turbopackIgnore: true */ outputDir, { recursive: true });
            } catch {
                throw new StorageError();
            }
        }
        const { model, prompt, mode, n, protocol, images, mask, size, quality } = input;
        const pathOnly = request.headers.get('X-Image-Response') === 'path';
        const batch = Date.now() + '-' + randomUUID();
        let sources: ImageSource[];
        let usage;
        if (protocol !== 'gpt') {
            const references = await Promise.all(
                images.map(async (file) => ({
                    data: Buffer.from(await file.arrayBuffer()).toString('base64'),
                    mimeType: file.type
                }))
            );
            const payload = await callImageAdapter(
                { model, prompt, mode, protocol, n, size, images: references, hasMask: !!mask },
                runtime.openaiBaseUrl || 'https://api.openai.com/v1',
                runtime.openaiApiKey,
                request.signal
            );
            sources = extractImages(payload);
        } else {
            const client = new OpenAI({
                apiKey: runtime.openaiApiKey,
                baseURL: runtime.openaiBaseUrl,
                maxRetries: 0,
                timeout: 600_000
            });
            const options = { signal: request.signal };
            const live = { stream: true as const, partial_images: input.partialImages };
            let result: OpenAI.Images.ImagesResponse;
            if (mode === 'generate') {
                const params = {
                    model,
                    prompt,
                    n,
                    size,
                    quality,
                    output_format: input.outputFormat,
                    ...(input.outputFormat !== 'png' && input.compression !== undefined
                        ? { output_compression: input.compression }
                        : {}),
                    ...(input.background !== 'auto' ? { background: input.background } : {}),
                    moderation: input.moderation
                };
                if (input.stream)
                    return streamResponse(
                        await client.images.generate({ ...params, ...live }, options),
                        batch,
                        pathOnly
                    );
                result = await client.images.generate(params, options);
            } else {
                const params = {
                    model,
                    prompt,
                    n,
                    image: images,
                    ...(mask ? { mask } : {}),
                    ...(size !== 'auto' ? { size } : {}),
                    ...(quality !== 'auto' ? { quality } : {})
                };
                if (input.stream)
                    return streamResponse(await client.images.edit({ ...params, ...live }, options), batch, pathOnly);
                result = await client.images.edit(params, options);
            }
            sources = result.data || [];
            usage = result.usage;
        }
        if (!Array.isArray(sources) || !sources.length)
            return failure(502, 'empty_result', 'No images returned. Check the model and protocol.');
        const saved = await Promise.all(sources.map((source, index) => saveImage(source, index, batch, pathOnly)));
        return NextResponse.json({ images: saved, usage }, { headers: noStore });
    } catch (error) {
        return imageError(error);
    }
}
