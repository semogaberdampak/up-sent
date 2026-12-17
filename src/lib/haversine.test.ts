import { describe, expect, it } from 'vitest';
import { formatDistance, haversineDistanceMeters } from './haversine';

// 1 derajat busur bumi dengan R = 6.371.000 m.
const ONE_DEGREE_M = (Math.PI / 180) * 6_371_000;

describe('haversineDistanceMeters', () => {
  it('jarak titik yang sama adalah 0', () => {
    expect(haversineDistanceMeters(-6.2, 106.816666, -6.2, 106.816666)).toBe(0);
  });

  it('satu derajat lintang sekitar 111.195 meter', () => {
    expect(haversineDistanceMeters(0, 0, 1, 0)).toBeCloseTo(ONE_DEGREE_M, 2);
  });

  it('satu derajat bujur di ekuator sama dengan satu derajat lintang', () => {
    expect(haversineDistanceMeters(0, 0, 0, 1)).toBeCloseTo(ONE_DEGREE_M, 2);
  });

  it('simetris antara dua titik', () => {
    const a = haversineDistanceMeters(-6.2, 106.816666, -6.9175, 107.6191);
    const b = haversineDistanceMeters(-6.9175, 107.6191, -6.2, 106.816666);
    expect(a).toBeCloseTo(b, 6);
  });

  it('mengenali titik dekat dalam radius kantor dan titik jauh di luar radius', () => {
    // Geser sekitar 0,0005 derajat lintang (~55,6 m) dari kantor.
    const near = haversineDistanceMeters(-6.2, 106.816666, -6.1995, 106.816666);
    const far = haversineDistanceMeters(-6.2, 106.816666, -6.21, 106.816666);
    expect(near).toBeLessThan(100);
    expect(far).toBeGreaterThan(1000);
  });

  it('lintasan pendek di dekat kutub tidak menghasilkan NaN', () => {
    expect(haversineDistanceMeters(89.9, 0, 89.9, 180)).not.toBeNaN();
  });
});

describe('formatDistance', () => {
  it('menampilkan meter di bawah 1 km', () => {
    expect(formatDistance(0)).toBe('0 m');
    expect(formatDistance(999.4)).toBe('999 m');
  });

  it('menampilkan kilometer mulai 1 km dengan dua desimal', () => {
    expect(formatDistance(1000)).toBe('1.00 km');
    expect(formatDistance(1500)).toBe('1.50 km');
  });

  it('menampilkan tanda strip untuk nilai kosong atau tidak valid', () => {
    expect(formatDistance(null)).toBe('-');
    expect(formatDistance(undefined)).toBe('-');
    expect(formatDistance(Number.NaN)).toBe('-');
  });
});
