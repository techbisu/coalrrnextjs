import { describe, it, expect } from 'vitest';
import { BoundaryDemarcationService } from '@/domain/services/possession/BoundaryDemarcationService';
import { PillarCoordinate } from '@/shared/schemas/possession.schema';

describe('BoundaryDemarcationService', () => {
  describe('Haversine Distance Calculation', () => {
    it('calculates distance between golden coordinates with high numerical precision', () => {
      // 1 degree longitude at equator (lat 0, lon 0 to lat 0, lon 1)
      // Radius = 6,371,000m => distance = 6,371,000 * (PI / 180) = 111,194.9266m
      const distEquator1Deg = BoundaryDemarcationService.calculateHaversineDistance(0, 0, 0, 1);
      expect(distEquator1Deg).toBeCloseTo(111194.9266, 2);

      // Same coordinate returns 0.0000m
      const zeroDist = BoundaryDemarcationService.calculateHaversineDistance(
        23.7956,
        86.4304,
        23.7956,
        86.4304
      );
      expect(zeroDist).toBe(0);

      // Known mining boundary line (Dhanbad colliery coordinates)
      // Point A: 23.7900, 86.4300 to Point B: 23.7910, 86.4300 (0.001 deg lat difference)
      // Approx 111.19m
      const miningDist = BoundaryDemarcationService.calculateHaversineDistance(
        23.79,
        86.43,
        23.791,
        86.43
      );
      expect(miningDist).toBeGreaterThan(111.0);
      expect(miningDist).toBeLessThan(111.4);
    });
  });

  describe('Traverse Pillar Sequence Verification', () => {
    const validClosedLoop: PillarCoordinate[] = [
      {
        pillar_id: 'P-01',
        sequence_no: 1,
        latitude: 23.795,
        longitude: 86.43,
        accuracy_meters: 1.2,
        status: 'INSTALLED_INTACT',
      },
      {
        pillar_id: 'P-02',
        sequence_no: 2,
        latitude: 23.796,
        longitude: 86.43,
        accuracy_meters: 1.5,
        status: 'INSTALLED_INTACT',
      },
      {
        pillar_id: 'P-03',
        sequence_no: 3,
        latitude: 23.796,
        longitude: 86.431,
        accuracy_meters: 1.8,
        status: 'INSTALLED_INTACT',
      },
      {
        pillar_id: 'P-04',
        sequence_no: 4,
        latitude: 23.795,
        longitude: 86.431,
        accuracy_meters: 1.1,
        status: 'INSTALLED_INTACT',
      },
      {
        pillar_id: 'P-01-CLOSE',
        sequence_no: 5,
        latitude: 23.795001, // ~0.11m closure offset from P-01
        longitude: 86.430001,
        accuracy_meters: 1.3,
        status: 'INSTALLED_INTACT',
      },
    ];

    it('passes when valid boundary closure is <= 0.50m and all conditions hold', () => {
      const result = BoundaryDemarcationService.verifyPillarSequence(validClosedLoop);

      expect(result.isValid).toBe(true);
      expect(result.closureErrorMeters).toBeLessThanOrEqual(0.5);
      expect(result.errors).toHaveLength(0);
      expect(result.totalPerimeterMeters).toBeGreaterThan(300);
    });

    it('fails with BOUNDARY_CLOSURE_EXCEEDED when unclosed perimeter exceeds 0.50m', () => {
      const unclosedLoop: PillarCoordinate[] = [
        ...validClosedLoop.slice(0, 4),
        {
          pillar_id: 'P-05-BAD-CLOSE',
          sequence_no: 5,
          latitude: 23.79502, // ~2.2m away from P-01
          longitude: 86.43002,
          accuracy_meters: 1.2,
          status: 'INSTALLED_INTACT',
        },
      ];

      const result = BoundaryDemarcationService.verifyPillarSequence(unclosedLoop);

      expect(result.isValid).toBe(false);
      expect(result.closureErrorMeters).toBeGreaterThan(0.5);
      expect(result.errors).toContain('BOUNDARY_CLOSURE_EXCEEDED');
    });

    it('fails with POOR_GPS_ACCURACY when any pillar has accuracy > 3.0m', () => {
      const poorAccuracyPillars: PillarCoordinate[] = validClosedLoop.map((p, idx) =>
        idx === 2 ? { ...p, accuracy_meters: 4.5 } : p
      );

      const result = BoundaryDemarcationService.verifyPillarSequence(poorAccuracyPillars);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('POOR_GPS_ACCURACY');
    });

    it('fails when pillar status is compromised (DAMAGED, MISSING, or DISPLACED)', () => {
      const damagedPillars: PillarCoordinate[] = validClosedLoop.map((p, idx) => {
        if (idx === 1) return { ...p, status: 'DAMAGED' };
        if (idx === 3) return { ...p, status: 'MISSING' };
        return p;
      });

      const result = BoundaryDemarcationService.verifyPillarSequence(damagedPillars);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('PILLAR_DAMAGED');
      expect(result.errors).toContain('PILLAR_MISSING');
      expect(result.errors).toContain('PILLAR_INTEGRITY_COMPROMISED');
    });

    it('fails when pillars are strictly collinear', () => {
      const collinearPillars: PillarCoordinate[] = [
        { pillar_id: 'P-1', sequence_no: 1, latitude: 23.79, longitude: 86.43, accuracy_meters: 1.0, status: 'INSTALLED_INTACT' },
        { pillar_id: 'P-2', sequence_no: 2, latitude: 23.80, longitude: 86.43, accuracy_meters: 1.0, status: 'INSTALLED_INTACT' },
        { pillar_id: 'P-3', sequence_no: 3, latitude: 23.81, longitude: 86.43, accuracy_meters: 1.0, status: 'INSTALLED_INTACT' },
      ];

      const result = BoundaryDemarcationService.verifyPillarSequence(collinearPillars);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('COLLINEAR_PILLARS');
    });
  });

  describe('Polygon Area Calculation', () => {
    it('calculates geodesic polygon area in acres with 4 decimal places', () => {
      // 0.001 deg lat x 0.001 deg lon at lat 23.8
      // lat height ~ 111.19m, lon width ~ 111.19 * cos(23.8 deg) ~ 101.73m
      // Area ~ 111.19 * 101.73 = 11,311.35 sq m
      // In acres = 11,311.35 / 4046.8564 = ~2.7951 acres
      const rectangularPlot: PillarCoordinate[] = [
        { pillar_id: 'P-01', sequence_no: 1, latitude: 23.8, longitude: 86.4, accuracy_meters: 1.0, status: 'INSTALLED_INTACT' },
        { pillar_id: 'P-02', sequence_no: 2, latitude: 23.801, longitude: 86.4, accuracy_meters: 1.0, status: 'INSTALLED_INTACT' },
        { pillar_id: 'P-03', sequence_no: 3, latitude: 23.801, longitude: 86.401, accuracy_meters: 1.0, status: 'INSTALLED_INTACT' },
        { pillar_id: 'P-04', sequence_no: 4, latitude: 23.8, longitude: 86.401, accuracy_meters: 1.0, status: 'INSTALLED_INTACT' },
        { pillar_id: 'P-01-CLOSING', sequence_no: 5, latitude: 23.8, longitude: 86.4, accuracy_meters: 1.0, status: 'INSTALLED_INTACT' },
      ];

      const acres = BoundaryDemarcationService.calculatePolygonAreaAcres(rectangularPlot);

      expect(acres).toBeGreaterThan(2.7);
      expect(acres).toBeLessThan(2.9);
      // Confirms exactly 4 decimal place precision
      const decimalPart = acres.toString().split('.')[1] || '';
      expect(decimalPart.length).toBeLessThanOrEqual(4);
    });

    it('returns 0 for empty or insufficient (< 3 vertices) coordinates', () => {
      expect(BoundaryDemarcationService.calculatePolygonAreaAcres([])).toBe(0);
      expect(
        BoundaryDemarcationService.calculatePolygonAreaAcres([
          { pillar_id: 'P-1', sequence_no: 1, latitude: 23.8, longitude: 86.4, accuracy_meters: 1.0, status: 'INSTALLED_INTACT' },
          { pillar_id: 'P-2', sequence_no: 2, latitude: 23.801, longitude: 86.4, accuracy_meters: 1.0, status: 'INSTALLED_INTACT' },
        ])
      ).toBe(0);
    });
  });

  describe('Physical vs Symbolic Handover Validation Gates', () => {
    it('validates physical handover requirements (verified demarcation, intact pillars, structures vacated, surveyor signature)', () => {
      const eligiblePhysicalRecord = {
        possession_id: 'POSS-001',
        geofence_valid: true,
        demarcation_verified: true,
        pillars: [
          { pillar_id: 'P-1', sequence_no: 1, latitude: 23.8, longitude: 86.4, accuracy_meters: 1.0, status: 'INSTALLED_INTACT' as const },
          { pillar_id: 'P-2', sequence_no: 2, latitude: 23.801, longitude: 86.4, accuracy_meters: 1.0, status: 'INSTALLED_INTACT' as const },
        ],
        structure_check: [
          { status: 'VACATED' as const },
          { status: 'DEMOLISHED' as const },
        ],
        surveyor_name: 'S. K. Verma, Licensed Surveyor',
      };

      const result = BoundaryDemarcationService.validateHandoverEligibility(
        eligiblePhysicalRecord,
        'PHYSICAL'
      );

      expect(result.isEligible).toBe(true);
      expect(result.blockers).toHaveLength(0);
    });

    it('blocks physical handover if boundary demarcation is unverified or pillars compromised', () => {
      const unverifiedPhysicalRecord = {
        possession_id: 'POSS-002',
        geofence_valid: false,
        demarcation_verified: false,
        pillars: [
          { pillar_id: 'P-1', sequence_no: 1, latitude: 23.8, longitude: 86.4, accuracy_meters: 1.0, status: 'DAMAGED' as const },
          { pillar_id: 'P-2', sequence_no: 2, latitude: 23.801, longitude: 86.4, accuracy_meters: 1.0, status: 'INSTALLED_INTACT' as const },
        ],
        structure_check: [{ status: 'STANDING' as const }],
        surveyor_name: null,
      };

      const result = BoundaryDemarcationService.validateHandoverEligibility(
        unverifiedPhysicalRecord,
        'PHYSICAL'
      );

      expect(result.isEligible).toBe(false);
      expect(result.blockers).toContain('BOUNDARY_DEMARCATION_UNVERIFIED');
      expect(result.blockers).toContain('DEMARCATION_PILLARS_COMPROMISED');
      expect(result.blockers).toContain('STANDING_STRUCTURES_REMAIN');
      expect(result.blockers).toContain('SURVEYOR_SIGNATURE_MISSING');
    });

    it('validates symbolic handover without requiring physical pillars if RoR and legal deed are present', () => {
      const eligibleSymbolicRecord = {
        possession_id: 'POSS-003',
        schedule_ids: [BigInt(101), BigInt(102)],
        ror_schedule_verified: true,
        deed_reference: 'DEED-REG-2026/098',
        notification_ref: 'SEC-9-GAZETTE-442',
        // Note: No physical pillars or geofence provided
        pillars: [],
        geofence_valid: false,
      };

      const result = BoundaryDemarcationService.validateHandoverEligibility(
        eligibleSymbolicRecord,
        'SYMBOLIC'
      );

      expect(result.isEligible).toBe(true);
      expect(result.blockers).toHaveLength(0);
    });

    it('blocks symbolic handover if RoR schedule or legal notification is missing', () => {
      const ineligibleSymbolicRecord = {
        possession_id: 'POSS-004',
        schedule_ids: [],
        ror_schedule_verified: false,
        deed_reference: null,
        notification_ref: null,
      };

      const result = BoundaryDemarcationService.validateHandoverEligibility(
        ineligibleSymbolicRecord,
        'SYMBOLIC'
      );

      expect(result.isEligible).toBe(false);
      expect(result.blockers).toContain('ROR_SCHEDULE_UNVERIFIED');
      expect(result.blockers).toContain('LEGAL_DEED_OR_NOTIFICATION_MISSING');
    });
  });
});
