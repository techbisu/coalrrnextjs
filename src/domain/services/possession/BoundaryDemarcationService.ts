import { Decimal } from 'decimal.js';
import {
  PillarCoordinate,
  PossessionHandoverType,
} from '@/shared/schemas/possession.schema';
import { PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';

export interface PillarSequenceVerificationResult {
  isValid: boolean;
  totalPerimeterMeters: number;
  closureErrorMeters: number;
  errors: string[];
}

export interface HandoverEligibilityResult {
  isEligible: boolean;
  blockers: string[];
  handoverType: PossessionHandoverType;
}

export class BoundaryDemarcationService {
  /**
   * Earth mean radius in meters (WGS84 spherical geodesic standard).
   */
  public static readonly EARTH_RADIUS_METERS = 6371000;

  /**
   * Statutory maximum accuracy tolerance in meters for demarcation GPS coordinates.
   */
  public static readonly MAX_ACCURACY_THRESHOLD_METERS = 3.0;

  /**
   * Statutory perimeter closure tolerance in meters (maximum misclosure between P_n and P_1).
   */
  public static readonly MAX_CLOSURE_ERROR_METERS = 0.5;

  /**
   * Square meters per standard statutory international acre.
   */
  public static readonly SQ_METERS_PER_ACRE = new Decimal('4046.8564224');

  /**
   * Computes the great-circle Haversine distance between two coordinates in meters.
   * High numerical precision using Decimal.js for rounding.
   */
  static calculateHaversineDistance(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
  ): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = BoundaryDemarcationService.EARTH_RADIUS_METERS;

    const phi1 = toRad(lat1);
    const phi2 = toRad(lat2);
    const deltaPhi = toRad(lat2 - lat1);
    const deltaLambda = toRad(lon2 - lon1);

    const sinHalfPhi = Math.sin(deltaPhi / 2);
    const sinHalfLambda = Math.sin(deltaLambda / 2);

    const a =
      sinHalfPhi * sinHalfPhi +
      Math.cos(phi1) * Math.cos(phi2) * sinHalfLambda * sinHalfLambda;

    const clampedA = Math.min(1, Math.max(0, a));
    const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));
    const distanceMeters = R * c;

    return new Decimal(distanceMeters)
      .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
      .toNumber();
  }

  /**
   * Verifies the traverse sequence of boundary demarcation pillars:
   * 1. Requires minimum 3 non-collinear pillars to enclose a polygon boundary.
   * 2. Validates positional accuracy (<= 3.0 m) for all pillars.
   * 3. Validates perimeter closure error (distance between last pillar P_n and first pillar P_1 <= 0.50 m).
   * 4. Flags compromised pillar integrity (DAMAGED, DISPLACED, or MISSING).
   */
  static verifyPillarSequence(
    pillars: PillarCoordinate[]
  ): PillarSequenceVerificationResult {
    const errors: string[] = [];

    if (!pillars || pillars.length < 3) {
      errors.push('MINIMUM_3_PILLARS_REQUIRED');
      return {
        isValid: false,
        totalPerimeterMeters: 0,
        closureErrorMeters: 0,
        errors,
      };
    }

    // 1. Accuracy and Pillar Integrity checks
    let hasPoorAccuracy = false;
    let hasCompromisedStatus = false;

    for (const pillar of pillars) {
      if (pillar.accuracy_meters > BoundaryDemarcationService.MAX_ACCURACY_THRESHOLD_METERS) {
        hasPoorAccuracy = true;
      }

      if (pillar.status !== 'INSTALLED_INTACT') {
        hasCompromisedStatus = true;
        if (pillar.status === 'DAMAGED') {
          errors.push('PILLAR_DAMAGED');
        } else if (pillar.status === 'MISSING') {
          errors.push('PILLAR_MISSING');
        } else if (pillar.status === 'DISPLACED') {
          errors.push('PILLAR_DISPLACED');
        }
      }
    }

    if (hasPoorAccuracy) {
      errors.push('POOR_GPS_ACCURACY');
    }

    if (hasCompromisedStatus) {
      errors.push('PILLAR_INTEGRITY_COMPROMISED');
    }

    // 2. Collinear validation
    if (BoundaryDemarcationService.arePillarsCollinear(pillars)) {
      errors.push('COLLINEAR_PILLARS');
    }

    // 3. Perimeter and Closure Error Calculation
    const firstPillar = pillars[0];
    const lastPillar = pillars[pillars.length - 1];

    const closureErrorMeters = BoundaryDemarcationService.calculateHaversineDistance(
      lastPillar.latitude,
      lastPillar.longitude,
      firstPillar.latitude,
      firstPillar.longitude
    );

    let totalPerimeter = 0;
    for (let i = 0; i < pillars.length - 1; i++) {
      totalPerimeter += BoundaryDemarcationService.calculateHaversineDistance(
        pillars[i].latitude,
        pillars[i].longitude,
        pillars[i + 1].latitude,
        pillars[i + 1].longitude
      );
    }

    // If the last pillar is distinct from the first and didn't attempt to close,
    // totalPerimeter should include the closure leg to represent the full boundary loop
    if (closureErrorMeters > BoundaryDemarcationService.MAX_CLOSURE_ERROR_METERS) {
      errors.push('BOUNDARY_CLOSURE_EXCEEDED');
    }

    const totalPerimeterMeters = new Decimal(totalPerimeter)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toNumber();

    return {
      isValid: errors.length === 0,
      totalPerimeterMeters,
      closureErrorMeters,
      errors: Array.from(new Set(errors)),
    };
  }

  /**
   * Computes the geodesic spherical polygon area in standard statutory acres.
   * Returns value rounded to 4 decimal places per statutory golden invariant.
   */
  static calculatePolygonAreaAcres(pillars: PillarCoordinate[]): number {
    if (!pillars || pillars.length < 3) return 0;

    // Detect and omit trailing redundant closure point if identical or near first point
    let pts = [...pillars];
    const first = pts[0];
    const last = pts[pts.length - 1];

    if (
      pts.length > 3 &&
      (last.pillar_id === first.pillar_id ||
        BoundaryDemarcationService.calculateHaversineDistance(
          last.latitude,
          last.longitude,
          first.latitude,
          first.longitude
        ) <= BoundaryDemarcationService.MAX_CLOSURE_ERROR_METERS)
    ) {
      pts = pts.slice(0, pts.length - 1);
    }

    if (pts.length < 3) return 0;

    const R = BoundaryDemarcationService.EARTH_RADIUS_METERS;
    const toRad = (deg: number) => (deg * Math.PI) / 180;

    // Spherical excess via summation of spherical trapezoids
    let totalExcess = 0;
    const n = pts.length;

    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const phi1 = toRad(pts[i].latitude);
      const phi2 = toRad(pts[j].latitude);
      const lambda1 = toRad(pts[i].longitude);
      const lambda2 = toRad(pts[j].longitude);

      let dLambda = lambda2 - lambda1;
      while (dLambda > Math.PI) dLambda -= 2 * Math.PI;
      while (dLambda < -Math.PI) dLambda += 2 * Math.PI;

      totalExcess += dLambda * (2 + Math.sin(phi1) + Math.sin(phi2));
    }

    const areaSqMeters = Math.abs((totalExcess * R * R) / 2);

    return new Decimal(areaSqMeters)
      .dividedBy(BoundaryDemarcationService.SQ_METERS_PER_ACRE)
      .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
      .toNumber();
  }

  /**
   * Validates handover eligibility gates for statutory Physical vs Symbolic possession.
   */
  static validateHandoverEligibility(
    record: Partial<PossessionRecordEntity> & Record<string, any>,
    handoverType: PossessionHandoverType
  ): HandoverEligibilityResult {
    const blockers: string[] = [];

    if (handoverType === 'PHYSICAL') {
      // 1. Verified boundary demarcation
      const isDemarcationVerified =
        record.geofence_valid === true ||
        record.demarcation_verified === true ||
        record.status === 'GEOTAG_VERIFIED';

      if (!isDemarcationVerified) {
        blockers.push('BOUNDARY_DEMARCATION_UNVERIFIED');
      }

      // 2. Pillars integrity check if pillars present
      const rawPillars: any[] = record.pillars || record.gps_trace || [];
      const hasDamagedOrMissing = rawPillars.some((p: any) =>
        ['DAMAGED', 'DISPLACED', 'MISSING'].includes(p.status)
      );

      if (hasDamagedOrMissing) {
        blockers.push('DEMARCATION_PILLARS_COMPROMISED');
      }

      // 3. Structure check completed (no standing encumbrances)
      const structures = record.structure_check || [];
      const standingStructures = structures.filter(
        (s: any) => s.status === 'STANDING'
      );

      if (standingStructures.length > 0) {
        blockers.push('STANDING_STRUCTURES_REMAIN');
      }

      // 4. Surveyor signatures / certifications
      const hasSurveyorSignature = Boolean(
        record.surveyor_name ||
          record.surveyor_signature ||
          record.manager_signed ||
          record.manager_signed_by ||
          record.taken_by
      );

      if (!hasSurveyorSignature) {
        blockers.push('SURVEYOR_SIGNATURE_MISSING');
      }
    } else if (handoverType === 'SYMBOLIC') {
      // Symbolic handover requires:
      // 1. Verified RoR schedule
      const hasRor =
        record.ror_schedule_verified === true ||
        (Array.isArray(record.schedule_ids) && record.schedule_ids.length > 0);

      if (!hasRor) {
        blockers.push('ROR_SCHEDULE_UNVERIFIED');
      }

      // 2. Legal deed reference or Section 9/11 notification
      const hasLegalRef = Boolean(
        record.deed_reference ||
          record.notification_ref ||
          record.gazette_ref ||
          record.claim_id
      );

      if (!hasLegalRef) {
        blockers.push('LEGAL_DEED_OR_NOTIFICATION_MISSING');
      }

      // Physical pillars are NOT required for symbolic handover
    }

    return {
      isEligible: blockers.length === 0,
      blockers,
      handoverType,
    };
  }

  /**
   * Helper to check whether 3 or more geographic points are approximately collinear.
   */
  private static arePillarsCollinear(pillars: PillarCoordinate[]): boolean {
    if (pillars.length < 3) return true;

    const p0 = pillars[0];
    const p1 = pillars[1];

    const dx1 = p1.longitude - p0.longitude;
    const dy1 = p1.latitude - p0.latitude;

    // Check cross products of all subsequent vectors with (p1 - p0)
    for (let i = 2; i < pillars.length; i++) {
      const pi = pillars[i];
      const dxi = pi.longitude - p0.longitude;
      const dyi = pi.latitude - p0.latitude;

      // Cross product in degrees
      const crossProduct = Math.abs(dx1 * dyi - dy1 * dxi);

      // If any point has significant area/offset from line, they are not collinear
      if (crossProduct > 1e-12) {
        return false;
      }
    }

    return true;
  }
}
