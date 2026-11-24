import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROGRAM_COLOR_PRESETS,
  normalizeHexColor,
  getContrastRatio,
  ensureAccessibleAccentHex,
  buildThemeCssVariables
} from './themePalette';

test('all curated program color presets expose valid hex codes and WCAG AA accessible primary buttons', () => {
  const seenIds = new Set<string>();
  for (const preset of PROGRAM_COLOR_PRESETS) {
    assert.ok(!seenIds.has(preset.id), `Duplicate preset id: ${preset.id}`);
    seenIds.add(preset.id);
    assert.match(preset.primaryHex, /^#[0-9A-F]{6}$/);
    const vars = buildThemeCssVariables(preset.id);
    assert.ok(vars['--color-sky-600'], `Missing --color-sky-600 for ${preset.id}`);
    assert.ok(vars['--app-canvas-bg'], `Missing --app-canvas-bg for ${preset.id}`);
    const contrast = getContrastRatio(vars['--color-sky-600'], '#FFFFFF');
    assert.ok(contrast >= 4.5, `Preset ${preset.id} primary contrast (${contrast}) must be >= 4.5`);
  }
});

test('rosa_pastel preset preserves exact + Ortodoncia pastel palette defaults', () => {
  const vars = buildThemeCssVariables('rosa_pastel');
  assert.equal(vars['--color-sky-600'], '#B3396C');
  assert.equal(vars['--color-sky-700'], '#932B57');
  assert.equal(vars['--app-canvas-bg'], '#FDF8FA');
  assert.equal(vars['--app-canvas-dark'], '#140D12');
});

test('custom bright pastel operator colors are automatically darkened for WCAG AA white text legibility', () => {
  assert.equal(normalizeHexColor('#f4a6c1'), '#F4A6C1');
  assert.equal(normalizeHexColor('bad-hex', '#B3396C'), '#B3396C');

  // Very light pastel pink (#FFD1DC) would fail contrast with white text unless clamped
  const safeAccent = ensureAccessibleAccentHex('#FFD1DC', 4.5);
  assert.ok(getContrastRatio(safeAccent, '#FFFFFF') >= 4.5);

  const customVars = buildThemeCssVariables('custom', '#FFD1DC');
  assert.equal(customVars['--color-sky-600'], safeAccent);
  assert.ok(customVars['--app-gradient-from']);
  assert.ok(customVars['--app-gradient-to']);
});
