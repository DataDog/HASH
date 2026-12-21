const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const init = require('../libs/init');

async function requestWithTracer(tracer) {
    const warnings = [];
    const app = init({
        config: { disableBuiltIn: ['cookies'] },
        logger: { info() {}, warn(...args) { warnings.push(args); } },
        tracer,
    });
    app.get('/trap', (req, res) => {
        app.logger('trap-id', 'Trap triggered', {});
        res.sendStatus(200);
    });
    const server = app.listen(0, '127.0.0.1');
    try {
        await new Promise((resolve, reject) => {
            server.once('listening', resolve);
            server.once('error', reject);
        });
        const status = await new Promise((resolve, reject) => {
            http.get(`http://127.0.0.1:${server.address().port}/trap`, res => {
                res.resume();
                res.on('end', () => resolve(res.statusCode));
            }).on('error', reject);
        });
        return { status, warnings };
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
}

test('file logging handles a trap without a Datadog tracer', async () => {
    const { status, warnings } = await requestWithTracer(null);
    assert.equal(status, 200);
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0][1].templateId, 'trap-id');
});

test('Datadog logging still tracks the trap event', async () => {
    const events = [];
    const { status } = await requestWithTracer({
        appsec: { trackCustomEvent(...args) { events.push(args); } },
    });
    assert.equal(status, 200);
    assert.deepEqual(events, [['malicious.trap', { type: 'malicious', templateId: 'trap-id' }]]);
});
