import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
const styles = readFileSync(new URL('../src/client.styles.js', import.meta.url), 'utf8')

// Execute the real lamp-decision slice of SessionRow plus the real
// leadingSeatLayout and ongoingBreathDot helpers in a tiny harness, so the
// tree-slot vs flat-corner split is tested by behavior, not regex alone.
const layoutStart = source.indexOf('    function leadingSeatLayout(')
const layoutEnd = source.indexOf("    // Convert the host's ascending", layoutStart)
assert.ok(layoutStart !== -1 && layoutEnd > layoutStart, 'leadingSeatLayout slice found')

const dotLine = source.split('\n').find(l => l.trim().startsWith('const ongoingBreathDot ='))
assert.ok(dotLine && dotLine.includes('bw-ongoing-dot'), 'ongoingBreathDot definition found')

const lampStart = source.indexOf('      const leading = Array.isArray(leadingSeats) ? leadingSeats : EMPTY_LIST')
const lampAnchor = '      const { spacer: leadingSpacer, hasLeading, hideIfEmpty: hideEmptyLeading } = leadingSeatLayout(reserveLeading, leadingMarker, selecting)'
const lampEnd = source.indexOf(lampAnchor, lampStart)
assert.ok(lampStart !== -1 && lampEnd > lampStart, 'SessionRow lamp slice found')
const lampSlice = source.slice(lampStart, lampEnd + lampAnchor.length)

const makeHarness = () => {
  const StateDot = (props) => ({ type: 'StateDot', props })
  const E = (type, props, ...children) => typeof type === 'function' ? type(props || {}) : ({ type, props: props || {}, children })
  const ui = { StateDot }
  const PulseGlow = 'PulseGlow'
  const QuietBoundary = 'QuietBoundary'
  const ShippedSeatOccupant = 'ShippedSeatOccupant'
  const fn = new Function(
    'E', 'ui', 'PulseGlow', 'QuietBoundary', 'ShippedSeatOccupant',
    'node', 'showStatus', 'state', 'primary', 'leadingSeats', 'sessionActions', 't',
    'sessionCornerLamp', 'reserveLeading', 'breathing', 'selecting',
    'EMPTY_LIST',
    layoutSource() + '\n' + dotLine.trim() + '\n' + lampSlice + '\nreturn { leadingMarker, cornerLamp, leadingSpacer, hasLeading, hideEmptyLeading }',
  )
  function layoutSource() { return source.slice(layoutStart, layoutEnd) }
  return (opts) => {
    const statuses = opts.statuses || [{ state: 'idle', label: 'idle' }]
    const primary = statuses[0]
    return fn(
      E, ui, PulseGlow, QuietBoundary, ShippedSeatOccupant,
      opts.node || { id: 's1' }, opts.showStatus, primary.state, primary,
      opts.leadingSeats || [], opts.sessionActions || { standardProps: null, ot: null }, () => '',
      opts.sessionCornerLamp, opts.reserveLeading, opts.breathing || false, opts.selecting || false,
      [],
    )
  }
}

const harness = makeHarness()
const primary = (state) => {
  const s = { state, label: state }
  return { statuses: [s], showStatus: state !== 'idle', sessionCornerLamp: true, reserveLeading: true }
}

test('tree rows with reserved leading slot put our breathing lamps inside the slot (cornerLamp=null)', () => {
  const ongoing = harness(primary('ongoing'))
  assert.equal(ongoing.cornerLamp, null, 'ongoing tree row has no floating corner badge')
  assert.equal(ongoing.hasLeading, true)
  assert.equal(ongoing.leadingSpacer, false)
  assert.match(ongoing.leadingMarker.props.className, /\bbw-row-slot-light\b/)
  assert.match(ongoing.leadingMarker.props.className, /\bbw-ongoing-dot\b/)
  assert.equal(ongoing.leadingMarker.props['data-state'], 'ongoing')
  assert.notEqual(ongoing.leadingMarker.type, 'StateDot', 'tree ongoing replaces official StateDot ring spinner')

  for (const [state, extra] of [['done', {}], ['warning', {}], ['error', {}]]) {
    const r = harness({ ...primary(state), ...extra })
    assert.equal(r.cornerLamp, null, state + ' tree row has no corner badge')
    assert.equal(r.hasLeading, true, state + ' occupies the leading cell')
    assert.equal(r.leadingMarker.type, 'StateDot', state + ' uses official StateDot glyph')
    assert.equal(r.leadingMarker.props.className, 'bw-row-slot-light')
    assert.equal(r.leadingMarker.props.state, state)
    assert.equal(r.leadingMarker.props.size, 10)
  }
})

test('tree idle rows reserve the identical leading cell so titles never shift when status toggles', () => {
  const idle = harness(primary('idle'))
  assert.equal(idle.cornerLamp, null)
  assert.equal(idle.leadingMarker, null)
  assert.equal(idle.leadingSpacer, true, 'idle row renders the 16px spacer in the same slot')
  assert.equal(idle.hasLeading, true)
  assert.equal(idle.hideEmptyLeading, false)
})

test('tree leading-seat decorations still own the slot when idle, status lamp replaces them when active', () => {
  const seats = [{ component: 'Seat' }]
  const idle = harness({ ...primary('idle'), leadingSeats: seats })
  assert.ok(Array.isArray(idle.leadingMarker) && idle.leadingMarker.length === 1, 'idle row renders leading seat in slot')
  assert.equal(idle.cornerLamp, null)
  const running = harness({ ...primary('ongoing'), leadingSeats: seats })
  assert.match(running.leadingMarker.props.className, /\bbw-row-slot-light\b/, 'active row replaces leading seat with slot lamp, never both')
  assert.equal(running.cornerLamp, null)
})

test('flat / ungrouped rows without a reserved slot keep the corner breathing badge and never reserve inline space', () => {
  const runFlat = harness({ ...primary('ongoing'), reserveLeading: false })
  assert.equal(runFlat.leadingMarker, null)
  assert.equal(runFlat.hasLeading, false, 'flat idle/leading layout does not push title for corner badge')
  assert.ok(runFlat.cornerLamp, 'flat ongoing renders corner badge')
  assert.equal(runFlat.cornerLamp.props.className, 'bw-row-corner-light bw-ongoing-dot')
  for (const state of ['done', 'warning', 'error']) {
    const r = harness({ ...primary(state), reserveLeading: false })
    assert.equal(r.cornerLamp.type, 'StateDot')
    assert.equal(r.cornerLamp.props.className, 'bw-row-corner-light')
    assert.equal(r.cornerLamp.props.size, 9)
    assert.equal(r.cornerLamp.props.state, state)
  }
})

test('sessionCornerLamp=false (Restore DSH default) restores native inline StateDot everywhere and hides corner badges', () => {
  for (const reserveLeading of [true, false]) {
    const r = harness({ ...primary('ongoing'), sessionCornerLamp: false, reserveLeading, breathing: false })
    assert.equal(r.cornerLamp, null)
    assert.equal(r.leadingMarker.type, 'StateDot')
    assert.deepEqual(r.leadingMarker.props, { state: 'ongoing' }, 'native StateDot gets no slot/corner class or override size')
    const done = harness({ ...primary('done'), sessionCornerLamp: false, reserveLeading })
    assert.equal(done.cornerLamp, null)
    assert.equal(done.leadingMarker.type, 'StateDot')
    assert.deepEqual(done.leadingMarker.props, { state: 'done' })
  }
})

test('styles: slot lamp stays in-flow and shares breathing halo/core animations without filter clipping', () => {
  assert.ok(styles.includes('.bw-session-row .bw-row-slot-light{position:relative;display:inline-block;flex:none;width:10px;height:10px;background:transparent;pointer-events:none}'))
  assert.ok(styles.includes('.bw-session-row .bw-row-slot-light:not(.bw-ongoing-dot)::before'))
  assert.ok(styles.includes('.bw-session-row .bw-row-slot-light:not(.bw-ongoing-dot)::after'))
  const slotRules = styles.split('\n').filter(l => l.trim().startsWith("'") && l.includes('bw-row-slot-light'))
  assert.ok(slotRules.length >= 3)
  assert.ok(slotRules.every(l => !/(?:^|[;{])filter\s*:/.test(l)), 'no CSS filter on slot lamp rules')
})
