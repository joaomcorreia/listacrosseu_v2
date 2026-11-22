export type WhyChoosePreset = {
  key: string;
  label: string;
  copy: string;
};

// Stable keys keep the saved MicroSite data independent from the current UI
// language. Category-specific preset sets can be added alongside this one.
export const WHY_CHOOSE_PRESETS: readonly WhyChoosePreset[] = [
  { key: 'fast_response', label: 'Fast response', copy: 'Fast response when customers need help.' },
  { key: 'personal_service', label: 'Personal service', copy: 'Personal service tailored to each customer.' },
  { key: 'flexible_appointments', label: 'Flexible appointments', copy: 'Flexible appointments to fit different schedules.' },
  { key: 'in_person_appointments', label: 'In-person appointments', copy: 'In-person appointments are available.' },
  { key: 'delivery_available', label: 'Delivery available', copy: 'Delivery is available where offered.' },
  { key: 'online_service', label: 'Online service', copy: 'Online service is available where offered.' },
  { key: 'multilingual_support', label: 'Multilingual support', copy: 'Multilingual support is available.' },
  { key: 'custom_solutions', label: 'Custom solutions', copy: 'Custom solutions based on each customer’s needs.' },
  { key: 'local_expertise', label: 'Local expertise', copy: 'Local expertise relevant to the customers we serve.' },
  { key: 'transparent_pricing', label: 'Transparent pricing', copy: 'Transparent pricing before work begins.' },
];

export function composeWhyChooseText(keys: readonly string[]): string {
  return keys
    .map((key) => WHY_CHOOSE_PRESETS.find((preset) => preset.key === key)?.copy)
    .filter((copy): copy is string => Boolean(copy))
    .join(' ');
}
