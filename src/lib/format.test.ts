import { describe, expect, it } from 'vitest';
import {
  callsignToFlightNumber,
  compassPoint,
  flightDisplayName,
  flightPrimaryLabel,
  formatAge,
  formatAltitude,
  formatHeading,
  formatKm,
  formatSpeed,
  formatVerticalRate,
} from './format';

describe('format helpers', () => {
  it('derives flight numbers only from valid callsigns', () => {
    expect(callsignToFlightNumber('DLH123')).toBe('DLH 123');
    expect(callsignToFlightNumber(' eju19uq ')).toBe('EJU 19UQ');
    expect(callsignToFlightNumber('N12345')).toBeNull();
    expect(callsignToFlightNumber('')).toBeNull();
    expect(callsignToFlightNumber(null)).toBeNull();
  });

  it('formats display labels', () => {
    expect(
      flightDisplayName({ callsign: 'DLH123', airline: 'Lufthansa', airlineIata: 'LH', flightNumber: 'DLH 123' }),
    ).toBe('LH 123');
    expect(flightDisplayName({ callsign: 'RYR42', airline: null, airlineIata: null, flightNumber: null })).toBe('RYR42');
    expect(
      flightPrimaryLabel({ callsign: null, flightNumber: null, registration: 'D-AIBD', hex: '3c6444' }),
    ).toBe('D-AIBD');
    expect(flightPrimaryLabel({ callsign: '  ', flightNumber: null, registration: null, hex: '3c6444' })).toBe('3C6444');
  });

  it('formats altitude in aviation and metric units', () => {
    expect(formatAltitude(35000, 'aviation')).toBe('35,000 ft');
    expect(formatAltitude(35240, 'aviation')).toBe('35,200 ft');
    expect(formatAltitude(35000, 'metric')).toBe('10,668 m');
    expect(formatAltitude(null, 'aviation')).toBe('—');
    expect(formatAltitude(Number.NaN, 'metric')).toBe('—');
  });

  it('formats speed and vertical rate', () => {
    expect(formatSpeed(450, 'aviation')).toBe('450 kt');
    expect(formatSpeed(450, 'metric')).toBe('833 km/h');
    expect(formatSpeed(null, 'metric')).toBe('—');
    expect(formatVerticalRate(0, 'aviation')).toBe('Level');
    expect(formatVerticalRate(-20, 'aviation')).toBe('Level');
    expect(formatVerticalRate(1500, 'aviation')).toBe('+1,500 ft/min');
    expect(formatVerticalRate(-2400, 'aviation')).toBe('−2,400 ft/min');
    expect(formatVerticalRate(1500, 'metric')).toBe('+457 m/min');
  });

  it('formats age, heading, distance and compass points', () => {
    expect(formatAge(0)).toBe('just now');
    expect(formatAge(12.4)).toBe('12s ago');
    expect(formatAge(60)).toBe('1m ago');
    expect(formatAge(125)).toBe('2m ago');
    expect(formatAge(7200)).toBe('2h ago');
    expect(formatAge(null)).toBe('—');
    expect(formatHeading(361)).toBe('001°');
    expect(formatHeading(null)).toBe('—');
    expect(compassPoint(90)).toBe('E');
    expect(compassPoint(225)).toBe('SW');
    expect(compassPoint(null)).toBe('');
    expect(formatKm(4.25)).toBe('4.3 km');
    expect(formatKm(23.6)).toBe('24 km');
  });
});
