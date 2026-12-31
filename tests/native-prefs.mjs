import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const client = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
const host = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8')

const colorToRgb = (hex) => {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex || '')
  if (!m) return null
  const v = parseInt(m[1], 16)
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}
const resolveColorValue = (value) => value || ''
const appearanceBlock = client.slice(
  client.indexOf('const STROKE_MAX = 2'),
  client.indexOf('const menuTriggerProps ='),
)
assert.ok(appearanceBlock.length > 0, 'appearance helper block must be discoverable')
const {
  DEFAULT_APPEARANCE, readAppearance, mergeAppearance, strokeStyleOf, strokeColorOf,
} = new Function('colorToRgb', 'resolveColorValue',
  appearanceBlock + '\nreturn { DEFAULT_APPEARANCE, readAppearance, mergeAppearance, strokeStyleOf, strokeColorOf }',
)(colorToRgb, resolveColorValue)

const NATIVE_APPEARANCE = {
  color: '', glow: 0, weight: 0, shadow: false, stroke: false, strokeWidth: 1, strokeColor: '#808080',
}

test('default appearance is native: no outline, color, glow, weight or shadow', () => {
  assert.deepEqual(DEFAULT_APPEARANCE, NATIVE_APPEARANCE)
  assert.deepEqual(readAppearance(undefined), NATIVE_APPEARANCE, 'missing appearance record reads native')
  assert.deepEqual(readAppearance(null), NATIVE_APPEARANCE)
  assert.deepEqual(readAppearance({}), NATIVE_APPEARANCE, 'old snapshot without stroke key reads native OFF')
  assert.equal(strokeStyleOf(readAppearance(undefined)), null, 'default renders no text stroke')
  assert.equal(strokeStyleOf({ color: '#ffffff', strokeWidth: 2 }), null, 'missing stroke key never paints a stroke')
})

test('explicit appearance preferences survive across old and new snapshots', () => {
  const legacy = readAppearance({
    color: '#f85149', glow: 6, weight: 600, shadow: true, strokeWidth: 2, strokeColor: '#ffffff',
  })
  assert.equal(legacy.color, '#f85149', 'explicit color preserved')
  assert.equal(legacy.glow, 6, 'explicit glow preserved')
  assert.equal(legacy.weight, 600, 'explicit weight preserved')
  assert.equal(legacy.shadow, true, 'explicit shadow preserved')
  assert.equal(legacy.strokeWidth, 2, 'explicit width preserved')
  assert.equal(legacy.strokeColor, '#ffffff', 'explicit stroke color preserved')
  assert.equal(legacy.stroke, false, 'absent stroke key means native OFF, not legacy ON')
  assert.equal(readAppearance({ stroke: true }).stroke, true, 'explicit stroke ON preserved')
  assert.equal(readAppearance({ stroke: false }).stroke, false, 'explicit stroke OFF preserved')
  assert.equal(readAppearance({ strokeWidth: 99 }).strokeWidth, 2, 'width still clamps to the slider range')
  assert.equal(readAppearance({ strokeWidth: 0 }).strokeWidth, 1, 'zero width falls back to the default')
  assert.equal(readAppearance({ strokeColor: '' }).strokeColor, '#808080', 'empty picked color falls back to gray')
})

test('row entries override the base field by field and keep explicit stroke choices', () => {
  const native = readAppearance(undefined)
  const colored = mergeAppearance(native, { color: '#f85149', glow: 6 })
  assert.equal(colored.color, '#f85149')
  assert.equal(colored.glow, 6)
  assert.equal(colored.stroke, false, 'row without stroke inherits native OFF')
  const widthOnly = mergeAppearance(native, { strokeWidth: 2 })
  assert.equal(widthOnly.strokeWidth, 2, 'row explicit width preserved')
  assert.equal(widthOnly.stroke, false, 'row width alone does not turn the stroke on')
  assert.equal(mergeAppearance(native, { stroke: true }).stroke, true, 'row explicit ON works')
  const explicitBase = readAppearance({ stroke: true, strokeWidth: 2 })
  assert.equal(mergeAppearance(explicitBase, { color: '#ffffff' }).stroke, true, 'explicit base ON inherited by a row without stroke key')
  assert.equal(mergeAppearance(explicitBase, { stroke: false }).stroke, false, 'row explicit OFF overrides the base')
})

test('stroke renders only for an explicit stroke: true and keeps its geometry', () => {
  assert.equal(strokeStyleOf({ color: '#ffffff', stroke: false }), null)
  assert.equal(strokeStyleOf({ color: '#ffffff', stroke: true, strokeWidth: 1 }).WebkitTextStrokeWidth, '2px', '1px rim paints 2px')
  assert.equal(strokeStyleOf({ color: '#ffffff', stroke: true, strokeWidth: 2 }).WebkitTextStrokeWidth, '4px')
  assert.equal(strokeStyleOf({ color: '#ffffff', stroke: true, strokeWidth: 1 }).paintOrder, 'stroke fill')
  assert.equal(strokeStyleOf({ color: '#ffffff', stroke: true, strokeWidth: 2 }).WebkitTextStrokeColor, '#808080', 'gray is the default pick')
  assert.equal(strokeColorOf({ color: '#ffffff', stroke: true, strokeWidth: 2, strokeColor: '#f85149' }), '#f85149', 'picked color wins')
  assert.equal(strokeStyleOf({ color: '#ffffff', stroke: true, strokeWidth: 2, strokeColor: 'auto' }).WebkitTextStrokeColor, '#000000', 'auto derives the pole')
  assert.equal(strokeStyleOf({ color: '#0b0b0b', stroke: true, strokeWidth: 1, strokeColor: 'auto' }).WebkitTextStrokeColor, '#ffffff')
  assert.match(strokeStyleOf({ color: '', stroke: true, strokeWidth: 1, strokeColor: 'auto' }).WebkitTextStrokeColor, /--bw-stroke-color/)
})

test('fresh view store bakes the native appearance literal in lockstep with DEFAULT_APPEARANCE', () => {
  const m = /prefs: \{ sessionLimit: 'dsh', sessionAgeDays: 0, appearance: \{([^}]*)\}/.exec(client)
  assert.ok(m, 'init must bake an appearance record for fresh installs')
  const baked = {}
  for (const part of m[1].split(',')) {
    const [key, ...rest] = part.split(':').map((s) => s.trim())
    baked[key] = rest.join(':').trim()
  }
  assert.equal(baked.color, "''")
  assert.equal(baked.glow, '0')
  assert.equal(baked.weight, '0')
  assert.equal(baked.shadow, 'false')
  assert.equal(baked.stroke, String(DEFAULT_APPEARANCE.stroke))
  assert.equal(baked.strokeWidth, String(DEFAULT_APPEARANCE.strokeWidth))
  assert.equal(baked.strokeColor, "'" + DEFAULT_APPEARANCE.strokeColor + "'")
})

test('status breathing defaults OFF and only an explicit true keeps it on', () => {
  assert.ok(client.includes('const statusPulse = prefs.statusPulse === true'), 'settings card reads explicit opt-in')
  assert.ok(client.includes('const statusPulse = prefsMap.statusPulse === true'), 'tree renderer reads explicit opt-in')
  assert.doesNotMatch(client, /statusPulse !== false/, 'missing statusPulse key must not default ON')
  assert.match(host, /statusPulse: Schema\.boolean\(\)\.default\(false\)\.volatile\(\)/, 'host Config defaults the same way')
  assert.doesNotMatch(host, /statusPulse: Schema\.boolean\(\)\.default\(true\)/)
})

test('other existing opt-in appearance prefs stay opt-in and host-synced fields stay declared', () => {
  assert.ok(client.includes('const autoStyle = prefs.autoStyle === true'))
  assert.ok(client.includes('const autoStyle = prefsMap.autoStyle === true'))
  assert.ok(client.includes('const showCount = prefs.showCount === true'))
  assert.ok(client.includes('const showCount = prefsMap.showCount === true'))
  assert.ok(client.includes('const currentHighlight = prefs.currentHighlight === true'))
  assert.ok(client.includes('rowActionsEnabled = prefsMap.rowActions !== false'), 'native row quick actions stay on by default')
  assert.ok(client.includes("HOST_CONFIG_FIELDS = new Set(['statusPulse', 'styling', 'appearance'])"))
  assert.ok(client.includes('if (HOST_CONFIG_FIELDS.has(key)) scopeSet(key, value)'))
  assert.match(host, /styling: Schema\.dict\(Schema\.any\(\)\)\.default\(\{\}\)\.volatile\(\)/)
  assert.match(host, /appearance: Schema\.dict\(Schema\.any\(\)\)\.default\(\{\}\)\.volatile\(\)/)
})

test('default workspace/group icon mode resolves to the native official folder glyph', () => {
  const fn = client.slice(client.indexOf('const resolveIconName = (name) => {'), client.indexOf('/** Render a primitives icon by name'))
  const ui = { IconFolderOpenRegular: () => null, IconFolderCloseRegular: () => null }
  const { resolveIconName } = new Function('ui', fn + '\nreturn { resolveIconName }')(ui)
  assert.equal(resolveIconName('IconFolderOpen16'), 'IconFolderOpenRegular')
  assert.equal(resolveIconName('IconFolderClose16'), 'IconFolderCloseRegular')
  assert.equal(resolveIconName('solid'), '', 'legacy slot names are resolved by iconOf, not primitives')
})
