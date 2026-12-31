import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {floorAsset, floorTextures, preset, project} from '../src/contracts.ts'

test('every selectable floor has a packaged SVG and a valid recipe', () => {
  const catalog = JSON.parse(readFileSync('public/assets/textures/catalog.json', 'utf8'))
  assert.deepEqual(catalog.textures.map(({id}: {id: string}) => id), floorTextures)
  for (const texture of floorTextures) {
    assert.ok(project.valid({...preset(), texture}))
    const path = floorAsset(texture)
    assert.equal(path, './assets/textures/' + catalog.textures.find((item: {id: string}) => item.id === texture).file)
    assert.match(readFileSync('public/' + path, 'utf8'), /<svg\b/)
  }
  assert.equal(project.valid({...preset(), texture: 'Unknown'}), false)
})
