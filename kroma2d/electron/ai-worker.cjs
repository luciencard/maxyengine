/** Processus utilitaire : l'IA tourne ici, jamais dans le processus de l'interface. */
const { createAiCore } = require('./ai-core.cjs');
const core = createAiCore({ modelsDir: process.argv[2], cacheFile: process.argv[3] || null, preferGpu: process.platform === 'win32', log: (m) => process.parentPort.postMessage({ log: m }) });
process.parentPort.on('message', async ({ data: { id, task, args } }) => {
  if (task === 'cancel') { core.cancel(); return; }
  const t = performance.now();
  try {
    const result = await core.run(task, args, (p) => process.parentPort.postMessage({ id, progress: p }));
    process.parentPort.postMessage({ id, result: { ...result, ms: Math.round(performance.now() - t) } });
  } catch (e) { process.parentPort.postMessage({ id, error: String(e.message || e) }); }
});
