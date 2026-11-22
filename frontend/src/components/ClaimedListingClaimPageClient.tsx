'use client';

import { useEffect, useState } from 'react';
import FreeBusinessOnboardingForm from '@/components/FreeBusinessOnboardingForm';

export default function ClaimedListingClaimPageClient({ lang }: { lang: string }) {
  const [businessKey, setBusinessKey] = useState('');

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    setBusinessKey(query.get('slug') || query.get('business') || '');
  }, []);

  if (!businessKey) return <main className="mx-auto max-w-3xl px-6 py-16 text-red-700">Choose an existing business listing to claim.</main>;
  return <FreeBusinessOnboardingForm lang={lang} mode="claim" businessKey={businessKey} />;
}
