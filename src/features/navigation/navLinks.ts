export interface NavLink {
  label: string;
  href: string;
}

export const PRIMARY_NAV_LINKS: NavLink[] = [
  { label: 'Tools', href: '/#tools' },
  { label: 'Categories', href: '/#categories' },
  { label: 'Privacy', href: '/privacy/' },
  { label: 'FAQ', href: '/#faq' },
];
