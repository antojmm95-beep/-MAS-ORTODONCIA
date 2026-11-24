import React from 'react';
import { CLINIC_BRAND_NAME, resolveClinicLogoSrc } from '../utils/clinicBranding';

interface ClinicLogoMarkProps {
  logoUrl?: string;
  clinicName?: string;
  className?: string;
}

export const ClinicLogoMark: React.FC<ClinicLogoMarkProps> = ({
  logoUrl,
  clinicName = CLINIC_BRAND_NAME,
  className = 'h-10 w-16'
}) => {
  const src = resolveClinicLogoSrc(logoUrl);
  return (
    <img
      src={src}
      alt={`Logo ${clinicName}`}
      referrerPolicy="no-referrer"
      className={`object-cover object-center rounded-xl border border-sky-200/80 dark:border-sky-800/60 bg-sky-50 shadow-2xs shrink-0 ${className}`}
    />
  );
};
