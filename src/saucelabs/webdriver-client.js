import http from 'http';
import https from 'https';


const TRANSPORTS = { http, https };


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

    _sendRequest (method, path, data, auth) {
        const { protocol, hostname, port, basePath, requestTimeout } = this.options;

        return new Promise((resolve, reject) => {
            const content = data ? JSON.stringify(data) : '';
            const headers = {
                'Accept':       'application/json',
                'Content-Type': 'application/json; charset=utf-8'
            };

            const request = TRANSPORTS[protocol].request({ method, hostname, port, path: basePath + path, headers, auth });

            const timeoutId = setTimeout(() => {
                const error = new Error(`Request timed out after ${requestTimeout}ms: ${method} ${path}`);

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

                    try {
                        resolve(body ? JSON.parse(body) : null);
                    }
                    catch (error) {
                        if (response.statusCode >= 200 && response.statusCode <= 299)
                            reject(new Error(`Unexpected response to ${method} ${path}: ${body}`));
                        else
                            resolve(body);
                    }
                });
            });

            request.end(content);
        });
    }

    async _runCommand (method, path, data, auth) {
        let attempt = 0;

        while (true) {
            let error = null;

            try {
                const body = await this._sendRequest(method, path, data, auth);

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
