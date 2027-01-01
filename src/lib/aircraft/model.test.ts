import { describe, expect, it } from 'vitest';
import { AIRCRAFT_CATALOG, CATALOG_ENTRIES, TYPE_CODE_ALIASES } from './catalog';
import {
  LIVERY_PRESETS,
  NEUTRAL_LIVERY,
  formatRegistrationLabel,
  inferFamilyFromTypeCode,
  normaliseTypeCode,
  resolveAircraftModel,
  resolveLivery,
} from './model';

const REQUIRED_TYPE_CODES = [
  'A20N',
  'A21N',
  'A319',
  'A320',
  'A321',
  'A333',
  'A359',
  'A35K',
  'B738',
  'B38M',
  'B39M',
  'B77W',
  'B789',
  'B78X',
  'B752',
  'E190',
  'E195',
  'E295',
  'AT76',
  'DH8D',
  'CRJ9',
  'C56X',
  'C25A',
  'EC45',
  'EC35',
  'PC12',
  'C172',
];

const HEX = /^#[0-9a-fA-F]{6}$/;

describe('aircraft catalog', () => {
  it('contains at least 20 real ICAO type designators including the required set', () => {
    expect(CATALOG_ENTRIES.length).toBeGreaterThanOrEqual(20);
    for (const code of REQUIRED_TYPE_CODES) {
      expect(AIRCRAFT_CATALOG[code], `missing ${code}`).toBeDefined();
    }
  });

  it('has unique, well-formed entries with plausible dimensions and engine data', () => {
    const seen = new Set<string>();
    for (const entry of CATALOG_ENTRIES) {
      expect(seen.has(entry.typeCode)).toBe(false);
      seen.add(entry.typeCode);
      expect(entry.typeCode).toMatch(/^[A-Z0-9]{3,4}$/);
      expect(entry.displayName.length).toBeGreaterThan(3);
      expect(entry.family).not.toBe('generic');
      expect(entry.note.toLowerCase()).toContain('type-exact');

      const { length, wingspan, height } = entry.dimensionsM;
      for (const dim of [length, wingspan, height]) {
        expect(Number.isFinite(dim)).toBe(true);
        expect(dim).toBeGreaterThan(2.5);
        expect(dim).toBeLessThan(90);
      }
      expect(length).toBeGreaterThan(height);

      if (entry.family === 'helicopter') {
        expect(entry.engineType).toBe('none');
        expect(entry.enginePlacement).toBe('none');
      } else {
        expect(entry.engines).toBeGreaterThanOrEqual(1);
        expect(entry.engines).toBeLessThanOrEqual(4);
        expect(entry.engineType).not.toBe('none');
      }
      if (entry.tTail) {
        expect(['wing', 'tail']).toContain(entry.enginePlacement);
      }
    }
  });

  it('records the expected real-world proportions for key types', () => {
    expect(AIRCRAFT_CATALOG.A20N.dimensionsM).toEqual({ length: 37.6, wingspan: 35.8, height: 11.76 });
    expect(AIRCRAFT_CATALOG.B738.dimensionsM.length).toBeCloseTo(39.47, 2);
    expect(AIRCRAFT_CATALOG.B77W.dimensionsM.length).toBeGreaterThan(AIRCRAFT_CATALOG.B789.dimensionsM.length);
    expect(AIRCRAFT_CATALOG.B78X.dimensionsM.length).toBeGreaterThan(AIRCRAFT_CATALOG.B789.dimensionsM.length);
    expect(AIRCRAFT_CATALOG.A35K.dimensionsM.length).toBeGreaterThan(AIRCRAFT_CATALOG.A359.dimensionsM.length);
    expect(AIRCRAFT_CATALOG.CRJ9.enginePlacement).toBe('tail');
    expect(AIRCRAFT_CATALOG.CRJ9.tTail).toBe(true);
    expect(AIRCRAFT_CATALOG.AT76.engineType).toBe('turboprop');
    expect(AIRCRAFT_CATALOG.C172.highWing).toBe(true);
    expect(AIRCRAFT_CATALOG.EC35.fenestron).toBe(true);
  });
});

describe('resolveAircraftModel — type-exact hits', () => {
  it('resolves known type codes as exact with catalog dimensions', () => {
    const spec = resolveAircraftModel({ typeCode: 'A20N' });
    expect(spec.exact).toBe(true);
    expect(spec.typeCode).toBe('A20N');
    expect(spec.family).toBe('narrowbody');
    expect(spec.displayName).toBe('Airbus A320neo');
    expect(spec.dimensionsM).toEqual({ length: 37.6, wingspan: 35.8, height: 11.76 });
    expect(spec.engines).toBe(2);
    expect(spec.engineType).toBe('jet');
    expect(spec.enginePlacement).toBe('wing');
    expect(spec.winglets).toBe(true);
    expect(spec.tTail).toBe(false);
    expect(spec.livery).toBeNull();
    expect(spec.note).toContain('Type-exact');
  });

  it('marks every catalog type as exact', () => {
    for (const code of REQUIRED_TYPE_CODES) {
      const spec = resolveAircraftModel({ typeCode: code });
      expect(spec.exact, code).toBe(true);
      expect(spec.typeCode).toBe(code);
      expect(spec.family).toBe(AIRCRAFT_CATALOG[code].family);
    }
  });

  it('normalises case, whitespace and separators', () => {
    expect(resolveAircraftModel({ typeCode: '  a359 ' }).typeCode).toBe('A359');
    expect(resolveAircraftModel({ typeCode: 'a359' }).exact).toBe(true);
    expect(resolveAircraftModel({ typeCode: 'b738' }).typeCode).toBe('B738');
    expect(resolveAircraftModel({ typeCode: 'e190' }).displayName).toBe('Embraer E190');
    const spec = resolveAircraftModel({ typeCode: '  b77w\t' });
    expect(spec.exact).toBe(true);
    expect(spec.typeCode).toBe('B77W');
  });

  it('accepts unambiguous common aliases as their catalog type', () => {
    expect(resolveAircraftModel({ typeCode: 'B737-800' }).typeCode).toBe('B738');
    expect(resolveAircraftModel({ typeCode: 'B737-800' }).exact).toBe(true);
    expect(resolveAircraftModel({ typeCode: 'B737 MAX 8' }).typeCode).toBe('B38M');
    expect(resolveAircraftModel({ typeCode: 'A320neo' }).typeCode).toBe('A20N');
    expect(resolveAircraftModel({ typeCode: 'Q400' }).typeCode).toBe('DH8D');
    for (const alias of Object.keys(TYPE_CODE_ALIASES)) {
      const spec = resolveAircraftModel({ typeCode: alias });
      expect(spec.exact, alias).toBe(true);
      expect(AIRCRAFT_CATALOG[spec.typeCode ?? '']).toBeDefined();
    }
  });

  it('returns fresh objects that callers cannot use to mutate the catalog', () => {
    const first = resolveAircraftModel({ typeCode: 'A320' });
    first.dimensionsM.length = 1;
    const second = resolveAircraftModel({ typeCode: 'A320' });
    expect(second.dimensionsM.length).toBe(37.57);
  });
});

describe('resolveAircraftModel — fallbacks', () => {
  it('never claims exactness for unknown codes and explains the placeholder', () => {
    const spec = resolveAircraftModel({ typeCode: 'ZZZZ' });
    expect(spec.exact).toBe(false);
    expect(spec.typeCode).toBe('ZZZZ');
    expect(spec.family).toBe('generic');
    expect(spec.displayName).toContain('ZZZZ');
    expect(spec.displayName.toLowerCase()).toContain('representative');
    expect(spec.note.toLowerCase()).toContain('representative');
    expect(spec.note.toLowerCase()).toContain('not type-exact');
    expect(spec.dimensionsM.length).toBeGreaterThan(10);
    expect(spec.engines).toBe(2);
    expect(spec.engineType).toBe('jet');
    expect(spec.enginePlacement).toBe('wing');
    expect(spec.livery).toBeNull();
  });

  it('lower-cases and trims unknown codes', () => {
    const spec = resolveAircraftModel({ typeCode: '  zz9z ' });
    expect(spec.typeCode).toBe('ZZ9Z');
    expect(spec.exact).toBe(false);
    expect(spec.note).toContain('ZZ9Z');
  });

  it('infers a broad representative family from recognisable prefixes without marking exact', () => {
    const cases: Array<[string, string]> = [
      ['A329', 'narrowbody'],
      ['A321X', 'narrowbody'],
      ['B735', 'narrowbody'],
      ['B773', 'widebody'],
      ['B74X', 'widebody'],
      ['CRJ7', 'regional'],
      ['E175', 'regional'],
      ['AT75', 'turboprop'],
      ['DH8C', 'turboprop'],
      ['EC30', 'helicopter'],
      ['PC6', 'light'],
      ['C182', 'light'],
    ];
    for (const [code, family] of cases) {
      const spec = resolveAircraftModel({ typeCode: code });
      expect(spec.exact, code).toBe(false);
      expect(spec.family, code).toBe(family);
      expect(spec.typeCode, code).toBe(code);
      expect(spec.note.toLowerCase(), code).toContain('not type-exact');
      expect(spec.note.toLowerCase(), code).toContain('representative');
      expect(spec.note, code).toContain(code);
    }
    expect(inferFamilyFromTypeCode('zzzz')).toBeNull();
    expect(inferFamilyFromTypeCode(null)).toBeNull();
  });

  it('gives inferred families representative layouts where useful', () => {
    const helicopter = resolveAircraftModel({ typeCode: 'EC30' });
    expect(helicopter.engineType).toBe('none');
    expect(helicopter.enginePlacement).toBe('none');
    const turboprop = resolveAircraftModel({ typeCode: 'AT75' });
    expect(turboprop.engineType).toBe('turboprop');
    expect(turboprop.tTail).toBe(true);
    const widebody = resolveAircraftModel({ typeCode: 'B773' });
    expect(widebody.dimensionsM.wingspan).toBeGreaterThan(50);
  });

  it('handles missing or blank type codes', () => {
    for (const typeCode of [null, undefined, '', '   ']) {
      const spec = resolveAircraftModel({ typeCode });
      expect(spec.exact).toBe(false);
      expect(spec.typeCode).toBeNull();
      expect(spec.family).toBe('generic');
      expect(spec.displayName).toBe('Aircraft type unavailable');
      expect(spec.note.toLowerCase()).toContain('representative');
      expect(spec.note.toLowerCase()).toContain('not type-exact');
    }
    expect(normaliseTypeCode('  ')).toBeNull();
    expect(normaliseTypeCode(undefined)).toBeNull();
  });
});

describe('livery mapping', () => {
  it('maps callsign prefixes to European carriers', () => {
    const expected: Array<[string, string]> = [
      ['DLH123', 'DLH'],
      ['EWG42', 'EWG'],
      ['RYR1234', 'RYR'],
      ['EJU84AB', 'EJU'],
      ['EZS12', 'EJU'],
      ['WZZ9', 'WZZ'],
      ['AUA51', 'AUA'],
      ['SAS123', 'SAS'],
      ['KLM100', 'KLM'],
      ['AFR12', 'AFR'],
      ['BAW456', 'BAW'],
      ['SWR33', 'SWR'],
      ['LOT2', 'LOT'],
      ['THY7', 'THY'],
      ['IBE31', 'IBE'],
      ['TAP4', 'TAP'],
      ['FIN9', 'FIN'],
      ['VLG22', 'VLG'],
      ['TRA5', 'TRA'],
      ['NOZ12', 'NOZ'],
      ['SEH77', 'SEH'],
      ['AEE6', 'AEE'],
    ];
    for (const [callsign, key] of expected) {
      const livery = resolveLivery({ callsign });
      expect(livery, callsign).not.toBeNull();
      expect(livery?.key, callsign).toBe(key);
      expect(livery?.name.length).toBeGreaterThan(1);
      expect(livery?.primary).toMatch(HEX);
      expect(livery?.secondary).toMatch(HEX);
      expect(livery?.accent).toMatch(HEX);
    }
  });

  it('handles lower-case, spaced and punctuated callsigns', () => {
    expect(resolveLivery({ callsign: 'dlh 123' })?.key).toBe('DLH');
    expect(resolveLivery({ callsign: 'ryr-4' })?.key).toBe('RYR');
    expect(resolveLivery({ callsign: '  Swr 12 ' })?.key).toBe('SWR');
  });

  it('maps operator names when the callsign prefix is missing or unknown', () => {
    const cases: Array<[string, string]> = [
      ['Lufthansa', 'DLH'],
      ['Eurowings', 'EWG'],
      ['Eurowings Discover', 'EWG'],
      ['Ryanair', 'RYR'],
      ['easyJet', 'EJU'],
      ['Wizz Air', 'WZZ'],
      ['Austrian Airlines', 'AUA'],
      ['SAS Scandinavian Airlines', 'SAS'],
      ['KLM Royal Dutch Airlines', 'KLM'],
      ['Air France', 'AFR'],
      ['British Airways', 'BAW'],
      ['SWISS', 'SWR'],
      ['LOT Polish Airlines', 'LOT'],
      ['Turkish Airlines', 'THY'],
      ['Iberia', 'IBE'],
      ['TAP Air Portugal', 'TAP'],
      ['Finnair', 'FIN'],
      ['Vueling', 'VLG'],
      ['Transavia', 'TRA'],
      ['Norwegian Air Shuttle', 'NOZ'],
      ['Sky Express', 'SEH'],
      ['Aegean Airlines', 'AEE'],
      ['ITA Airways', 'ITY'],
    ];
    for (const [operator, key] of cases) {
      expect(resolveLivery({ operator })?.key, operator).toBe(key);
      expect(resolveLivery({ callsign: 'UNK123', operator })?.key, operator).toBe(key);
    }
  });

  it('prefers a recognised callsign prefix over a conflicting operator', () => {
    expect(resolveLivery({ callsign: 'DLH123', operator: 'Ryanair' })?.key).toBe('DLH');
    expect(resolveLivery({ callsign: 'RYR9', operator: 'Lufthansa' })?.key).toBe('RYR');
  });

  it('does not match short operator keywords inside unrelated words', () => {
    expect(resolveLivery({ operator: 'Pilot Training School' })).toBeNull();
    expect(resolveLivery({ operator: 'Air Transat' })).toBeNull();
    expect(resolveLivery({ operator: 'Swissport Ground Handling' })).toBeNull();
  });

  it('returns null for unknown or missing carriers', () => {
    expect(resolveLivery({})).toBeNull();
    expect(resolveLivery({ callsign: null, operator: null })).toBeNull();
    expect(resolveLivery({ callsign: 'XYZ123', operator: 'Unknown Charter' })).toBeNull();
    expect(resolveLivery({ callsign: '123', operator: '   ' })).toBeNull();
  });

  it('attaches livery to the resolved model and keeps it when falling back', () => {
    const exact = resolveAircraftModel({ typeCode: 'B738', callsign: 'RYR1234', operator: 'Ryanair' });
    expect(exact.exact).toBe(true);
    expect(exact.livery?.key).toBe('RYR');
    expect(exact.livery?.primary).toBe('#F5F7FA');

    const fallback = resolveAircraftModel({ typeCode: 'ZZZZ', callsign: 'DLH400' });
    expect(fallback.exact).toBe(false);
    expect(fallback.livery?.key).toBe('DLH');
    expect(fallback.livery?.name).toBe('Lufthansa');
  });

  it('exposes valid, unique presets and a neutral house livery', () => {
    const keys = new Set<string>();
    for (const preset of LIVERY_PRESETS) {
      expect(keys.has(preset.key)).toBe(false);
      keys.add(preset.key);
      for (const colour of [preset.primary, preset.secondary, preset.accent]) {
        expect(colour, preset.key).toMatch(HEX);
      }
      expect(preset.prefixes.every((prefix) => /^[A-Z0-9]{2,3}$/.test(prefix))).toBe(true);
      expect(preset.aliases.length).toBeGreaterThan(0);
    }
    expect(keys.has(NEUTRAL_LIVERY.key)).toBe(false);
    expect(NEUTRAL_LIVERY.primary).toMatch(HEX);
    expect(NEUTRAL_LIVERY.secondary).toMatch(HEX);
    expect(NEUTRAL_LIVERY.accent).toMatch(HEX);
    // resolveLivery must expose plain livery objects, not the internal presets.
    const dlh = resolveLivery({ callsign: 'DLH1' });
    expect(dlh).not.toBeNull();
    expect(Object.keys(dlh ?? {}).sort()).toEqual(['accent', 'key', 'name', 'primary', 'secondary']);
  });
});

describe('formatRegistrationLabel', () => {
  it('trims, upper-cases and collapses whitespace', () => {
    expect(formatRegistrationLabel('d-aixa')).toBe('D-AIXA');
    expect(formatRegistrationLabel('  n123ab ')).toBe('N123AB');
    expect(formatRegistrationLabel('d  aix a')).toBe('D AIX A');
    expect(formatRegistrationLabel('G-EUUU')).toBe('G-EUUU');
  });

  it('returns null for absent or blank values', () => {
    expect(formatRegistrationLabel(null)).toBeNull();
    expect(formatRegistrationLabel(undefined)).toBeNull();
    expect(formatRegistrationLabel('')).toBeNull();
    expect(formatRegistrationLabel('    ')).toBeNull();
  });

  it('is safe when fed untyped runtime values', () => {
    expect(formatRegistrationLabel(42 as unknown as string)).toBeNull();
    expect(formatRegistrationLabel({} as unknown as string)).toBeNull();
  });
});
