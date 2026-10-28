import assert from 'node:assert/strict';
import test from 'node:test';
import { openMockPanel } from './fixtures.mjs';

test(
  'Copy for AI: frozen history, scenario, clipboard revisions and keyboard access',
  { timeout: 120_000 },
  async (t) => {
    const { browser, sessionId, rpc, evaluate, waitFor } =
      await openMockPanel(t);
    await evaluate(`(() => {
    window.aiClipboard = { writes: [], isRejected: false, isPending: false, resolve: null };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => {
      aiClipboard.writes.push(text);
      if (aiClipboard.isRejected) throw new Error('Denied');
      if (aiClipboard.isPending) await new Promise(resolve => { aiClipboard.resolve = resolve; });
    } } });
    for (let id = 1; id <= 150; id++) ngrxUITest.emit({ id, type: '[Users] Action ' + id,
      payload: { userId: id }, state: { count: id }, timestamp: id });
  })()`);
    await waitFor('document.querySelectorAll(".row").length > 0');
    await evaluate(`(() => {
      const search = document.querySelector('input.filter');
      search.value = 'zzznomatch'; search.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await waitFor('document.querySelectorAll(".row").length === 0');
    await evaluate(
      'document.querySelector("[data-qa=ai-export-open-button]").click()',
    );
    await waitFor('document.querySelector("dialog.ai-export").open');
    const readData = async () => {
      const text = await evaluate(
        'document.querySelector("#ai-export-preview").value',
      );
      return JSON.parse(text.split('```json\n')[1].split('\n```')[0]);
    };
    assert.equal((await readData()).actions.length, 150);
    await evaluate(
      `ngrxUITest.emit({ id: 151, type: 'Later event', payload: {}, state: { count: 151 }, timestamp: 151 })`,
    );
    assert.equal((await readData()).actions.length, 150);
    await evaluate(`(() => { const input = document.querySelector('#ai-export-scenario');
    input.value = 'Открыл страницу и один раз нажал обновить'; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await waitFor(
      `document.querySelector('#ai-export-preview').value.includes('Открыл страницу')`,
    );
    await browser.screenshot(sessionId, 'ai-export-dialog.png');
    const preview = await evaluate(
      'document.querySelector("#ai-export-preview").value',
    );
    await evaluate(
      'document.querySelector("[data-qa=ai-export-copy-button]").click()',
    );
    await waitFor(
      'document.querySelector("[data-qa=ai-export-status]").textContent.includes("Copied.")',
    );
    assert.equal(await evaluate('aiClipboard.writes.at(-1)'), preview);

    await evaluate(
      'document.querySelector("[data-qa=ai-export-payload-checkbox]").click()',
    );
    await waitFor(
      `!document.querySelector('#ai-export-preview').value.includes('"payload":')`,
    );
    const hidden = await readData();
    assert.equal(hidden.capture.includesPayloads, false);
    assert.ok(
      hidden.actions.every(
        (action) =>
          action.payloadStatus === 'omitted' &&
          !Object.hasOwn(action, 'payload'),
      ),
    );

    await evaluate(
      'aiClipboard.isPending = true; document.querySelector("[data-qa=ai-export-copy-button]").click()',
    );
    await waitFor('typeof aiClipboard.resolve === "function"');
    await evaluate(`(() => { const input = document.querySelector('#ai-export-scenario'); input.value = 'Changed during copy';
    input.dispatchEvent(new Event('input', { bubbles: true })); aiClipboard.resolve(); })()`);
    await waitFor(
      '!document.querySelector("[data-qa=ai-export-copy-button]").disabled',
    );
    assert.equal(
      await evaluate(
        'document.querySelector("[data-qa=ai-export-status]").textContent.trim()',
      ),
      '',
    );

    await evaluate(
      'aiClipboard.isPending = false; aiClipboard.isRejected = true; document.querySelector("[data-qa=ai-export-copy-button]").click()',
    );
    await waitFor(
      'document.querySelector("[data-qa=ai-export-status]").textContent.includes("Select and copy")',
    );
    assert.ok(
      (await evaluate('document.querySelector("#ai-export-preview").value'))
        .length > 0,
    );
    await rpc('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
    });
    await rpc('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
    });
    await waitFor('!document.querySelector("dialog.ai-export").open');
    assert.equal(
      await evaluate('document.activeElement.dataset.qa'),
      'ai-export-open-button',
    );

    await evaluate(
      'document.querySelector("[data-qa=ai-export-open-button]").click()',
    );
    await waitFor('document.querySelector("dialog.ai-export").open');
    assert.equal((await readData()).actions.length, 151);
    assert.equal((await readData()).scenario, null);
    await rpc('Emulation.setDeviceMetricsOverride', {
      width: 520,
      height: 760,
      deviceScaleFactor: 1,
      mobile: false,
    });
    const bounds =
      await evaluate(`(() => { const rect = document.querySelector('dialog.ai-export').getBoundingClientRect();
    return { fits: rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight }; })()`);
    assert.equal(bounds.fits, true);
    await rpc('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Tab',
      code: 'Tab',
      windowsVirtualKeyCode: 9,
    });
    assert.equal(
      await evaluate(
        'document.querySelector("dialog.ai-export").contains(document.activeElement)',
      ),
      true,
    );
    await browser.screenshot(sessionId, 'ai-export-dialog-narrow.png');
    await evaluate('ngrxUITest.navigate()');
    await waitFor('!document.querySelector("dialog.ai-export").open');
    assert.equal(
      await evaluate('document.querySelector("#ai-export-preview").value'),
      '',
    );
    assert.equal(browser.errors.length, 0);
  },
);
