export const colors = {
  bg: '#0A0A0F',
  surface: '#15151D',
  elevated: '#1E1E29',
  text: '#F4F4F7',
  muted: '#9A9AAE',
  primary: '#7C5CFF',
  secondary: '#22D3EE',
  danger: '#F87171',
  border: '#262633',
} as const;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 } as const;
export const radii = { sm: 8, md: 12, lg: 20, pill: 999 } as const;
export const typography = {
  title: { fontSize: 28, fontWeight: '700' as const, color: colors.text },
  heading: { fontSize: 20, fontWeight: '600' as const, color: colors.text },
  body: { fontSize: 16, fontWeight: '400' as const, color: colors.text },
  caption: { fontSize: 13, fontWeight: '400' as const, color: colors.muted },
};
