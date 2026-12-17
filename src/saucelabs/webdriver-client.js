import http from 'http';
import https from 'https';
import { URL } from 'url';


const TRANSPORTS         = { 'http:': http, 'https:': https };
const REDIRECT_CODES     = [301, 302, 303, 307, 308];
const MAX_REDIRECT_COUNT = 10;


// NOTE: A minimal WebDriver client. It implements only the commands that the SauceLabs job uses.
export default class WebDriverClient {
    constructor (options) {
        this.options   = options;
        this.sessionId = null;
    }

    static async newSession (options) {
        const client = new WebDriverClient(options);

        await client._createSession();

        return client;
    }

    static _createResponseError (body) {
        if (!body)
            return new Error('Response has empty body');

        // NOTE: an error page (for example, from a gateway) instead of a WebDriver response
        if (typeof body === 'string')
            return new Error(body);

        const details = body.value || body;
        const error   = new Error(details.message || details.class || 'unknown error');

        error.name = details.error || 'WebDriver Error';

        return error;
    }

    static _isSuccessfulResponse (body) {
        if (!body || body.value === void 0 || body.status)
            return false;

        const value = body.value;

        return !(value && (value.error || value.stackTrace || value.stacktrace));
    }

    static _parseResponse ({ statusCode, body }, method, url) {
        if (!body)
            return null;

        try {
            return JSON.parse(body);
        }
        catch (error) {
            if (statusCode >= 200 && statusCode <= 299)
                throw new Error(`Unexpected response to ${method} ${url.pathname}: ${body}`);

            return body;
        }
    }

    _sendRequest (method, url, data, auth) {
        const { requestTimeout } = this.options;

        return new Promise((resolve, reject) => {
            const content = data ? JSON.stringify(data) : '';
            const headers = {
                'Accept':       'application/json',
                'Content-Type': 'application/json; charset=utf-8'
            };

            const request = TRANSPORTS[url.protocol].request({
                method,
                headers,
                auth,

                hostname: url.hostname,
                port:     url.port,
                path:     url.pathname + url.search
            });

            const timeoutId = setTimeout(() => {
                const error = new Error(`Request timed out after ${requestTimeout}ms: ${method} ${url.pathname}`);

                error.code = 'ETIMEDOUT';

                request.destroy(error);
            }, requestTimeout);

            const fail = error => {
                clearTimeout(timeoutId);
                reject(error);
            };

            request.on('error', fail);

            request.on('response', response => {
                let body = '';

                response.setEncoding('utf8');
                response.on('data', chunk => {
                    body += chunk;
                });
                response.on('error', fail);
                response.on('end', () => {
                    clearTimeout(timeoutId);
                    resolve({ statusCode: response.statusCode, location: response.headers.location, body });
                });
            });

            request.end(content);
        });
    }

    // NOTE: If a session takes long to start (for example, on an iOS simulator), SauceLabs
    // responds with a redirect to the address where the result can be obtained.
    async _request (method, path, data, auth) {
        const { protocol, hostname, port, basePath } = this.options;

        let url = new URL(`${protocol}://${hostname}:${port}${basePath}${path}`);

        for (let redirectCount = 0; redirectCount <= MAX_REDIRECT_COUNT; redirectCount++) {
            const response = await this._sendRequest(method, url, data, auth);

            if (!response.location || REDIRECT_CODES.indexOf(response.statusCode) < 0)
                return WebDriverClient._parseResponse(response, method, url);

            const redirectUrl = new URL(response.location, url);

            if (response.statusCode === 303) {
                method = 'GET';
                data   = null;
            }

            // NOTE: do not send the credentials to another host
            if (redirectUrl.host !== url.host)
                auth = null;

            url = redirectUrl;
        }

        throw new Error(`Too many redirects: ${method} ${path}`);
    }

    async _runCommand (method, path, data, auth) {
        let attempt = 0;

        while (true) {
            let error = null;

            try {
                const body = await this._request(method, path, data, auth);

                if (WebDriverClient._isSuccessfulResponse(body))
                    return body;

                error = WebDriverClient._createResponseError(body);
            }
            catch (requestError) {
                // NOTE: only timeouts and error responses are worth retrying
                if (requestError.code !== 'ETIMEDOUT')
                    throw requestError;

                error = requestError;
            }

            if (attempt++ >= this.options.retryCount || error.message.indexOf('invalid session id') > -1)
                throw error;
        }
    }

    async _createSession () {
        const { username, accessKey, capabilities } = this.options;

        // NOTE: send the capabilities in both the W3C and the legacy (JSON Wire Protocol) formats
        const data = {
            capabilities:        { alwaysMatch: capabilities, firstMatch: [{}] },
            desiredCapabilities: capabilities
        };

        try {
            const body = await this._runCommand('POST', '/session', data, `${username}:${accessKey}`);

            this.sessionId = body.value && body.value.sessionId || body.sessionId;
        }
        catch (error) {
            throw new Error(`Failed to create session.\n${error.message}`);
        }

        if (!this.sessionId)
            throw new Error('Failed to create session.\nThe response does not contain a session id');
    }

    async navigateTo (url) {
        await this._runCommand('POST', `/session/${this.sessionId}/url`, { url });
    }

    async executeScript (script, args) {
        const body = await this._runCommand('POST', `/session/${this.sessionId}/execute`, { script, args });

        return body.value;
    }

    async deleteSession () {
        await this._runCommand('DELETE', `/session/${this.sessionId}`);
    }
}
