import { expect, test } from '@jest/globals';
import { validateCaseId, validateCaseInput } from '../../src/cases/validation';
import { mapAnalysis, mapCase } from '../../src/cases/mapping';
import { UnavailableCasesGateway } from '../../src/cases/cases.gateway';
import { analysisFixture, caseFixture } from '../support/cases-fixtures';

test('normaliza entrada y omite enlace ausente sin modificar el contenido interior', () => {
  expect(validateCaseInput({ offerText: ' Oferta\ncompleta ', declaredSeller: ' Vendedor ', offerUrl: null }))
    .toEqual({ offerText: 'Oferta\ncompleta', declaredSeller: 'Vendedor' });
  expect(validateCaseInput({ offerText: 'Oferta', declaredSeller: 'Vendedor', offerUrl: ' https://example.test/oferta ' }).offerUrl)
    .toBe('https://example.test/oferta');
});
test.each([null, {}, { offerText: '', declaredSeller: 'Vendedor' }, { offerText: 'x'.repeat(10001), declaredSeller: 'Vendedor' },
  { offerText: 'Oferta', declaredSeller: '' }, { offerText: 'Oferta', declaredSeller: 'x'.repeat(201) },
  ...['', 'javascript:alert(1)', 'https://user:pass@example.test', 'https://example.test/\nabc', 'x'.repeat(2049), 42]
    .map((offerUrl) => ({ offerText: 'Oferta', declaredSeller: 'Vendedor', offerUrl })),
  { offerText: 'Oferta', declaredSeller: 'Vendedor', ownerId: 'ajeno' }])
  ('rechaza entrada inválida sin delegarla', (value) => expect(() => validateCaseInput(value)).toThrow());
test.each([null, '', 5, 'x'.repeat(129)])('rechaza identificador inválido', (value) => {
  expect(() => validateCaseId(value)).toThrow();
});
test('identificador es opaco y proyección pública omite propietario', () => {
  expect(validateCaseId('case-test')).toBe('case-test');
  expect(mapCase({ ...caseFixture, accountId: 'dato-interno' })).toEqual(caseFixture);
  expect(mapAnalysis({ ...analysisFixture, ownerId: 'dato-interno' }, caseFixture.id)).toEqual(analysisFixture);
});
test.each([null, { ...caseFixture, id: '' }, { ...caseFixture, status: 'UNKNOWN' }, { ...caseFixture, createdAt: '' }])
  ('rechaza casos incompatibles del proveedor', (value) => expect(() => mapCase(value)).toThrow());
test.each([null, { ...analysisFixture, score: 101 }, { ...analysisFixture, score: -1 },
  { ...analysisFixture, band: 'UNKNOWN' }, { ...analysisFixture, caseId: 'ajeno' },
  { ...analysisFixture, thresholds: null }, { ...analysisFixture, activatedRules: null }])
  ('rechaza análisis incompatibles sin calcular reemplazos', (value) => {
    expect(() => mapAnalysis(value, caseFixture.id)).toThrow();
  });
test('proyecta reglas y evidencias conservando datos del servicio', () => {
  const data = { ...analysisFixture, activatedRules: [{ id: 'r', description: 'Regla', version: 'v1', weight: 50, evidenceIds: ['e'] }],
    evidence: [{ id: 'e', ruleId: 'r', description: 'Evidencia', excerpt: 'Texto' }] };
  expect(mapAnalysis(data, caseFixture.id)).toEqual(data);
});
test('sin configuración no se inventan casos ni análisis', async () => {
  const gateway = new UnavailableCasesGateway();
  for (const operation of [() => gateway.create(), () => gateway.get(), () => gateway.analysis()]) {
    await expect(operation()).rejects.toHaveProperty('extensions.code', 'SERVICE_UNAVAILABLE');
  }
});
