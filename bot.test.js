import test from 'node:test';
import assert from 'node:assert/strict';
import { ActiveCitizenBot, runMain } from './bot.js';

const config = { logging: { level: 'info' } };

test('poll evaluation reads submit button text without a ReferenceError', async () => {
  const bot = new ActiveCitizenBot(config);
  bot.navigateTo = async () => {};
  bot.isCaptcha = async () => false;
  const button = { innerText: ' Проголосовать ' };
  const variant = { querySelector: selector => selector === 'input'
    ? { type: 'radio' } : { innerText: 'Ответ' } };
  const process = {
    querySelector: selector => selector.startsWith('button') ? button : {},
    querySelectorAll: selector => selector === 'ag-poll-variant' ? [variant] : [{}]
  };
  const originalDocument = globalThis.document;
  globalThis.document = { querySelector: () => ({ querySelector: () => process }) };
  let evaluated;
  bot.page = { evaluate: async fn => {
    if (evaluated) throw new Error('stop before selecting');
    evaluated = fn();
    return evaluated;
  } };
  try {
    await assert.rejects(bot.completePoll('/test'), /stop before selecting/);
    assert.deepEqual(evaluated, { done: false, options: ['Ответ'], submitButtonText: 'Проголосовать', isLast: true });
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test('delay works with a page that has no waitForTimeout', async () => {
  const bot = new ActiveCitizenBot(config);
  bot.navigateTo = async () => {};
  bot.isCaptcha = async () => false;
  bot.page = { evaluate: async () => true };
  assert.equal(await bot.rateNews('/test'), true);
  assert.equal(bot.stats.newsRated, 1);
});

test('launch failure rejects, cleans up and produces a nonzero exit code', async () => {
  const bot = new ActiveCitizenBot(config);
  const failure = new Error('launch failed');
  let stopped = false;
  bot.launch = async () => { throw failure; };
  bot.stop = async () => { stopped = true; };
  const previousExitCode = process.exitCode;
  const originalError = console.error;
  console.error = () => {};
  try {
    await runMain(bot);
    assert.equal(process.exitCode, 1);
    assert.equal(bot.stats.errors, 1);
    assert.equal(stopped, true);
  } finally {
    process.exitCode = previousExitCode;
    console.error = originalError;
  }
});
