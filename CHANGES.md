# Changes

## 2.0.0 2026-11-22

First entry of this change log. Earlier versions are on npm and in the git
history.

* Seneca 4: the peer dependency is `seneca` `^4.0.0` (was `>=3`). Seneca 3
  users stay on `@seneca/flame@1`.
* Node.js 24 or later (`engines.node` `>=24`).
* The dependency and peer dependency `seneca-promisify` are removed. Seneca 4
  has promises built in, and the plugin never used it (D4).
* Capture stops when the instance closes. The close action is registered
  with `this.destroy`, so the close actions of other plugins run as well
  (D4). 1.0.1 used `role:seneca,cmd:close` and did not call them.
* A message that runs no action, such as one that matches no pattern, no
  longer makes the outward step throw a `TypeError`; it is not recorded.
* `sys:flame,cmd:toggle_frame` replies `{ success: true }`; 1.0.1 did not
  reply, so the caller timed out. `sys:flame,cmd:snapshot` without a valid
  `format` replies once; 1.0.1 replied twice.
* `sys:flame,cmd:snapshot,format:html` works from the published package:
  the build copies the HTML template to `dist/Snapshot/html`, which 1.0.1
  did not ship.
* `sys:flame,capture:<bool>`, which `@seneca/debug` sends, is unchanged.
* The build uses TypeScript 5.9 and `@types/node` 24; it failed with
  TypeScript 4.7 on Node.js 24.
* `repository`, `homepage`, `description` and `keywords` describe this
  package; they were copied from `@seneca/gateway`.
* Tests run on the Node.js test runner (`node:test`) with
  `node:assert/strict` instead of jest 28. The tests stay in TypeScript:
  `npm test` compiles them with `src/` into `dist-test/` (`tsc -p test`,
  ignored by git), copies the snapshot HTML template next to the compiled
  `Snapshot` module, as `npm run build` does for `dist/`, and runs them. The
  compile includes only the test files of `test/`, since the express
  examples there do not compile. The 6 tests are the same. `toEqual` and
  `toBe` are `equal` or `deepEqual`, `toHaveLength` compares `length`,
  `toContain` and `toMatch` on strings are `includes` and `match`,
  `.rejects.toMatchObject` is `assert.rejects` with the error `code`, and
  the jest timeout is a `timeout` option. `npm test` prints a coverage
  report of `src/`, as jest did, with no threshold. jest, `@types/jest`,
  esbuild, esbuild-jest, `jest.config.js` and the `test-watch` script are
  removed. The repository has an `.nvmrc` that selects Node.js 24.
