import { describe, test } from 'node:test'
import assert from 'node:assert/strict'

import { mkdtempSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

import Flame from '../src/flame'

const Seneca = require('seneca')

// What jest's toContain checked on a string: text is a string that
// includes part.
function assertIncludes(text: any, part: string) {
  assert.equal(typeof text, 'string')
  assert.ok(
    text.includes(part),
    JSON.stringify(text) + ' does not include ' + JSON.stringify(part)
  )
}

function sleep(time: number) {
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve(true)
    }, time)
  })
}

describe('flame', () => {
  test('happy', async () => {
    const seneca = Seneca({ legacy: false }).test().use(Flame)
    await seneca.ready()
    assert.deepEqual(await seneca.post('sys:flame,cmd:capture_status'), {
      status: false,
    })
    await seneca.close()
  })

  test('collects-data', { timeout: 10000 }, async () => {
    const seneca = Seneca({ legacy: false })
      .test()
      .use(Flame, { capture: true })
      .add('a:1', function b1(this: any, msg: any, reply: any) {
        setTimeout(() => {
          reply({ x: 1 + msg.x })
        }, 400 + 400 * Math.random())
      })

    await seneca.post('a:1')

    await sleep(1000)

    const flameChart = await seneca.post('sys:flame,cmd:get')
    const { children } = flameChart
    assert.ok(children instanceof Array)
    assert.equal(children.length, 1)

    const rootPlugin = flameChart.children.find((c: any) => c.name === 'root$')
    assert.notEqual(rootPlugin, undefined)
    assert.equal(rootPlugin.children.length, 1)
    assertIncludes(rootPlugin.children[0].name, 'a:1')

    // An unchanged graph is not sent again.
    assert.deepEqual(await seneca.post('sys:flame,cmd:get,cached:true'),
      flameChart
    )
    assert.deepEqual(await seneca.post('sys:flame,cmd:get,cached:true'), {
      data: false,
    })

    // Checks if it creates and gets data for individual graph's
    const { id } = await seneca.post('sys:flame,cmd:create_frame')

    await seneca.post('a:1')
    await sleep(1000)

    const { success, data } = await seneca.post(
      `sys:flame,cmd:get_frame,id:${id}`
    )
    assert.equal(success, true)
    assert.notEqual(data, null)

    assert.equal(data.children.length, 1)

    await seneca.close()
  })

  // @seneca/debug starts and stops capture with sys:flame,capture:<bool>.
  test('capture', async () => {
    const seneca = Seneca({ legacy: false })
      .test()
      .use(Flame)
      .message('a:1', async function a1(msg: any) {
        return { x: msg.x }
      })
    await seneca.ready()

    await seneca.post('a:1,x:1')
    await sleep(200)
    assert.deepEqual((await seneca.post('sys:flame,cmd:get')).children, [])

    assert.deepEqual(await seneca.post('sys:flame,capture:true'), {
      capture: true,
    })
    assert.deepEqual(await seneca.post('sys:flame,cmd:capture_status'), {
      status: true,
    })

    await seneca.post('a:1,x:2')
    await sleep(200)
    const graph = await seneca.post('sys:flame,cmd:get')
    assert.deepEqual(graph.children.map((c: any) => c.name), ['root$'])

    assert.deepEqual(await seneca.post('sys:flame,capture:false'), {
      capture: false,
    })
    assert.deepEqual(await seneca.post('sys:flame,cmd:capture_status'), {
      status: false,
    })

    // The close action that stops capture is the plugin's, and it passes
    // the close on to the other close actions.
    assert.equal(seneca.find('sys:seneca,cmd:close').plugin_name, 'flame')
    await seneca.close()
    assert.equal(seneca.flags.closed, true)
  })

  // A message that matches no action has no plugin metadata.
  test('no-action', async () => {
    const seneca = Seneca({ legacy: false })
      .test()
      .quiet()
      .use(Flame, { capture: true })
    await seneca.ready()

    await assert.rejects(seneca.post('not:found'), {
      code: 'act_not_found',
    })
    assert.deepEqual(await seneca.post('sys:flame,cmd:capture_status'), {
      status: true,
    })

    await seneca.close()
  })

  test('frames', async () => {
    const seneca = Seneca({ legacy: false })
      .test()
      .use(Flame)
      .message('a:1', async function a1(msg: any) {
        return { x: msg.x }
      })
    await seneca.ready()

    const { id } = await seneca.post('sys:flame,cmd:create_frame')

    await seneca.post('a:1,x:1')
    await sleep(200)
    assert.equal(
      (await seneca.post('sys:flame,cmd:get_frame', { id })).data.children
        .length,
      1
    )

    // A paused frame records nothing.
    assert.deepEqual(
      await seneca.post('sys:flame,cmd:toggle_frame', { id, state: 'off' }),
      { success: true }
    )
    await seneca.post('a:1,x:2')
    await sleep(200)
    const paused = await seneca.post('sys:flame,cmd:get_frame', { id })
    assert.equal(paused.data.children[0].children[0]._inner.count, 1)

    assert.deepEqual(
      await seneca.post('sys:flame,cmd:toggle_frame', { id, state: 'on' }),
      { success: true }
    )
    await seneca.post('a:1,x:3')
    await sleep(200)
    const resumed = await seneca.post('sys:flame,cmd:get_frame', { id })
    assert.equal(resumed.data.children[0].children[0]._inner.count, 2)

    const destroyed = await seneca.post('sys:flame,cmd:destroy_flame', { id })
    assert.equal(destroyed.success, true)
    assert.equal(destroyed.data.children.length, 1)

    for (const msg of [
      'sys:flame,cmd:toggle_frame',
      'sys:flame,cmd:toggle_frame,state:on,id:x',
      'sys:flame,cmd:get_frame',
      'sys:flame,cmd:get_frame,id:x',
      'sys:flame,cmd:destroy_flame',
      'sys:flame,cmd:destroy_flame,id:x',
    ]) {
      assert.equal((await seneca.post(msg)).success, false)
    }

    await seneca.close()
  })

  test('snapshot', async () => {
    const seneca = Seneca({ legacy: false }).test().use(Flame)
    await seneca.ready()

    // Without a valid format the action replies once.
    assert.deepEqual(await seneca.post('sys:flame,cmd:snapshot'), {
      message: 'No format found.',
    })
    assert.deepEqual(await seneca.post('sys:flame,cmd:snapshot,format:pdf'), {
      message: 'No format found.',
    })

    // Snapshots are written below the working directory.
    const cwd = process.cwd()
    const dir = mkdtempSync(join(tmpdir(), 'seneca-flame-'))
    try {
      process.chdir(dir)

      const json = await seneca.post('sys:flame,cmd:snapshot,format:json')
      assert.match(json.filename, /-snapshot\.json$/)
      assert.equal(JSON.parse(readFileSync(json.filename, 'utf8')).name,
        'root'
      )

      const html = await seneca.post('sys:flame,cmd:snapshot,format:html')
      assert.match(html.filename, /index\.html$/)
      const text = readFileSync(html.filename, 'utf8')
      assert.ok(!text.includes('$JSON_FILE'))
      assert.ok(text.includes('-snapshot.json'))
    } finally {
      process.chdir(cwd)
      rmSync(dir, { recursive: true, force: true })
    }

    await seneca.close()
  })
})
