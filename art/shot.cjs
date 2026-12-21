const { chromium } = require('/opt/node-tools/node_modules/playwright');
const fs = require('fs');
(async () => {
  const [svg, out, w, h, clip] = process.argv.slice(2);
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: +w, height: +h } });
  await p.setContent(`<html><body style="margin:0;background:#000">${fs.readFileSync(svg, 'utf8').replace('<svg ', '<svg style="display:block;width:' + w + 'px;height:' + h + 'px" ')}</body></html>`);
  await p.screenshot({ path: out, clip: clip ? JSON.parse(clip) : undefined });
  await b.close();
})();
