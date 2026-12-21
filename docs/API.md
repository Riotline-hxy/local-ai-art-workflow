# Workbench API · 工作台接口

[English README](../README.md) · [中文说明](../README.zh-CN.md) · [HTTP tests](../tests/workbench.test.mjs)

These are the studio’s **same-origin** routes, not the upstream provider’s API. Prefix every path with `NEXT_PUBLIC_BASE_PATH` if configured. Configure providers on the server or through local Settings. A browser never needs a provider key to generate an image.

下文是工作台自己的接口。子路径部署时，请统一加上网站前缀。服务商地址和密钥来自服务端配置，图片表单无需传入它们。

## Try it locally · 本地验证

```bash
npm ci
npm run check
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Run this in the browser console on the studio page. The catalog request does not create an image. Check `errors.image` and `errors.text` independently, even on HTTP 200.

```js
const catalog = await fetch('/api/models').then(r => r.json());
console.log(catalog.imageModels, catalog.textModels, catalog.errors);
```

With a provider configured, the following example submits **one real generation**. For tests without credentials or charges, run `npm test` instead. 以下示例会向已配置的服务商提交一次生图请求；只做验证可运行离线测试。

```js
const form = new FormData();
form.set('mode', 'generate');
form.set('prompt', 'A blue enamel kettle in soft morning light');
form.set('model', catalog.imageModels[0]); // Choose an available model first
const response = await fetch('/api/images', {
  method: 'POST', headers: { 'X-Image-Response': 'path' }, body: form
});
const result = await response.json();
if (!response.ok) throw new Error(result.code + ': ' + result.error);
console.log(result.images.map(({ filename, output_format }) => ({ filename, output_format })));
```

## POST /api/images

Use multipart form data; let the browser set the boundary. Text values are strings. 使用表单提交，图片按追加顺序传递；蒙版对应首张参考图。

| Field | Contract |
| --- | --- |
| mode, prompt, model | `generate` or `edit`; nonblank prompt; provider model ID (default: `gpt-image-2`). |
| imageProtocol | `auto` (default), `gpt`, `images`, `seedream`, `gemini` or `chat`. See [adapter rules](../src/lib/image-protocol.ts). |
| n | Default 1. GPT and generic Images accept 1–10 here; the other adapters allow 1. A provider may impose lower limits. |
| image_0 … image_9 | Edit only, 1–10 PNG, JPEG or WebP files. Use distinct field names in the desired order. Seedream 3 is generation only. |
| mask | Optional PNG for GPT edits. Match the first reference’s dimensions. |
| size | `auto` or provider dimensions, e.g. `1024x1024`. Gemini, Chat and Grok omit size. See [size rules](../src/lib/size-utils.ts). |
| quality | GPT: `auto`, `low`, `medium` or `high`. |
| output_format, output_compression | GPT generation: `png` (default), `jpeg` or `webp`. Compression 0–100 only applies to JPEG/WebP. |
| background, moderation | GPT generation: `auto`, `opaque` or `transparent`; moderation `auto` or `low`. No transparency with JPEG or GPT Image 2. |
| stream, partial_images | Set `stream=true` for a single GPT result. Request 1–3 previews (default 2). |

The [request validator](../src/lib/image-request.ts) runs before the provider call. The [adapter](../src/lib/image-adapter.ts) targets compatible gateways; catalog discovery requires an OpenAI-style `{data:[{id}]}` response. A model listed by a gateway may not support every operation. The workbench does not switch endpoints or retry a paid request automatically.

## Results and errors · 返回结果与错误

A normal response is `{images:[{filename, output_format, path?, b64_json?}], usage?}`. The format is determined from image bytes. In filesystem mode, GET the returned `path` as-is. Set `X-Image-Response: path` to omit duplicate Base64 data in this mode. IndexedDB mode always returns Base64 for the client to store. Never put the image bytes in a log.

For `text/event-stream`, read each `data:` JSON message. `partial_image` carries a preview; `completed` reports an individual image. Only `done` with nonempty `images` commits a result. A stream can instead send `error` with `status`, `code` and `error` after HTTP 200. Missing the terminal event means incomplete output. See [client parser](../src/lib/image-client.ts).

普通响应按实际文件格式保存。流式请求即使已返回 HTTP 200，也要读到含有效图片的 `done` 才算成功。若连接中断，先核对服务商任务记录，避免重复提交。

| Code | Meaning and next step |
| --- | --- |
| invalid_request · 400 | Fix fields, file formats, counts or incompatible options. |
| password_required · 401 | Optional local access password. A provider’s 401 is a separate error. |
| provider_error · 4xx/5xx | Inspect provider permissions, protocol, quota (429) or status. Provider diagnostics are not echoed. |
| configuration_error · 503 | Check the image provider settings and runtime configuration. |
| provider_timeout · 504 / empty_result · 502 | Check provider task history before resubmitting. |
| storage_error · 500 | Check free space and write access to the image directory. |

## Text and settings · 文本与配置

- `POST /api/prompt-refine`: JSON `{prompt,mode}` → `{prompt}`. Optional text stage; receives no image bytes. Disabled returns 409.
- `POST /api/chat`: JSON `{model,effort,messages:[{role,content}]}` → `{message,model,effort}`. Use user and assistant roles, ending in user. Only the most recent 30 messages are sent to the provider. Default effort omits the upstream reasoning parameter.
- `GET /api/local-config`: URLs, preferences and key-presence flags. `POST` accepts same-origin JSON when settings are enabled. A blank key retains the saved value at the same URL. Changing a configured Base URL requires re-entering that key.
- `POST /api/image-delete`: JSON `{filenames:[...]}` for server files. Inspect individual results on HTTP 207. Clearing the browser’s history does not delete server files.
