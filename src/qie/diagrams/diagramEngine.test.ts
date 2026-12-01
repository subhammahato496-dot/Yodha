import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NOT_TO_SCALE_NOTE,
  escapeXml,
  extractExplicitDiagramQuantities,
  generateQuestionDiagram,
} from './diagramEngine';

test('Physics inclined plane extracts explicit mass, angle, and friction without inventing extra values', () => {
  const result = generateQuestionDiagram(
    'A block of mass 5 kg slides down a rough inclined plane of angle 30° with coefficient of friction μ = 0.2.'
  );
  assert.equal(result.subject, 'Physics');
  assert.equal(result.diagramKind, 'inclined_plane');
  assert.ok(result.extractedQuantities.includes('m = 5 kg'));
  assert.ok(result.extractedQuantities.includes('θ = 30°'));
  assert.ok(result.extractedQuantities.includes('μ = 0.2'));
  assert.ok(result.svgMarkup.includes(NOT_TO_SCALE_NOTE));
  assert.ok(result.svgDataUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
});

test('Chemistry reaction energy profile & Mathematics complex plane classify accurately', () => {
  const chem = generateQuestionDiagram(
    'Draw the reaction coordinate diagram showing activation energy and transition state for an exothermic reaction.'
  );
  assert.equal(chem.subject, 'Chemistry');
  assert.equal(chem.diagramKind, 'energy_profile');

  const math = generateQuestionDiagram(
    'Plot the locus of complex number z on the Argand plane with modulus |z| = 4.'
  );
  assert.equal(math.subject, 'Mathematics');
  assert.equal(math.diagramKind, 'complex_plane');
});

test('Missing numerical dimensions are never fabricated', () => {
  const parsed = extractExplicitDiagramQuantities(
    'A smooth pulley connects two blocks of unknown masses over a frictionless peg.'
  );
  assert.equal(parsed.quantities.length, 0);
  const diag = generateQuestionDiagram(
    'A smooth pulley connects two blocks of unknown masses over a frictionless peg.'
  );
  assert.equal(diag.diagramKind, 'pulley_system');
  assert.ok(diag.svgMarkup.includes('No explicit numeric dimensions stated'));
});

test('escapeXml prevents SVG injection in custom label overrides', () => {
  const escaped = escapeXml('<script>alert("x")</script>');
  assert.equal(escaped.includes('<script>'), false);
  const diag = generateQuestionDiagram('A block on a table', 'Physics', {
    primaryLabel: '<script>bad</script>',
  });
  assert.equal(diag.svgMarkup.includes('<script>'), false);
});
