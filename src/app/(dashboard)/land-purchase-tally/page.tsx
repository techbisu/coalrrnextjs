import * as React from 'react';
import { LandPurchaseTallyView } from '@/shared/components/coalrr/views/LandPurchaseTallyView';

export async function generateMetadata() {
  return {
    title: 'Land Purchase Tally & Benefit Reconciliation | COALRR',
    description: 'System-of-record tally report reconciling acquired land, cash compensation, colliery employment, and R&R benefits without double-claiming.',
  };
}

export default function LandPurchaseTallyPage() {
  return <LandPurchaseTallyView />;
}
