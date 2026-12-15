// Synthetic records and independently written prose. No user documents.
export function shareExamples() {
  let seed = 5806559
  const rand = (limit: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed * limit) / 2 ** 32)
  }
  const rows = <T>(n: number, make: (i: number) => T) =>
    Array.from({ length: n }, (_, i) => make(i))
  const hex = (n: number) => rows(n, () => rand(16).toString(16)).join('')
  const id = () => [8, 4, 4, 4, 12].map(hex).join('-')
  const timestamp = (i: number) => new Date(1764633701981 + 7000 * i).toISOString()
  const product = rows(180, (i) => ({
    id: i + 1, name: '产品-' + (i + 1), category: 'F' + i % 7,
    price: 1.25 * i, time: timestamp(i),
  }))
  const crud = rows(90, (i) => ({
    id: id(), user: 'user_' + rand(200), active: !!rand(2),
    cost: rand(100000) / 100, time: timestamp(i), hash: hex(24),
  }))
  const scene = rows(72, (i) => ({
    uuid: id(), name: 'Mesh.' + String(i).padStart(3, '0'),
    position: rows(3, () => (rand(20000) - 10000) / 1000),
    scale: [1, 1, 1], material: 'mat-' + rand(8),
  }))
  return {
    product: JSON.stringify(product),
    crud: JSON.stringify(crud, null, 2),
    scene: JSON.stringify({ camera: { fov: 60 }, children: scene }),
    log: rows(170, (i) =>
      timestamp(i) + ' level=info req=' + hex(16) +
      ' path=/v1/items/' + i + ' latency=' + rand(2500) + 'ms',
    ).join('\n'),
    ids: JSON.stringify(rows(315, id)),
    base64: Buffer.from(rows(3072, () => rand(256))).toString('base64'),
    random: rows(4096, () => String.fromCharCode(33 + rand(94))).join(''),
    tiny: '{"active":true,"id":42,"name":"李雪"}',
    zh: [
      '# 关于定期备份的几个建议',
      '一份可靠的备份至少要满足两个条件：首先能在需要的时候找到，其次能在一台没有现成配置的机器上恢复。很多人习惯把文件夹复制到同一块硬盘的其他位置，平时找回误删的内容很方便，但硬盘损坏时两份数据可能一起消失。',
      '## 想清楚要保存什么',
      '除了文档本身，还需要考虑项目用到的字体、模板和一些很少修改的设置。对于能从公开渠道重新下载的程序，通常只要记下名称和版本即可。大体积的临时文件可以直接排除，以便在有限的空间里多保留几次历史记录。',
      '每天自动运行一次的任务并不适合所有人。如果一天之内可能完成大量工作，可以缩短间隔；如果一年只整理几次照片，设置新文件导入后的提醒就更实际。无论采用哪种办法，最重要的是能够发现任务已经连续失败。',
      '## 安排一次恢复练习',
      '找一个新的目录，从较早的备份中取出几份不同类型的文件，然后用平常的工具打开。照片是否完整？表格中的公式是否仍然有效？加密的压缩包能否顺利解开？这些简单的问题比“任务执行成功”更接近真正需要的结果。',
      '最后，写下操作步骤，并把恢复用的密钥和备份分开放置。需要在紧急情况下接手的人，应当知道去哪里找到这份说明。',
    ].join('\n\n'),
    mixed: [
      '# 在项目里使用 Web Worker',
      '把解析任务移动到后台线程时，最容易遗漏的是消息抵达的顺序。假设用户先打开一份很大的 JSON 文件，紧接着切换到一个空白标签。如果旧任务完成后直接执行 setState，编辑器就会显示错误的内容。',
      '## 把任务和文档绑定',
      '使用 `AbortController` 管理当前操作的生命周期。文档 ID 改变时先取消前一个任务；处理返回值之前，再检查当前版本是否依然匹配。这样即使一个耗时的计算已经完成，旧结果也不会覆盖新的输入。',
      '```ts\nconst controller = new AbortController()\nconst result = await parseFile(source, controller.signal)\nif (current.id === id && current.revision === revision) {\n  showResult(result)\n}\n```',
      '对接首屏时，需要把资源下载和实际计算分开来看。低带宽环境中，一个 WASM 模块有时需要几秒才能装好。把两种耗时混在同一个 timeout 里，会让慢速网络被误判成计算故障。',
      '## 如何做验证',
      '1. 打开开发者工具，清空页面缓存并开启网络限速。\n2. 连续载入两个内容不同的文本文件，切换一次视图。\n3. 在结果面板确认最后一份文档的版本号，并检查控制台没有额外请求。',
      '更多说明可以放进 [浏览器测试笔记](https://example.test/guide/browser)。不必贴出真实的请求参数；构造一段包含中文、emoji 🚀、多个空行与 Windows 路径的示例就够用了。',
    ].join('\r\n\r\n'),
    en: [
      '# Footpaths that outlast a map',
      'It had rained through the night. By the time we reached the gate, a shallow stream had formed in the tractor tracks and the first train to the coast was crossing the viaduct. We left the road there, following a line of beech trees towards the old quarry.',
      'The note in my pocket said to turn right at a red barn. The barn was gone. In its place stood a handful of houses and a sign explaining that the bridge would be closed until the end of the month. A woman walking her dog drew a much shorter route in the mud with the tip of her umbrella.',
      '## What changed on the second visit',
      'In early summer the same valley looked almost unfamiliar. The flooded ground had become a field of long grass, and the canal below the ridge was full of narrow boats. Children watched from the lock as a family tried to steer without bumping into the bank.',
      'We bought apples and bread from a shop that had once been a railway office. Behind the counter hung a photograph of the station taken just before it closed. I could make out the red barn by the platform, with two horses standing in the shade of its roof.',
      'That evening I took a pencil to the instructions. I crossed out the line about the barn and wrote that anyone coming down the hill should listen for water. Even in the dry season, it was possible to hear the mill before the path reached the village.',
    ].join('\n\n'),
    guide: [
      '# Papertrail',
      'A tiny utility for checking broken links in a set of static pages. It follows local references and prints a short list of missing targets. Remote links are ignored unless you enable them explicitly.',
      '## Installation',
      'Install the package from your terminal:',
      '```bash\nnpm install --save-dev papertrail\n```',
      '## Usage',
      'Run the following command from the root of your project:',
      '```bash\nnpx papertrail ./public\n```',
      'By default, the tool scans HTML and Markdown files. To include generated content, pass the output directory as an additional argument. If you are using a custom build step, make sure it finishes before running the check.',
      '## Configuration',
      'Create a file named `papertrail.json` in the project root. Set `exclude` to an array of paths that should be skipped. A path is always relative to the directory that contains the configuration file.',
      '## License',
      'Released under the MIT license.',
    ].join('\n\n'),
    install: [
      '## Getting started',
      'Before you begin, make sure that your local environment has a recent version of Python installed. You can check the version by running `python --version`.',
      'Clone the repository and open a terminal in the project directory. Use a virtual environment to keep the dependencies for this application separate from other projects on your machine.',
      '```sh\npython -m venv .venv\nsource .venv/bin/activate\npip install -r requirements.txt\n```',
      'After the installation is complete, copy the example settings file and edit the values for your database. Start the development server, then open the local address printed in the terminal. If everything is working correctly, the browser displays a list of sample records.',
      '### Troubleshooting',
      'If you see a permission error, check that the current user can write to the data directory. Do not run the application as an administrator just to get past the error.',
    ].join('\n\n'),
  }
}
