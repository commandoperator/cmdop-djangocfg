import type { User } from '@djangocfg/api';

export function profileName(user: Pick<User, 'full_name' | 'display_username' | 'email'>): string {
  const name = user.full_name?.trim();
  if (name && name !== user.email) return name;
  return user.display_username?.trim() || user.email || '';
}
