import { once } from 'node:events';
import { createServer } from 'node:http';

export const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jr1sAAAAASUVORK5CYII=';

/** A loopback-only provider. Decode the actual bytes sent by the SDK, including multipart files. */
export async function startProvider() {
    const calls = [];
    const server = createServer(async (req, res) => {
        try {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const bytes = Buffer.concat(chunks);
            const type = req.headers['content-type'] || '';
            let files = [],
                data = {};
            if (type.startsWith('multipart')) {
                const form = await new Response(bytes, { headers: { 'Content-Type': type } }).formData();
                for (const [key, value] of form) {
                    if (typeof value === 'string') data[key] = value;
                    else files.push([key, value.name, value.type]);
                }
            } else if (bytes.length) data = JSON.parse(bytes);
            const url = req.url;
            calls.push({ url, data, files });
            res.setHeader('Content-Type', 'application/json');
            const send = (value) => res.end(JSON.stringify(value));
            if (url === '/v1/models')
                return send({
                    data: [
                        'gpt-image-2',
                        'gpt-image-1',
                        'gemini-local-image',
                        'seedream-3',
                        'seedream-4',
                        'flux-image',
                        'gpt-4o'
                    ].map((id) => ({ id }))
                });
            const prompt = data.prompt || data.messages?.at(-1)?.content;
            if (prompt === 'fail-401' || prompt === 'fail-429') {
                res.statusCode = Number(prompt.slice(-3));
                return send({ error: { message: 'private provider diagnostic' } });
            }
            if (prompt === 'not-json') {
                res.statusCode = 503;
                return res.end('<html>private provider diagnostic</html>');
            }
            if (prompt === 'empty') return send({ data: [] });
            if (url.endsWith(':generateContent'))
                return send({
                    candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: png } }] } }]
                });
            if (url.endsWith('completions')) {
                if (Array.isArray(prompt))
                    return send({
                        choices: [{ message: { images: [{ image_url: { url: 'data:image/png;base64,' + png } }] } }]
                    });
                return send({ choices: [{ message: { content: 'Refined local prompt' } }] });
            }
            if (data.stream === true || data.stream === 'true') {
                const prefix = url.endsWith('edits') ? 'image_edit' : 'image_generation';
                res.setHeader('Content-Type', 'text/event-stream');
                const frame = (kind) =>
                    'data: ' +
                    JSON.stringify({
                        type: prefix + '.' + kind,
                        partial_image_index: 0,
                        output_format: 'png',
                        b64_json: png
                    }) +
                    '\n\n';
                res.write(frame('partial_image'));
                if (prompt !== 'no-final') res.write(frame('completed'));
                return res.end('data: [DONE]\n\n');
            }
            send({ data: Array.from({ length: Number(data.n || 1) }, () => ({ b64_json: png })) });
        } catch {
            res.statusCode = 500;
            res.end();
        }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port + '/v1';
    return {
        calls,
        config: {
            openaiBaseUrl: base,
            openaiApiKey: 'fixture',
            promptRefinerBaseUrl: base,
            promptRefinerApiKey: 'fixture',
            promptRefinerModel: 'gpt-4o',
            promptRefinerEnabled: false
        },
        close: () => {
            server.close();
            server.closeAllConnections();
        }
    };
}
