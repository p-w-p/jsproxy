/**
 * jsproxy Cloudflare Worker 代理节点
 *
 * 部署方式：将本文件内容粘贴到 Cloudflare Workers Dashboard 并部署。
 * 协议版本与前端 bundle 保持一致，修改 JS_VER 前请确认兼容性。
 */
'use strict';

const JS_VER = 11;
const MAX_RETRY = 1;

const BLOCKED_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'transfer-encoding',
  'x-jsproxy',
]);

const SAFE_HEADERS = new Set([
  'cache-control',
  'content-language',
  'content-type',
  'expires',
  'last-modified',
  'pragma',
]);

const SENSITIVE_HEADERS = [
  'access-control-allow-origin',
  'access-control-expose-headers',
  'location',
  'set-cookie',
];

const CORS_METHODS = 'GET,POST,PUT,PATCH,TRACE,DELETE,HEAD,OPTIONS';

function makeResponse(body, status, headers) {
  const result = new Headers();

  if (headers) {
    for (const [name, value] of Object.entries(headers)) {
      result.set(name, value);
    }
  }

  result.set('--ver', String(JS_VER));
  result.set('access-control-allow-origin', '*');

  return new Response(body || '', {
    status: status || 200,
    headers: result,
  });
}

function toUrl(value) {
  try {
    return new URL(value);
  } catch (error) {
    return null;
  }
}

function isYouTubeVideo(url) {
  return (
    url.host.includes('googlevideo.com') &&
    url.pathname.startsWith('/videoplayback')
  );
}

function parseRefererParams(referer) {
  const queryIndex = referer.indexOf('?');
  if (queryIndex < 0) return null;

  const query = referer.slice(queryIndex + 1);
  if (!query) return null;

  const parsed = {
    aceh: false,
    contentLength: '',
    headers: {},
  };

  new URLSearchParams(query).forEach((value, key) => {
    if (key.startsWith('--')) {
      if (key === '--aceh') {
        parsed.aceh = true;
      } else if (key === '--raw-info') {
        parsed.contentLength = value.split('|')[1] || '';
      }
    } else {
      parsed.headers[key] = value;
    }
  });

  return parsed;
}

function rewriteHeaders(oldHeaders, aceh) {
  const headers = new Headers();
  let expose = '*';

  oldHeaders.forEach((value, key) => {
    if (SENSITIVE_HEADERS.includes(key)) {
      const hiddenName = '--' + key;
      headers.set(hiddenName, value);
      if (aceh) expose += ',' + hiddenName;
    } else {
      headers.set(key, value);
      if (aceh && !SAFE_HEADERS.has(key)) {
        expose += ',' + key;
      }
    }
  });

  if (aceh) {
    expose += ',--s';
    headers.set('--t', '1');
  }

  headers.set('access-control-expose-headers', expose);
  headers.set('access-control-allow-origin', '*');
  headers.delete('content-security-policy');
  headers.delete('content-security-policy-report-only');
  headers.delete('clear-site-data');

  return headers;
}

async function proxyFetch(url, init, aceh, expectedLength, retry) {
  const response = await fetch(url.href, init);
  let status = response.status;
  const incomingHeaders = response.headers;

  if (expectedLength) {
    const actualLength = incomingHeaders.get('content-length') || '';

    if (expectedLength !== actualLength) {
      if (retry < MAX_RETRY && isYouTubeVideo(url)) {
        const text = await response.text();
        const retryUrl = toUrl(text);

        if (retryUrl && isYouTubeVideo(retryUrl)) {
          return proxyFetch(retryUrl, init, aceh, expectedLength, retry + 1);
        }
      }

      return makeResponse('bad len', 400, {
        '--error': actualLength + '/' + expectedLength,
        'access-control-expose-headers': '--error',
      });
    }
  }

  const headers = rewriteHeaders(incomingHeaders, aceh);
  headers.set('--s', String(status));
  headers.set('--ver', String(JS_VER));

  if (retry > 1) {
    headers.set('--retry', String(retry));
  }

  if (status >= 301 && status <= 308) {
    status += 10;
  }

  return new Response(response.body, { status, headers });
}

function handleOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': CORS_METHODS,
      'access-control-max-age': '1728000',
    },
  });
}

function proxyRequest(request, targetPath) {
  const requestHeaders = request.headers;

  if (requestHeaders.has('x-jsproxy')) {
    return makeResponse('loop', 403);
  }

  if (
    request.method === 'OPTIONS' &&
    requestHeaders.has('access-control-request-headers')
  ) {
    return handleOptions();
  }

  const referer = requestHeaders.get('referer');
  if (!referer) return makeResponse('no referer', 403);

  const params = parseRefererParams(referer);
  if (!params) return makeResponse('no params', 403);

  const outgoingHeaders = new Headers();
  requestHeaders.forEach((value, key) => {
    outgoingHeaders.set(key, value);
  });
  outgoingHeaders.set('x-jsproxy', '1');

  for (const [name, value] of Object.entries(params.headers)) {
    if (BLOCKED_HEADERS.has(name)) continue;

    if (value) {
      outgoingHeaders.set(name, value);
    } else {
      outgoingHeaders.delete(name);
    }
  }

  const refererQuery = referer.slice(referer.indexOf('?') + 1);
  if (!new URLSearchParams(refererQuery).has('referer')) {
    outgoingHeaders.delete('referer');
  }

  // Cloudflare 会合并路径中的连续斜杠，这里还原目标 URL 的协议部分
  const targetUrl = toUrl(
    targetPath.replace(/^(https?):\/+/, '$1://')
  );

  if (!targetUrl) return makeResponse('bad url', 403);

  const init = {
    method: request.method,
    headers: outgoingHeaders,
    redirect: 'manual',
  };

  if (request.method === 'POST') {
    init.body = request.clone().body;
  }

  return proxyFetch(targetUrl, init, params.aceh, params.contentLength, 0);
}

function handleFetch(request) {
  const url = new URL(request.url);
  const path = url.href.slice(url.origin.length);

  if (url.protocol === 'http:') {
    url.protocol = 'https:';
    return makeResponse('', 301, {
      'strict-transport-security': 'max-age=99999999',
      location: url.href,
    });
  }

  if (path.startsWith('/http/')) {
    return proxyRequest(request, path.slice('/http/'.length));
  }

  if (path === '/works') {
    return makeResponse('ok');
  }

  return makeResponse('jsproxy');
}

addEventListener('fetch', (event) => {
  event.respondWith(
    Promise.resolve()
      .then(() => handleFetch(event.request))
      .catch((error) => makeResponse(error.stack || String(error), 502))
  );
});
