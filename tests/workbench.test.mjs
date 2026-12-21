import { startProvider, png } from './fixtures/provider.mjs';
import { NextRequest } from 'next/server.js';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

// Run the actual route handlers with NextRequest and the installed SDK, without a Next build.
// Each node:test file runs in its own process. Keep settings, output and transpiled modules isolated.
const require = createRequire(import.meta.url);
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'workbench-http-'));
const provider = await startProvider();
after(async () => {
    provider.close();
    await fs.rm(tmp, { recursive: true, force: true });
});
Object.assign(process.env, {
    PHOTO_CONFIG_FILE: path.join(tmp, 'config.json'),
    PHOTO_IMAGES_DIR: path.join(tmp, 'images'),
    PHOTO_ACCESS_TOKEN: '',
    PHOTO_REQUIRE_ACCESS: '0',
    APP_PASSWORD: '',
    NEXT_PUBLIC_BASE_PATH: '/studio',
    NEXT_PUBLIC_IMAGE_STORAGE_MODE: 'fs'
});
await fs.writeFile(process.env.PHOTO_CONFIG_FILE, JSON.stringify({ ...provider.config, promptRefinerEnabled: true }));
const src = fileURLToPath(new URL('../src/', import.meta.url));
const entries = [
    'lib/image-client',
    'lib/image-adapter',
    'lib/image-result',
    'lib/image-request',
    'lib/image-protocol',
    'lib/size-utils',
    'lib/runtime-config',
    'lib/model-catalog',
    'lib/private-access',
    'lib/text-options',
    ...['images', 'models', 'chat', 'prompt-refine', 'image/[filename]'].map((route) => 'app/api/' + route + '/route')
];
for (const entry of entries) {
    const tsSource = await fs.readFile(path.join(src, entry + '.ts'), 'utf8');
    const { outputText } = ts.transpileModule(tsSource, {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
    });
    const target = path.join(tmp, entry + '.js');
    await fs.mkdir(path.dirname(target), { recursive: true });
    // Preserve relative imports; resolve project aliases inside tmp and packages from this repo.
    const code = outputText.replace(/require\("([^"\n]+)"\)/g, (original, id) => {
        if (id.startsWith('.') || id.startsWith('node:')) return original;
        const resolved = id.startsWith('@/') ? path.join(tmp, id.slice(2)) : require.resolve(id);
        return 'require(' + JSON.stringify(resolved) + ')';
    });
    await fs.writeFile(target, code);
}
const route = (name) => require(path.join(tmp, 'app/api', name, 'route.js'));
const { readImageResponse, imageForm } = require(path.join(tmp, 'lib/image-client.js'));
const { calls } = provider;
const request = (endpoint, body) =>
    new NextRequest('http://localhost/studio/api/' + endpoint, body === undefined ? {} : { method: 'POST', body });
const post = (body) => route('images').POST(request('images', body));
const read = (r, preview = () => {}) => readImageResponse(r, preview, (zh, en) => en ?? zh);
const ref = (name) => new File([Buffer.from(png, 'base64')], name, { type: 'image/png' });
const base = {
    model: 'gpt-image-2',
    prompt: 'example',
    n: 1,
    size: 'auto',
    quality: 'auto',
    background: 'auto',
    moderation: 'auto',
    output_format: 'png'
};
const submit = (params = {}, previews = 0, protocol = 'auto') =>
    post(imageForm({ ...base, ...params }, protocol, previews, null));

test('shared model catalog makes one HTTP call and separates text and image models', async () => {
    const start = calls.length;
    const result = await (await route('models').GET(request('models'))).json();
    assert.equal(calls.length - start, 1);
    assert.deepEqual(result.textModels, ['gpt-4o']);
    assert.ok(result.imageModels.includes('gpt-image-2'));
    assert.ok(!JSON.stringify(result).includes('fixture'));
});

test('generation sends JSON, preserves compression zero, serves the actual MIME and unique paths', async () => {
    const response = await submit({ n: 2, output_format: 'webp', output_compression: 0, size: 'landscape' }, 2);
    assert.equal(response.status, 200);
    const { images } = await read(response);
    assert.equal(images.length, 2);
    assert.notEqual(images[0].filename, images[1].filename);
    const { url, data } = calls.at(-1);
    assert.equal(url, '/v1/images/generations');
    assert.equal(data.size, '3072x2048');
    assert.equal(data.n, 2);
    assert.equal(data.output_compression, 0);
    assert.ok(!('stream' in data || 'background' in data));
    const { filename, path: href, output_format } = images[0];
    assert.equal(href, '/studio/api/image/' + filename);
    assert.equal(output_format, 'png');
    const file = await route('image/[filename]').GET(request('image/' + filename), {
        params: Promise.resolve({ filename })
    });
    assert.equal(file.headers.get('content-type'), 'image/png');
    assert.equal(Buffer.from(await file.arrayBuffer()).toString('base64'), png);
});

test('file clients can opt out of duplicate Base64 transfers without breaking the default contract', async () => {
    const plain = await read(await submit());
    assert.equal(plain.images[0].b64_json, png);
    for (const previews of [0, 1]) {
        const req = request('images', imageForm(base, 'auto', previews, null));
        req.headers.set('X-Image-Response', 'path');
        const image = (await read(await route('images').POST(req))).images[0];
        assert.ok(image.path);
        assert.ok(!('b64_json' in image));
    }
});

test('GPT editing preserves multipart file order and PNG mask, including live edits', async () => {
    for (const live of [0, 2]) {
        const response = await submit(
            { imageFiles: [ref('first.png'), ref('second.png')], maskFile: ref('mask.png') },
            live
        );
        const seen = [];
        const result = await read(response, (_, url) => seen.push(url));
        const { url, files } = calls.at(-1);
        assert.equal(url, '/v1/images/edits');
        assert.deepEqual(files, [
            ['image[]', 'first.png', 'image/png'],
            ['image[]', 'second.png', 'image/png'],
            ['mask', 'mask.png', 'image/png']
        ]);
        assert.equal(result.images.length, 1);
        assert.deepEqual(seen, live ? ['data:image/png;base64,' + png] : []);
    }
});

test('live generation needs a completed image and never treats a preview as success', async () => {
    const response = await submit({}, 3);
    assert.match(response.headers.get('content-type'), /text\/event-stream/);
    assert.equal((await read(response)).images.length, 1);
    assert.equal(calls.at(-1).data.partial_images, 3);
    await assert.rejects(read(await submit({ prompt: 'no-final' }, 1)), (error) => error.code === 'provider_error');
});

test('gateway protocols send only compatible parameters to the intended endpoints', async () => {
    for (const [model, protocol, endpoint] of [
        ['gemini-local-image', 'auto', '/v1beta/models/gemini-local-image:generateContent'],
        ['seedream-4', 'auto', '/v1/images/generations'],
        ['flux-image', 'chat', '/v1/chat/completions'],
        ['flux-image', 'auto', '/v1/images/edits']
    ]) {
        const response = await submit({ model, imageFiles: [ref('source.png')], quality: 'high' }, 3, protocol);
        assert.equal((await read(response)).images[0].output_format, 'png');
        const { url, data, files } = calls.at(-1);
        assert.equal(url, endpoint);
        for (const field of ['quality', 'background', 'moderation', 'partial_images', 'output_format'])
            assert.ok(!(field in data));
        if (model === 'seedream-4') assert.match(data.image, /^data:image\/png/);
        if (url.endsWith('/edits')) assert.equal(files[0][0], 'image');
    }
});

test('invalid fields, masks and file contents are rejected before any provider request', async () => {
    const start = calls.length;
    for (const invalid of [
        { prompt: '  ' },
        { mode: 'unknown' },
        { imageProtocol: 'bad' },
        { n: '1.2' },
        { n: '11' },
        { n: '2', stream: 'true' },
        { stream: 'true', partial_images: '4' },
        { model: 'seedream-4', n: '2' },
        { mode: 'edit' },
        { size: '10x1' },
        { quality: 'unknown' },
        { output_compression: '101' },
        { model: 'gpt-image-1', background: 'transparent', output_format: 'jpeg' },
        { mask: ref('mask.png') },
        { mode: 'edit', image_0: new File(['not an image'], 'pic.png', { type: 'image/png' }) },
        { mode: 'edit', image_0: ref('a.png'), model: 'seedream-3' },
        { mode: 'edit', image_0: ref('a.png'), model: 'flux-image', mask: ref('m.png') }
    ]) {
        const form = imageForm(base, 'auto', 0, null);
        for (const [key, value] of Object.entries(invalid)) form.set(key, value);
        const response = await post(form);
        assert.equal(response.status, 400, JSON.stringify(Object.keys(invalid)));
        assert.equal((await response.json()).code, 'invalid_request');
    }
    assert.equal(calls.length, start);
});

test('provider errors preserve status without diagnostics, password prompts or retries', async () => {
    for (const [prompt, status, model] of [
        ['fail-401', 401, 'gpt-image-2'],
        ['fail-429', 429, 'gpt-image-2'],
        ['not-json', 503, 'flux-image'],
        ['empty', 502, 'gpt-image-2']
    ]) {
        const start = calls.length;
        const response = await submit({ prompt, model });
        assert.equal(response.status, status);
        assert.equal(calls.length - start, 1);
        assert.doesNotMatch(await response.clone().text(), /private provider diagnostic|fixture/);
        await assert.rejects(
            read(response),
            (e) => e.code === (prompt === 'empty' ? 'empty_result' : 'provider_error')
        );
    }
});

test('SSE parser handles split CRLF, missing final newline and truncated streams', async () => {
    const sse = (chunks) =>
        new Response(
            new ReadableStream({
                start(c) {
                    for (const chunk of chunks) c.enqueue(new TextEncoder().encode(chunk));
                    c.close();
                }
            }),
            { headers: { 'content-type': 'text/event-stream' } }
        );
    const img = { filename: 'x.png', b64_json: png, output_format: 'png' };
    const frames = [
        'data: {"type":"partial_im',
        'age","b64_json":"p","output_format":"webp"}\r',
        '\n\r\n',
        'data: ' + JSON.stringify({ type: 'done', images: [img] })
    ];
    const seen = [];
    assert.deepEqual((await read(sse(frames), (_, url) => seen.push(url))).images, [img]);
    assert.deepEqual(seen, ['data:image/webp;base64,p']);
    for (const invalid of [[], ['data: [DONE]'], ['data: {'], ['data: {"type":"done","images":[]}']])
        await assert.rejects(read(sse(invalid)), /Incomplete/);
});

test('text routes handle bad JSON locally, refine prompts and send only the last 30 messages', async () => {
    for (const name of ['chat', 'prompt-refine'])
        assert.equal((await route(name).POST(request(name, '{'))).status, 400);
    const prompt = await route('prompt-refine').POST(
        request('prompt-refine', JSON.stringify({ prompt: 'hello', mode: 'edit' }))
    );
    assert.equal((await prompt.json()).prompt, 'Refined local prompt');
    const messages = Array.from({ length: 34 }, (_, i) => ({ role: 'user', content: String(i) }));
    const chat = await route('chat').POST(request('chat', JSON.stringify({ messages, model: 'gpt-4o' })));
    assert.equal((await chat.json()).message, 'Refined local prompt');
    assert.deepEqual(calls.at(-1).data.messages, messages.slice(-30));
});
